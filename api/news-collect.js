/* ===========================================================
   기사 모으기 (하루 한 번)

   부산패션위크와 부산·한국 패션 관련 기사를 구글 뉴스에서 찾아
   news_items 표에 쌓는다. 행사가 끝난 뒤에도 홈페이지가 계속
   새 소식을 보여 주게 하는 장치다.

     GET /api/news-collect          자동 실행(Vercel 크론)이 부르는 주소
     GET /api/news-collect?dry=1    저장하지 않고 무엇이 잡히는지만 확인

   둘 다 관리 열쇠가 있어야 한다. 열쇠는 cron-open.js 와 같다.

   저작권 때문에 본문은 가져오지 않는다. 제목·매체·날짜·링크까지만
   담고, 누르면 해당 언론사 기사로 넘어간다.
   =========================================================== */
const L = require("./_lib");

/* 찾을 말. group 은 홈페이지에서 묶어 보여 줄 이름이고,
   take 는 한 번 돌 때 이 말에서 최대 몇 건까지 담을지다.
   넓은 말이 좁은 말을 덮지 않게 수를 나눠 둔다. */
const QUERIES = [
  { q: '"부산패션위크"',        group: "부산패션위크", take: 8 },
  { q: '"부산 패션위크"',       group: "부산패션위크", take: 4 },
  { q: "부산 패션 산업",        group: "부산 패션",    take: 5 },
  { q: "부산 섬유 패션",        group: "부산 패션",    take: 4 },
  { q: "부산 패션 디자이너",    group: "부산 패션",    take: 3 },
  { q: "K패션 수출",            group: "한국 패션",    take: 3 },
  { q: "한국 패션 산업 동향",   group: "한국 패션",    take: 3 }
];

/* 제목에 이 말이 하나도 없으면 버린다. 넓은 말로 찾으면
   패션과 상관없는 기사가 섞여 들어온다. */
const MUST = ["패션", "섬유", "의류", "디자이너", "컬렉션", "런웨이", "브랜드", "어패럴"];

function decode(s) {
  return String(s || "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

function tag(block, name) {
  const m = new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">").exec(block);
  if (!m) return "";
  return decode(m[1].replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "")).trim();
}

function parseRss(xml) {
  const out = [];
  const parts = String(xml || "").split("<item>");
  for (let i = 1; i < parts.length; i++) {
    const block = parts[i].split("</item>")[0];
    const link = tag(block, "link");
    if (!link) continue;
    out.push({
      title: tag(block, "title"),
      link: link,
      source: tag(block, "source"),
      pubDate: tag(block, "pubDate")
    });
  }
  return out;
}

/* 구글 뉴스는 제목 끝에 " - 매체이름" 을 붙여 준다. 매체는 따로
   보여 주므로 제목에서는 떼어 낸다. */
function trimTitle(title, source) {
  if (!source) return title;
  const tail = " - " + source;
  return title.endsWith(tail) ? title.slice(0, -tail.length).trim() : title;
}

/* 같은 기사가 여러 매체에 실리거나 제목만 조금 다른 경우가 많다.
   띄어쓰기·따옴표·기호를 지운 알맹이로 견준다. */
function fingerprint(title) {
  return String(title || "").replace(/[^가-힣a-zA-Z0-9]/g, "").toLowerCase();
}

async function fetchQuery(item) {
  const url =
    "https://news.google.com/rss/search?q=" +
    encodeURIComponent(item.q) +
    "&hl=ko&gl=KR&ceid=KR:ko";
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; BFW-news/1.0)" }
  });
  if (!r.ok) throw new Error("rss-" + r.status);
  return parseRss(await r.text());
}

module.exports = async (req, res) => {
  const dry = /[?&]dry=1/.test(req.url || "");

  /* 바깥에서 함부로 부르지 못하게 막는다. cron-open.js 와 같은 방식이다. */
  const keys = [process.env.CRON_SECRET, process.env.ADMIN_KEY].filter(Boolean);
  if (!keys.length) {
    return L.json(res, 503, {
      ok: false, error: "열쇠 미설정",
      note: "환경변수 CRON_SECRET 또는 ADMIN_KEY 를 설정해야 이 주소가 동작합니다"
    });
  }
  {
    const auth = req.headers["authorization"] || "";
    const hdr = req.headers["x-cron-secret"] || "";
    const m = /[?&]key=([^&]*)/.exec(req.url || "");
    const key = m ? decodeURIComponent(m[1]) : "";
    const ok = keys.some((s) => auth === "Bearer " + s || hdr === s || key === s);
    if (!ok) return L.json(res, 401, { ok: false, error: "unauthorized" });
  }

  /* 1) 이미 가진 기사를 불러와 견줄 거리를 만든다. */
  let known = [];
  try {
    known = await L.sb("/rest/v1/news_items?select=link,title&order=id.desc&limit=600");
  } catch (e) {
    return L.json(res, 500, { ok: false, error: "db-read", detail: String(e.message || e) });
  }
  const seenLink = new Set(known.map((x) => x.link));
  const seenTitle = new Set(known.map((x) => fingerprint(x.title)));

  /* 2) 찾아 모은다. 하나가 실패해도 나머지는 계속한다. */
  const fresh = [];
  const report = [];
  for (const item of QUERIES) {
    let rows = [];
    try {
      rows = await fetchQuery(item);
    } catch (e) {
      report.push({ q: item.q, error: String(e.message || e) });
      continue;
    }
    let kept = 0;
    for (const r of rows) {
      if (kept >= item.take) break;
      const title = trimTitle(r.title, r.source);
      if (!title) continue;
      if (!MUST.some((w) => title.includes(w))) continue;
      const fp = fingerprint(title);
      if (seenLink.has(r.link) || seenTitle.has(fp)) continue;
      seenLink.add(r.link);
      seenTitle.add(fp);
      const when = r.pubDate ? new Date(r.pubDate) : null;
      fresh.push({
        link: r.link,
        title: title,
        source: r.source || "",
        published_at: when && !isNaN(when) ? when.toISOString() : null,
        keyword: item.group
      });
      kept++;
    }
    report.push({ q: item.q, 받음: rows.length, 새것: kept });
  }

  if (dry) {
    return L.json(res, 200, { ok: true, dry: true, 새기사: fresh.length, 내역: report, 미리보기: fresh.slice(0, 20) });
  }

  /* 3) 저장한다. 같은 링크가 이미 있으면 조용히 넘어간다. */
  let saved = 0;
  if (fresh.length) {
    try {
      await L.sb("/rest/v1/news_items", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
        body: fresh
      });
      saved = fresh.length;
    } catch (e) {
      return L.json(res, 500, { ok: false, error: "db-write", detail: String(e.message || e) });
    }
  }

  return L.json(res, 200, { ok: true, 새기사: saved, 내역: report });
};

/* ===========================================================
   기사 모으기 (하루 한 번)

   부산패션위크와 부산·한국 패션 관련 기사를 찾아 news_items 표에
   쌓는다. 행사가 끝난 뒤에도 홈페이지가 계속 새 소식을 보여 주게
   하는 장치다.

     GET /api/news-collect          자동 실행(Vercel 크론)이 부르는 주소
     GET /api/news-collect?dry=1    저장하지 않고 무엇이 잡히는지만 확인

   둘 다 관리 열쇠가 있어야 한다. 열쇠는 cron-open.js 와 같다.

   어디서 가져오나
     Bing 뉴스 RSS 를 쓴다. 구글 뉴스도 기사는 잘 찾아 주지만 원문
     주소를 감춰 둬서, 기사 대표 사진을 가져올 수가 없었다. Bing 은
     링크 안에 원문 주소가 그대로 들어 있어 사진까지 챙길 수 있다.
     Bing 이 한 건도 못 주면 구글 뉴스로 넘어간다(이때는 사진 없음).

   저작권
     본문은 가져오지 않는다. 제목·매체·날짜·링크, 그리고 기사 대표
     사진 주소까지만 담는다. 누르면 해당 언론사 기사로 넘어간다.
   =========================================================== */
const L = require("./_lib");

/* 원문이 아니라 옮겨 실은 곳. 링크를 눌러도 해당 언론사로 가지 않는다. */
const BOUNCE = /(^https?:\/\/[^/]*\.)?(msn\.com|news\.naver\.com|v\.daum\.net|news\.google\.com)\//i;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/* 찾을 말. group 은 홈페이지에서 묶어 보여 줄 이름이고,
   take 는 한 번 돌 때 이 말에서 담을 최대 건수다. 넓은 말이 좁은
   말을 덮지 않게 수를 나눠 둔다. */
const QUERIES = [
  { q: "부산패션위크",        group: "부산패션위크", take: 10, pages: 3 },
  { q: "부산 패션쇼",         group: "부산패션위크", take: 4,  pages: 1 },
  { q: "부산 패션 산업",      group: "부산 패션",    take: 5,  pages: 2 },
  { q: "부산 섬유 패션",      group: "부산 패션",    take: 4,  pages: 1 },
  { q: "부산 패션 디자이너",  group: "부산 패션",    take: 3,  pages: 1 },
  { q: "K패션 수출",          group: "한국 패션",    take: 3,  pages: 1 },
  { q: "한국 패션 산업 동향", group: "한국 패션",    take: 3,  pages: 1 }
];

/* 제목에 이 말이 하나도 없으면 버린다. 넓은 말로 찾으면 패션과
   상관없는 기사가 섞여 들어온다. */
const MUST = ["패션", "섬유", "의류", "디자이너", "컬렉션", "런웨이", "브랜드", "어패럴", "신발"];

function decode(s) {
  return String(s || "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
    .replace(/&amp;/g, "&");
}

function tag(block, name) {
  const m = new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">").exec(block);
  if (!m) return "";
  return decode(m[1].replace(/^\s*<!\[CDATA\[/, "").replace(/\]\]>\s*$/, "")).trim();
}

async function text(url, ms) {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), ms || 12000);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, signal: stop.signal });
    if (!r.ok) throw new Error("http-" + r.status);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

/* ---------- Bing 뉴스 ---------- */

/* Bing 링크는 제 주소를 거쳐 간다. 그 안의 url= 이 진짜 기사 주소다. */
function realUrl(link) {
  const m = /[?&]url=([^&]+)/.exec(link || "");
  if (!m) return link || "";
  try { return decodeURIComponent(m[1]); } catch (e) { return link; }
}

async function bing(q, page) {
  const first = 1 + page * 10;
  const url =
    "https://www.bing.com/news/search?q=" + encodeURIComponent(q) +
    "&format=RSS&setmkt=ko-KR&first=" + first;
  const xml = await text(url);
  const out = [];
  const parts = xml.split("<item>");
  for (let i = 1; i < parts.length; i++) {
    const b = parts[i].split("</item>")[0];
    const link = realUrl(tag(b, "link"));
    if (!link || /bing\.com/.test(link)) continue;
    /* MSN 등으로 옮겨 실린 글은 건너뛴다. 원문 언론사로 가지 않고,
       기사 대표 사진도 들어 있지 않다. 같은 기사가 원래 매체 이름으로
       따로 잡히는 경우가 많다. */
    if (BOUNCE.test(link)) continue;
    out.push({
      title: tag(b, "title"),
      link: link,
      source: tag(b, "News:Source"),
      pubDate: tag(b, "pubDate")
    });
  }
  return out;
}

/* ---------- 구글 뉴스 (Bing 이 안 될 때만) ---------- */
async function google(q) {
  const url =
    "https://news.google.com/rss/search?q=" + encodeURIComponent(q) +
    "&hl=ko&gl=KR&ceid=KR:ko";
  const xml = await text(url);
  const out = [];
  const parts = xml.split("<item>");
  for (let i = 1; i < parts.length; i++) {
    const b = parts[i].split("</item>")[0];
    const link = tag(b, "link");
    if (!link) continue;
    const source = tag(b, "source");
    let title = tag(b, "title");
    const tail = " - " + source;
    if (source && title.endsWith(tail)) title = title.slice(0, -tail.length).trim();
    out.push({ title: title, link: link, source: source, pubDate: tag(b, "pubDate") });
  }
  return out;
}

/* ---------- 기사 대표 사진 ---------- */
function pickImage(htmlText, base) {
  const pats = [
    /<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::url)?["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i
  ];
  for (const p of pats) {
    const m = p.exec(htmlText);
    if (!m) continue;
    let u = decode(m[1]).trim();
    if (!u) continue;
    if (u.startsWith("//")) u = "https:" + u;
    else if (u.startsWith("/")) {
      try { u = new URL(u, base).href; } catch (e) { continue; }
    }
    if (!/^https?:\/\//i.test(u)) continue;
    /* 1x1 추적용 그림이나 기본 로고는 걸러 낸다 */
    if (/(1x1|pixel|blank|noimage|no_image|default)\./i.test(u)) continue;
    return u;
  }
  return null;
}

/* Bing 이 주는 매체 이름은 더러 영문이거나 주소 그대로다
   (viva100.com, metroseoul 같은 식). 기사 쪽에 한글 이름이 적혀
   있으면 그걸 쓴다. */
function pickSite(htmlText) {
  const pats = [
    /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i
  ];
  for (const p of pats) {
    const m = p.exec(htmlText);
    if (m) {
      const v = decode(m[1]).trim();
      if (v) return v;
    }
  }
  return "";
}

const HANGUL = /[가-힣]/;

async function addImage(row) {
  try {
    const page = (await text(row.link, 9000)).slice(0, 250000);
    row.image = pickImage(page, row.link);
    if (!HANGUL.test(row.source)) {
      const site = pickSite(page);
      if (site && HANGUL.test(site)) row.source = site;
    }
  } catch (e) {
    row.image = row.image || null;
  }
  return row;
}

/* 한 번에 여럿을 부르되 너무 몰아치지 않게 묶음으로 끊는다 */
async function addImages(rows, width) {
  for (let i = 0; i < rows.length; i += width) {
    await Promise.all(rows.slice(i, i + width).map(addImage));
  }
}

/* ---------- 같은 사건 걸러 내기 ----------

   한 사건을 여러 매체가 같은 날 조금씩 다른 제목으로 쓴다.
   그대로 두면 똑같아 보이는 카드가 나란히 뜬다.

   제목이 꼭 같은 경우만 막아서는 부족하고, 제목이 얼마나 닮았는지로만
   재면 서로 다른 기사까지 묶여 버린다(실제로 재 보니 같은 사건은
   0.19~0.70, 다른 사건도 0.38 까지 나왔다). 그래서 두 가지를 함께 본다.

     같은 날짜에 나왔고   +   제목이 어느 정도 닮았으면   →  같은 사건

   날짜가 다르면 아무리 닮아도 따로 둔다. 후속 보도일 수 있다. */

function fingerprint(title) {
  return String(title || "").replace(/[^가-힣a-zA-Z0-9]/g, "").toLowerCase();
}

/* 글자 두 개씩 끊어 만든 조각들이 얼마나 겹치는지 (0~1) */
function likeness(a, b) {
  const cut = function (s) {
    const out = new Set();
    for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
    return out;
  };
  const A = cut(fingerprint(a)), B = cut(fingerprint(b));
  if (!A.size || !B.size) return 0;
  let both = 0;
  A.forEach(function (x) { if (B.has(x)) both++; });
  return both / (A.size + B.size - both);
}

const SAME_DAY_LIKENESS = 0.32;

function dayOf(iso) {
  return iso ? String(iso).slice(0, 10) : "";
}

function isRerun(title, day, pool) {
  if (!day) return false;
  for (let i = 0; i < pool.length; i++) {
    if (pool[i].day !== day) continue;
    if (likeness(title, pool[i].title) >= SAME_DAY_LIKENESS) return true;
  }
  return false;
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
    known = await L.sb("/rest/v1/news_items?select=link,title,published_at&order=id.desc&limit=800");
  } catch (e) {
    return L.json(res, 500, { ok: false, error: "db-read", detail: String(e.message || e) });
  }
  const seenLink = new Set(known.map((x) => x.link));
  const seenTitle = new Set(known.map((x) => fingerprint(x.title)));
  /* 같은 날 같은 사건인지 견줄 거리 */
  const pool = known.map((x) => ({ title: x.title, day: dayOf(x.published_at) }));

  /* 2) 찾아 모은다. 하나가 실패해도 나머지는 계속한다. */
  const fresh = [];
  const report = [];
  let bingAlive = false;

  for (const item of QUERIES) {
    let rows = [];
    let via = "bing";
    try {
      for (let p = 0; p < (item.pages || 1); p++) {
        const got = await bing(item.q, p);
        if (!got.length) break;
        rows = rows.concat(got);
      }
      if (rows.length) bingAlive = true;
    } catch (e) {
      report.push({ q: item.q, error: "bing:" + String(e.message || e) });
    }

    if (!rows.length && !bingAlive) {
      try { rows = await google(item.q); via = "google"; }
      catch (e) { report.push({ q: item.q, error: "google:" + String(e.message || e) }); }
    }

    let kept = 0;
    for (const r of rows) {
      if (kept >= item.take) break;
      const title = (r.title || "").trim();
      if (!title) continue;
      if (!MUST.some((w) => title.includes(w))) continue;
      const fp = fingerprint(title);
      if (seenLink.has(r.link) || seenTitle.has(fp)) continue;
      const when = r.pubDate ? new Date(r.pubDate) : null;
      const iso = when && !isNaN(when) ? when.toISOString() : null;
      if (isRerun(title, dayOf(iso), pool)) continue;
      seenLink.add(r.link);
      seenTitle.add(fp);
      pool.push({ title: title, day: dayOf(iso) });
      fresh.push({
        link: r.link,
        title: title,
        source: r.source || "",
        published_at: iso,
        image: null,
        keyword: item.group
      });
      kept++;
    }
    report.push({ q: item.q, 출처: via, 받음: rows.length, 새것: kept });
  }

  /* 3) 기사 대표 사진을 챙긴다. 못 찾아도 기사는 그대로 올린다. */
  await addImages(fresh, 6);
  const withPic = fresh.filter((f) => f.image).length;

  if (dry) {
    return L.json(res, 200, {
      ok: true, dry: true, 새기사: fresh.length, 사진있음: withPic,
      내역: report, 미리보기: fresh.slice(0, 20)
    });
  }

  /* 4) 저장한다. 같은 링크가 이미 있으면 조용히 넘어간다. */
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

  return L.json(res, 200, { ok: true, 새기사: saved, 사진있음: withPic, 내역: report });
};

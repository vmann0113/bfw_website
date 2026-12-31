/* ===========================================================
   기사 내려주기 (누구나 볼 수 있는 주소)

     GET /api/news                 최근 기사 6건
     GET /api/news?count=30        개수 지정 (최대 60)
     GET /api/news?group=부산 패션  묶음만 골라 보기

   news_items 표에서 숨기지 않은 것만 내려 준다. 기사를 모으는 일은
   api/news-collect.js 가 하루 한 번 따로 한다.

   홈페이지 js/site.js 가 그대로 받아 쓰도록 모양을 맞춰 둔다.
     { ok, items: [ { title, source, date, link, image } ] }
   =========================================================== */
const L = require("./_lib");

function qs(url, key) {
  const m = new RegExp("[?&]" + key + "=([^&]*)").exec(url || "");
  return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : "";
}

/* 2026-12-28T09:00:00Z → 2026.12.28 (한국시간 기준) */
function ymd(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return k.getUTCFullYear() + "." + p(k.getUTCMonth() + 1) + "." + p(k.getUTCDate());
}

module.exports = async (req, res) => {
  let count = parseInt(qs(req.url, "count"), 10);
  if (!count || count < 1) count = 6;
  if (count > 60) count = 60;

  const group = qs(req.url, "group").trim();

  let path =
    "/rest/v1/news_items?select=title,source,link,published_at,image,keyword" +
    "&hidden=eq.false&order=published_at.desc,id.desc&limit=" + count;
  if (group) path += "&keyword=eq." + encodeURIComponent(group);

  let rows = [];
  try {
    rows = await L.sb(path);
  } catch (e) {
    /* 기사를 못 불러와도 홈페이지가 깨지면 안 된다. 빈 목록을 준다. */
    return L.json(res, 200, { ok: false, error: "db", items: [] });
  }

  const items = (rows || []).map((r) => ({
    title: r.title,
    source: r.source || "",
    date: ymd(r.published_at),
    link: r.link,
    image: r.image || null,
    group: r.keyword || ""
  }));

  /* 하루 한 번만 바뀌는 내용이라 잠깐 묵혀 둬도 된다.
     vercel.json 에서 이 주소만 따로 허용해 둔다. */
  res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=86400");
  return L.json(res, 200, { ok: true, items: items });
};

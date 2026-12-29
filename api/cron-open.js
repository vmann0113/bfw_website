/* ===========================================================
   관람 예약 자동 오픈 (하루 한 번, 한국시간 14:00)

   vercel.json 의 crons 에 등록돼 있다. 하는 일은 하나뿐이다 —
   오픈 시각이 됐으면 서버 스위치를 켜고, 아니면 아무것도 하지 않는다.

     GET /api/cron-open         자동 실행(Vercel)이 부르는 주소
     GET /api/cron-open?dry=1   켜지 않고 지금 판정만 확인 (관리 열쇠 필요)

   실제 동작은 api/_open.js 에 있다. 날짜·시각도 거기서 고친다.
   =========================================================== */
const L = require("./_lib");
const OPEN = require("./_open");
const SEASON = require("./_season");

function qs(url, key) {
  const m = new RegExp("[?&]" + key + "=([^&]*)").exec(url || "");
  return m ? decodeURIComponent(m[1]) : null;
}

module.exports = async (req, res) => {
  /* 행사 종료 잠금 — api/cron-remind.js 와 같은 이유.
     켜진 채로 두면 예약 스위치를 다시 켜고 demo 예약을 지운다.
     스위치는 api/_season.js 에서 고친다. */
  if (SEASON.ENDED) {
    return L.json(res, 200, { ok: true, skipped: "ended", note: "행사가 종료되었습니다" });
  }

  const dry = qs(req.url || "", "dry") === "1";

  /* 바깥에서 함부로 부르지 못하게 막는다.

     예전에는 CRON_SECRET 이 설정돼 있을 때만 검사했다. 설정이 비어 있으면
     검사를 통째로 건너뛰어, 주소만 알면 누구나 부를 수 있었다.
     설정이 지워졌을 때 조용히 공개로 바뀌는 쪽이 더 위험하므로
     이제는 열쇠가 없으면 거절한다.

     열쇠는 두 가지를 받는다.
       CRON_SECRET  Vercel 크론이 Authorization 머리글에 실어 보낸다
       ADMIN_KEY    사람이 손으로 점검할 때 쓴다

     dry 조회도 함께 잠근다. 바꾸는 건 없지만 예약번호가 섞여 나오는데,
     예약번호는 그대로 입장권을 여는 열쇠다. */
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
    const key = qs(req.url || "", "key") || "";
    const ok = keys.some(function (s) {
      return auth === "Bearer " + s || hdr === s || key === s;
    });
    if (!ok) return L.json(res, 401, { ok: false, error: "unauthorized" });
  }

  const open = await OPEN.maybeOpen(dry);
  return L.json(res, 200, { ok: true, openAt: OPEN.OPEN_AT, open: open });
};

/* ===========================================================
   전날 관람 안내 (알림톡 UL_0999)

   하루에 한 번 자동 실행되어, 내일 패션쇼를 예약한 분들에게
   안내를 보낸다. vercel.json 의 crons 에 등록돼 있다.

     GET /api/cron-remind          자동 실행(Vercel)이 부르는 주소
     GET /api/cron-remind?dry=1    보내지 않고 대상 건수만 확인
     GET /api/cron-remind?date=2026.10.30   날짜를 직접 지정

   같은 예약에 두 번 나가지 않는다 — 이미 'sent' 이력이 있는 건은
   제외하고, 데이터베이스에도 (예약, 종류) 고유 인덱스가 걸려 있다.
   그래서 실행이 겹치거나 중간에 끊겨도 다시 부르면 이어서 보낸다.
   =========================================================== */
const L = require("./_lib");
const SEASON = require("./_season");

/* 한국 시간 기준 '내일' 을 'YYYY.MM.DD' 로. shows/reservations 의
   date 컬럼이 이 형식의 문자열이다. */
function kstTomorrow() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  kst.setUTCDate(kst.getUTCDate() + 1);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  return y + "." + m + "." + d;
}

function qs(url, key) {
  const m = new RegExp("[?&]" + key + "=([^&]*)").exec(url || "");
  return m ? decodeURIComponent(m[1]) : null;
}

/* 관람 예약 자동 오픈은 api/_open.js 가 맡는다.
   본 담당은 /api/cron-open (한국시간 14:00) 이고, 여기서 한 번 더 부르는 것은
   그쪽이 실패했을 때를 대비한 예비다. 오픈 시각 전에는 아무 일도 하지 않는다. */
const OPEN = require("./_open");

module.exports = async (req, res) => {
  /* 행사 종료 잠금. 2026-11-03, 행사가 끝난 뒤에도 예약 완료 안내가
     날마다 다시 나갔다.

     원인은 세 가지였고 2026-12-29 에 모두 고쳤다.
       · 아래 catchUp() 이 날짜를 보지 않아 지난 쇼까지 대상으로 삼았다
       · 실패가 몇 번 쌓이든 다음 날 다시 시도했다
       · '보낸 이력' 을 순서 없이 끊어 읽어, 보낸 분이 안 보낸 것으로 읽혔다

     고쳤어도 잠금은 그대로 둔다. 행사가 끝났으므로 보낼 안내가 없다.
     스위치는 api/_season.js 에서 고친다. */
  if (SEASON.ENDED) {
    return L.json(res, 200, {
      ok: true, skipped: "ended",
      note: "행사가 종료되어 안내를 보내지 않습니다"
    });
  }

  const url = req.url || "";
  const dry = qs(url, "dry") === "1";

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

  /* 안내 발송보다 먼저, 오픈 시각이 됐는지 확인한다.
     여기서 실패해도 아래 안내 발송은 그대로 진행한다. */
  const open = await OPEN.maybeOpen(dry);

  const date = qs(url, "date") || kstTomorrow();

  let targets;
  try {
    targets = await L.reminderTargets(date);
  } catch (e) {
    return L.json(res, 500, {
      ok: false, error: "lookup failed",
      status: e && e.status, detail: (e && e.data) || String(e && e.message)
    });
  }

  /* 한 건씩 보내므로 한 사람에 3~4초가 걸린다. 수백 명을 한 번에 돌리면
     실행 시간 제한에 걸려 중간에 끊긴다. 그래서 한 번에 이만큼만 보내고
     나머지는 다음 실행이 이어받는다. 이미 보낸 사람은 대상에서 빠지므로
     몇 번을 더 불러도 같은 사람에게 두 번 가지 않는다.
     vercel.json 에 같은 주소를 10분 간격으로 몇 번 더 걸어 두었다. */
  const LIMIT = Math.max(1, Math.min(1000, parseInt(qs(url, "limit") || "250", 10) || 250));
  const waiting = targets.length;
  targets = targets.slice(0, LIMIT);
  const left = waiting - targets.length;

  /* 예약 안내를 끝내 못 받은 사람에게 보낸다.
     발송은 관람객 브라우저가 부르는 구조라, 등록 직후 신호가 끊기면
     아무 기록 없이 누락된다. 날마다 한 번 훑어 메운다. */
  async function catchUp() {
    let miss = [];
    /* 한 번에 보내는 양을 전날 안내와 같은 상한으로 묶는다.
       상한이 없으면 실행 시간 제한에 걸려 중간에 끊기고,
       끊긴 뒤에는 어디까지 보냈는지 기록이 어긋난다. */
    try { miss = await L.missedTargets({ limit: LIMIT }); }
    catch (e) { return { error: "조회 실패", detail: String(e && e.message) }; }
    if (!miss.length) return { count: 0 };
    if (dry) return { count: miss.length, codes: miss.slice(0, 20).map(function (r) { return r.code; }) };

    const its = miss.map(function (r) {
      return { to: L.digits(r.phone), name: r.name || "", msg: L.buildMessage("reserved", r), row: r };
    });
    let bs;
    try { bs = await L.deliverBulk("reserved", its); } catch (e) { return { count: miss.length, error: "발송 실패" }; }
    const lg = [], sm = [];
    bs.forEach(function (b) {
      const st = b.result.ok ? (b.result.test ? "test" : "sent") : "failed";
      sm.push({ count: b.items.length, status: st, detail: b.result.detail });
      b.items.forEach(function (it) {
        lg.push({
          reservation_id: it.row.id, code: it.row.code, kind: "reserved",
          channel: b.result.channel, to_phone: it.row.phone,
          status: st, detail: b.result.detail || null
        });
      });
    });
    await L.logNotiMany(lg);
    return { count: miss.length, batches: sm };
  }

  if (dry) {
    return L.json(res, 200, {
      ok: true, date: date, mode: L.mode(), open: open,
      count: targets.length, waiting: waiting, left: left,
      shows: targets.reduce(function (acc, r) {
        acc[r.show_id] = (acc[r.show_id] || 0) + 1;
        return acc;
      }, {}),
      missed: await catchUp(),
      note: "보안키 확인됨"
    });
  }

  const missed = await catchUp();

  if (!targets.length) {
    return L.json(res, 200, {
      ok: true, date: date, open: open, count: 0,
      missed: missed, note: "전날 안내 대상은 없습니다"
    });
  }

  const items = targets.map(function (r) {
    return { to: L.digits(r.phone), name: r.name || "", msg: L.buildMessage("reminder", r), row: r };
  });

  let batches;
  try {
    batches = await L.deliverBulk("reminder", items);
  } catch (e) {
    return L.json(res, 500, { ok: false, error: "send failed", detail: String(e && e.message) });
  }

  /* 이력은 한 번에 기록한다. 묶음 단위 결과라 같은 묶음의 건은 같은 상태가 된다. */
  const logs = [];
  const summary = [];
  batches.forEach(function (b) {
    const st = b.result.ok ? (b.result.test ? "test" : "sent") : "failed";
    summary.push({ count: b.items.length, status: st, channel: b.result.channel, detail: b.result.detail });
    b.items.forEach(function (it) {
      logs.push({
        reservation_id: it.row.id, code: it.row.code, kind: "reminder",
        channel: b.result.channel, to_phone: it.row.phone,
        status: st, detail: b.result.detail || null
      });
    });
  });
  await L.logNotiMany(logs);

  return L.json(res, 200, {
    ok: true, date: date, mode: L.mode(),
    count: targets.length, left: left,
    sent: summary.filter(function (b) { return b.status === "sent"; }).length,
    failed: summary.filter(function (b) { return b.status === "failed"; }).length,
    missed: missed
  });
};

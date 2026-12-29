/* ===========================================================
   예약 완료 · 취소 안내 발송
   홈페이지가 예약/취소 직후 이 주소를 부른다.

   POST /api/notify
     { codes: ["BFW-S01-ABC123", ...], phone: "010-...", event: "reserved" }

   보내는 사람을 홈페이지가 정하지 않는다. 예약번호와 연락처가 서로
   맞는지 서버가 확인한 뒤, 그 예약에 적힌 번호로만 보낸다.
   그래서 남의 번호로 문자를 보내게 만들 수 없다.
   =========================================================== */
const L = require("./_lib");

/* 점검용 GET 은 관리자만 연다.

   예전에는 아무나 열 수 있었고, ?history=1 로 알림톡 발송 이력이
   그대로 나왔다. 본문에 관람객 이름과 예약 내역이 들어 있어
   주소만 알면 명단이 통째로 읽혔다.

   열쇠가 설정돼 있지 않으면 열어 주지 않는다(막는 쪽으로 실패한다).
   설정이 지워졌을 때 조용히 공개로 바뀌는 쪽이 더 위험하다.

   열쇠는 두 가지를 받는다.
     CRON_SECRET  Vercel 크론이 쓰는 값. 민감 항목이라 값을 다시 볼 수 없다.
     ADMIN_KEY    사람이 손으로 점검할 때 쓰는 값.
   둘 중 하나만 맞으면 연다. 비교는 글자 수가 같을 때 끝까지 훑어
   어디서 틀렸는지 시간으로 드러나지 않게 한다. */
function keyMatches(got, want) {
  want = want || "";
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}
function isAdmin(req) {
  const got = String(req.headers["x-cron-secret"] || (req.query && req.query.key) || "");
  if (!got) return false;
  return keyMatches(got, process.env.ADMIN_KEY) ||
         keyMatches(got, process.env.CRON_SECRET);
}

module.exports = async (req, res) => {
  // GET : 발송하지 않고 설정 상태만 알려준다 (값은 내보내지 않음)
  if (req.method === "GET") {
    /* 살아 있는지만 알려 준다. 관리 열쇠가 없으면 여기서 끝이다. */
    if (!isAdmin(req)) return L.json(res, 200, { ok: true });
    // ?ip=1 : 이 함수가 바깥으로 나갈 때 쓰는 IP. 알리고 IP 등록에 필요해서 잰다.
    if (req.url && req.url.indexOf("ip=1") >= 0) {
      try {
        const r = await fetch("https://api.ipify.org?format=json");
        const d = await r.json();
        return L.json(res, 200, { ok: true, outboundIp: d.ip, region: process.env.VERCEL_REGION || null });
      } catch (e) {
        return L.json(res, 200, { ok: false, error: String(e && e.message) });
      }
    }
    // ?relay=1 : 중계가 살아 있는지. 조용히 죽는 게 가장 위험해서 확인 수단을 둔다.
    if (req.url && req.url.indexOf("relay=1") >= 0) {
      const u = L.ALIGO.relayUrl;
      if (!u) return L.json(res, 200, { ok: false, relay: "미설정" });
      try {
        const r = await fetch(u + (u.indexOf("?") >= 0 ? "&" : "?") + "ip=1");
        const t = await r.text();
        let d = null;
        try { d = JSON.parse(t); } catch (e) { d = { raw: t.slice(0, 200) }; }
        return L.json(res, 200, { ok: r.ok, status: r.status, relay: d,
          note: "relay.outboundIp 를 알리고 발송 서버 IP 에 등록해야 합니다" });
      } catch (e) {
        return L.json(res, 200, { ok: false, relay: "응답 없음", detail: String(e && e.message) });
      }
    }
    if (req.query && req.query.tpl) {
      try {
        const d = await L.aligoTemplate(req.query.tpl === "1" ? "" : req.query.tpl);
        return L.json(res, 200, { ok: true, template: d });
      } catch (e) {
        return L.json(res, 200, { ok: false, error: String(e && e.message) });
      }
    }
    if (req.query && (req.query.mid || req.query.history)) {
      try {
        const d = await L.aligoHistory(req.query.mid || "", req.query.page, req.query.limit);
        return L.json(res, 200, { ok: true, history: d });
      } catch (e) {
        return L.json(res, 200, { ok: false, error: String(e && e.message) });
      }
    }
    return L.json(res, 200, { ok: true, health: L.health() });
  }
  if (req.method !== "POST") return L.json(res, 405, { ok: false, error: "POST only" });

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};

  /* 프레스 신청 안내(접수·승인)는 예약과 표가 달라 따로 처리한다.
     접수 : 연락처 + 기자명이 맞는 건        승인 : 연락처 + 승인번호가 맞는 건 */
  if (body.event === "press_received" || body.event === "press_approved") {
    return sendPress(req, res, body);
  }

  const kind = body.event === "cancelled" ? "cancelled"
    : body.event === "reminder" ? "reminder" : "reserved";
  // test:true → 모의 발송, test:false → 실제 발송, 없으면 환경변수를 따른다
  const opts = typeof body.test === "boolean" ? { test: body.test } : undefined;
  const phoneKey = L.digits(body.phone);
  let codes = body.codes || (body.code ? [body.code] : []);
  if (!Array.isArray(codes)) codes = [codes];
  codes = codes.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 10);

  if (!codes.length || phoneKey.length < 9) {
    return L.json(res, 400, { ok: false, error: "codes/phone required" });
  }

  let rows;
  try {
    rows = await L.findByCodes(codes.map((c) => c.replace(/^BFW-?/i, "")));
  } catch (e) {
    // 원인을 감추면 고칠 수가 없다. 키 값은 담지 않고 사유만 돌려준다.
    return L.json(res, 500, {
      ok: false, error: "lookup failed",
      status: e && e.status, detail: (e && e.data) || String(e && e.message)
    });
  }

  // 예약번호와 연락처가 맞는 건만 남긴다
  const mine = (rows || []).filter((r) => L.digits(r.phone) === phoneKey);
  if (!mine.length) return L.json(res, 404, { ok: false, error: "not found" });

  const out = [];
  for (const r of mine) {
    try {
      // 점검용 재발송 : 아무나 다시 보낼 수 없게 관리 열쇠를 요구한다
      const force = body.force === true &&
        !!process.env.CRON_SECRET &&
        (req.headers["x-cron-secret"] || "") === process.env.CRON_SECRET;
      if (!force && await L.alreadySent(r.id, kind)) {
        out.push({ code: r.code, status: "skipped", detail: "이미 보냄" });
        continue;
      }
      const msg = L.buildMessage(kind, r);
      const sent = await L.deliver(kind, L.digits(r.phone), r.name || "", msg, opts);
      // 모의 발송을 'sent' 로 남기면, 같은 예약의 실제 발송이 "이미 보냄"으로
      // 건너뛰어진다(notifications 고유 인덱스). 그래서 'test' 로 남긴다.
      await L.logNoti({
        reservation_id: r.id, code: r.code, kind,
        channel: sent.channel, to_phone: r.phone,
        status: sent.ok ? (sent.test ? "test" : "sent") : "failed",
        detail: sent.detail || null
      });
      out.push({
        code: r.code,
        status: sent.ok ? (sent.test ? "test" : "sent") : "failed",
        channel: sent.channel,
        detail: sent.detail,
        // 발송 설정이 없을 때는 어떤 내용이 나갈지 미리 보여준다
        preview: sent.channel === "dryrun" ? msg.sms : undefined
      });
    } catch (e) {
      out.push({ code: r.code, status: "failed", detail: String(e && e.message) });
    }
  }

  return L.json(res, 200, { ok: true, mode: L.mode(), results: out });
};

/* ---------- 프레스 신청 접수·승인 안내 ---------- */
async function sendPress(req, res, body) {
  const kind = body.event;
  const opts = typeof body.test === "boolean" ? { test: body.test } : undefined;
  const phoneKey = L.digits(body.phone);
  const reporter = String(body.reporter || "").replace(/\s/g, "").toLowerCase();
  const code = String(body.code || "").trim();

  if (phoneKey.length < 9) return L.json(res, 400, { ok: false, error: "phone required" });
  if (kind === "press_approved" && !code) return L.json(res, 400, { ok: false, error: "code required" });

  let rows;
  try {
    rows = await L.findPress(phoneKey);
  } catch (e) {
    return L.json(res, 500, { ok: false, error: "lookup failed", detail: String(e && e.message) });
  }

  // 연락처만으로 남의 신청에 안내가 가지 않도록, 기자명이나 승인번호까지 맞아야 한다
  const mine = (rows || []).filter(function (a) {
    if (kind === "press_approved") return a.code === code && a.status === "approved";
    return !reporter || (a.reporter_key || "") === reporter;
  });
  if (!mine.length) return L.json(res, 404, { ok: false, error: "not found" });

  const a = mine[0];
  const key = a.code || "PRS-" + phoneKey;   // 접수 단계에는 승인번호가 없다
  try {
    if (await L.alreadySentPress(key, kind)) {
      return L.json(res, 200, { ok: true, mode: L.mode(), results: [{ status: "skipped", detail: "이미 보냄" }] });
    }
    const msg = L.buildMessage(kind, a);
    const sent = await L.deliver(kind, phoneKey, a.reporter || "", msg, opts);
    await L.logNoti({
      reservation_id: null, code: key, kind,
      channel: sent.channel, to_phone: a.phone,
      status: sent.ok ? (sent.test ? "test" : "sent") : "failed",
      detail: sent.detail || null
    });
    return L.json(res, 200, {
      ok: true, mode: L.mode(),
      results: [{
        status: sent.ok ? (sent.test ? "test" : "sent") : "failed",
        channel: sent.channel, detail: sent.detail,
        preview: sent.channel === "dryrun" ? msg.sms : undefined
      }]
    });
  } catch (e) {
    return L.json(res, 500, { ok: false, error: "send failed", detail: String(e && e.message) });
  }
}

/* ===========================================================
   부산패션위크 — 알림 발송 공용 모듈 (서버 전용)
   이 파일은 Vercel 서버에서만 실행됩니다. 브라우저로 내려가지 않으므로
   여기서 읽는 키들은 관람객에게 노출되지 않습니다.

   필요한 환경변수 (Vercel → Settings → Environment Variables)
     SUPABASE_URL                예: https://xxxx.supabase.co
     SUPABASE_SERVICE_ROLE_KEY   Supabase 대시보드의 service_role 키 (절대 공개 금지)
     ALIGO_KEY                   알리고 API 키
     ALIGO_USER_ID               알리고 아이디
     ALIGO_SENDER                등록된 발신번호 (예: 0517446321)
   알림톡을 켤 때 추가
     ALIGO_SENDER_KEY            카카오 발신프로필 키
     ALIGO_TPL_RESERVED          예약완료 템플릿 코드
     ALIGO_TPL_REMINDER          전날 안내 템플릿 코드
     ALIGO_TPL_CANCELLED         취소 템플릿 코드
   선택
     ALIGO_TESTMODE=Y            실제 발송 없이 성공 응답만 받음 (요금 0원)
     SITE_URL                    안내 문자에 넣을 주소
     CRON_SECRET                 전날 안내 자동발송 보호용 임의 문자열
   =========================================================== */

const SB_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SITE = (process.env.SITE_URL || "https://www.busanfashionweek.com").replace(/\/$/, "");

const ALIGO = {
  key: process.env.ALIGO_KEY || "",
  userId: process.env.ALIGO_USER_ID || "",
  sender: process.env.ALIGO_SENDER || "",
  senderKey: process.env.ALIGO_SENDER_KEY || "",
  tpl: {
    reserved: process.env.ALIGO_TPL_RESERVED || "",
    reminder: process.env.ALIGO_TPL_REMINDER || "",
    cancelled: process.env.ALIGO_TPL_CANCELLED || "",
    press_received: process.env.ALIGO_TPL_PRESS_RECEIVED || "",
    press_approved: process.env.ALIGO_TPL_PRESS_APPROVED || ""
  },
  testmode: process.env.ALIGO_TESTMODE === "Y" ? "Y" : "N",
  // 알리고는 호출 서버 IP 를 화이트리스트로 막는다. Vercel 은 IP 가 수시로
  // 바뀌어 등록이 불가능하므로, 고정 IP 를 가진 중계를 거쳐 나간다.
  // 비워두면 알리고로 직접 호출한다(= IP 제한이 풀린 계정).
  relayUrl: (process.env.ALIGO_RELAY_URL || "").trim(),
  relaySecret: process.env.ALIGO_RELAY_SECRET || ""
};

const hasSms = () => !!(ALIGO.key && ALIGO.userId && ALIGO.sender);
const hasAlimtalk = (kind) => !!(hasSms() && ALIGO.senderKey && ALIGO.tpl[kind]);

const digits = (v) => String(v == null ? "" : v).replace(/[^0-9]/g, "");

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

/* ---------- Supabase (서버 키로 접근) ---------- */
async function sb(path, opts = {}) {
  if (!SB_URL || !SB_KEY) throw new Error("supabase-env-missing");
  const r = await fetch(SB_URL + path, {
    method: opts.method || "GET",
    headers: Object.assign(
      {
        apikey: SB_KEY,
        Authorization: "Bearer " + SB_KEY,
        "Content-Type": "application/json"
      },
      opts.headers || {}
    ),
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const t = await r.text();
  const data = t ? JSON.parse(t) : null;
  if (!r.ok) throw Object.assign(new Error("supabase"), { status: r.status, data });
  return data;
}

const RESV_COLS =
  "id,code,show_id,title_ko,show_title,lineup,day,date,start_time,end_time,venue," +
  "name,phone,phone_key,seat_label,status,source";

async function findByCodes(codes) {
  const list = codes.map((c) => `"${String(c).replace(/[^A-Za-z0-9-]/g, "")}"`).join(",");
  return sb(`/rest/v1/reservations?select=${RESV_COLS}&code=in.(${list})`);
}

/* 프레스 신청 : 예약과 표가 다르므로 따로 찾는다 */
const PRESS_COLS = "id,media,reporter,phone,phone_key,reporter_key,days,status,code";

async function findPress(phoneKey) {
  const q = String(phoneKey || "").replace(/[^0-9]/g, "");
  if (q.length < 9) return [];
  return sb(`/rest/v1/press_applications?select=${PRESS_COLS}&phone_key=eq.${q}`);
}

/* 프레스는 예약번호가 없으므로 접수 코드 대신 연락처+종류로 중복을 막는다 */
async function alreadySentPress(key, kind) {
  const rows = await sb(
    `/rest/v1/notifications?select=id&code=eq.${encodeURIComponent(key)}&kind=eq.${kind}&status=eq.sent&limit=1`
  );
  return Array.isArray(rows) && rows.length > 0;
}

async function alreadySent(reservationId, kind) {
  const rows = await sb(
    `/rest/v1/notifications?select=id&reservation_id=eq.${reservationId}&kind=eq.${kind}&status=eq.sent&limit=1`
  );
  return Array.isArray(rows) && rows.length > 0;
}

async function logNoti(entry) {
  try {
    await sb("/rest/v1/notifications", { method: "POST", body: entry });
  } catch (e) {
    /* 이력 기록 실패가 발송 자체를 막지는 않는다 */
  }
}

/* 여러 건을 한 번에 기록한다. 1500건을 한 건씩 넣으면 시간이 모자란다.

   묶음 넣기는 한 건이라도 걸리면 그 묶음 전체가 들어가지 않는다.
   예전에는 그걸 그냥 넘겨서, 중복 한 건 때문에 나머지 499건의
   발송 기록이 통째로 사라졌다. 기록이 없으면 "아직 안 보냈다"가 되어
   다음 실행이 같은 분들에게 다시 보냈다.

   그래서 묶음이 실패하면 한 건씩 다시 넣는다. 느리지만 기록은 남는다. */
async function logNotiMany(entries) {
  if (!entries || !entries.length) return { ok: 0, dup: 0, error: 0 };
  const tally = { ok: 0, dup: 0, error: 0 };
  for (let i = 0; i < entries.length; i += 500) {
    const chunk = entries.slice(i, i + 500);
    try {
      await sb("/rest/v1/notifications", { method: "POST", body: chunk });
      tally.ok += chunk.length;
      continue;
    } catch (e) {
      /* 묶음이 막혔다. 어느 건이 문제인지 모르므로 한 건씩 넣어 본다. */
    }
    for (const one of chunk) {
      try {
        await sb("/rest/v1/notifications", { method: "POST", body: one });
        tally.ok++;
      } catch (e) {
        /* 같은 예약에 이미 'sent' 가 있으면 고유 인덱스가 막는다 — 정상 동작 */
        if (e && e.status === 409) tally.dup++;
        else tally.error++;
      }
    }
  }
  return tally;
}

/* 1000건씩 끊어서 전부 가져온다 (PostgREST 기본 상한을 넘기지 않기 위해)

   순서를 지정하지 않은 주소에는 쓰지 않는다. 순서가 없으면 서버가
   페이지마다 다른 차례로 돌려주기 때문에, 끊어 받는 사이에 빠지는 건이
   생긴다. 2026년에 '보낸 이력' 을 이렇게 읽어 이미 보낸 분이 안 보낸
   것으로 판정됐고, 같은 분에게 안내가 되풀이해 나갔다.

   같은 값이 여러 건 있을 수 있는 칸(created_at 등)만으로는 모자라서,
   겹치지 않는 칸(id)을 함께 지정해야 한다. */
async function sbAll(path) {
  if (path.indexOf("order=") < 0) {
    throw new Error("sbAll: 순서(order)를 지정하지 않은 주소는 끊어 받을 수 없다 — " + path);
  }
  const out = [];
  const step = 1000;
  for (let from = 0; ; from += step) {
    const sep = path.indexOf("?") >= 0 ? "&" : "?";
    const rows = await sb(path + sep + "limit=" + step + "&offset=" + from);
    if (!Array.isArray(rows) || !rows.length) break;
    out.push.apply(out, rows);
    if (rows.length < step) break;
  }
  return out;
}

/* 전날 안내를 보내야 할 예약. 이미 보낸 건은 뺀다. */
async function reminderTargets(dateStr) {
  const rows = await sbAll(
    "/rest/v1/reservations?select=" + RESV_COLS +
    "&date=eq." + encodeURIComponent(dateStr) + "&status=eq.reserved&order=created_at,id"
  );
  const done = await sbAll(
    "/rest/v1/notifications?select=reservation_id&kind=eq.reminder&status=eq.sent&order=id"
  );
  const skip = {};
  done.forEach(function (d) { if (d.reservation_id) skip[d.reservation_id] = true; });
  return rows.filter(function (r) { return !skip[r.id]; });
}

/* 예약 안내를 끝내 못 받은 사람.

   안내 발송은 관람객 브라우저가 등록 직후 /api/notify 를 부르는 구조다.
   그 사이 신호가 끊기거나 창을 닫으면 발송이 일어나지 않고, 실패 기록조차
   남지 않는다. 그래서 날마다 한 번 훑어 빠진 사람에게 보낸다. */
/* 한국 시간 오늘을 'YYYY.MM.DD' 로. reservations.date 가 이 형식이다. */
function kstToday() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  return y + "." + m + "." + d;
}

/* 예약 완료 안내를 끝내 못 받은 분을 찾는다.

   예전에는 날짜도 횟수도 보지 않았다. 그래서 행사가 끝난 뒤에도
   지난 쇼의 예약이 날마다 대상이 됐고, 발송이 거부되는 번호는
   거부될 때마다 다시 대상이 되어 끝없이 재시도됐다.

   이제 세 가지로 막는다.
     · 아직 지나지 않은 쇼만 본다 (지난 쇼에 안내를 보낼 이유가 없다)
     · 같은 예약에 실패가 쌓이면 더 시도하지 않는다
     · 한 번에 가져오는 건수에 상한을 둔다 */
async function missedTargets(opts) {
  opts = opts || {};
  const from = opts.from || kstToday();
  const maxTries = opts.maxTries == null ? 3 : opts.maxTries;
  const limit = opts.limit == null ? 300 : opts.limit;

  const rows = await sbAll(
    "/rest/v1/reservations?select=" + RESV_COLS +
    "&date=gte." + encodeURIComponent(from) +
    "&status=eq.reserved&order=created_at,id"
  );
  const log = await sbAll(
    "/rest/v1/notifications?select=reservation_id,status&kind=eq.reserved&order=id"
  );

  const sent = {}, tries = {};
  log.forEach(function (d) {
    if (!d.reservation_id) return;
    if (d.status === "sent") sent[d.reservation_id] = true;
    else if (d.status === "failed") tries[d.reservation_id] = (tries[d.reservation_id] || 0) + 1;
  });

  return rows
    .filter(function (r) { return !sent[r.id] && (tries[r.id] || 0) < maxTries; })
    .slice(0, limit);
}

/* ---------- 문구 만들기 ----------
   알림톡은 "승인된 템플릿과 한 글자라도 다르면" 발송이 거부된다.
   그래서 아래 tmplText() 는 등록한 템플릿의 고정 문구를 그대로 두고
   #{변수} 자리만 채운다. 템플릿을 고치면 여기도 같이 고쳐야 한다.

   대체문자(문자로 대신 나가는 경우)에는 버튼이 없으므로
   본문 끝에 링크를 글자로 붙인다. 이게 없으면 카톡을 못 받는 분은
   입장권을 열 방법이 없다.
   ---------------------------------------------------------------- */
const DOW = ["일", "월", "화", "수", "목", "금", "토"];

function whenLine(r) {
  // '2026.10.29' → '10.29(목) 11:00'
  const md = String(r.date || "").split(".").slice(1).join(".");
  let dow = "";
  try {
    const d = new Date(String(r.date || "").replace(/\./g, "-"));
    if (!isNaN(d)) dow = DOW[d.getDay()];
  } catch (e) {}
  return `${md}${dow ? "(" + dow + ")" : ""} ${r.start_time || ""}`;
}

// "연합쇼 ④" 만으로는 어떤 쇼인지 알 수 없으므로 참여 브랜드를 괄호로 덧붙인다
function showName(r) {
  const t = r.title_ko || r.show_title || "";
  return r.lineup ? `${t} (${r.lineup})` : t;
}
function seatText(r) { return r.seat_label || "자유석 · 선착순 착석"; }
function ticketUrl(r) { return `${SITE}/ticket.html?c=BFW-${r.code}`; }
function registerUrl() { return `${SITE}/register.html`; }

/* 승인 템플릿과 동일한 본문 (변수만 치환)
   2026-09-30 승인 : UL_9022 예약완료 / UL_9026 전날안내 / UL_9027 취소
                     UL_9028 프레스 접수 / UL_9029 프레스 승인
   본문이 승인 문구와 한 글자라도 다르면 발송이 통째로 거부된다. */
function tmplText(kind, r) {
  const 이름 = r.name || "";
  const 공연 = showName(r);
  const 일시 = whenLine(r);
  const 좌석 = seatText(r);
  const 예약번호 = "BFW-" + r.code;

  if (kind === "reserved") {
    return (
      `[2026 부산패션위크] 관람 예약이 완료되었습니다.\n\n` +
      `${이름}님, 예약 내용을 확인해 주세요.\n\n` +
      `▶ 패션쇼 : ${공연}\n` +
      `▶ 일시 : ${일시}\n` +
      `▶ 좌석 : ${좌석}\n` +
      `▶ 예약번호 : ${예약번호}\n\n` +
      `· 장소 : 벡스코 제1전시장 3B홀\n` +
      `· 시작 20분 전까지 입장대기해 주세요\n` +
      `· 입구에서 모바일 입장권 화면을 제시해 주세요\n` +
      `· 예약 취소는 홈페이지에서 하실 수 있습니다`
    );
  }
  if (kind === "reminder") {
    return (
      `[2026 부산패션위크] 내일 관람 예정입니다.\n\n` +
      `${이름}님, 내일 뵙겠습니다.\n\n` +
      `▶ 패션쇼 : ${공연}\n` +
      `▶ 일시 : ${일시}\n` +
      `▶ 좌석 : ${좌석}\n` +
      `▶ 예약번호 : ${예약번호}\n\n` +
      `· 장소 : 벡스코 제1전시장 3B홀\n` +
      `· 시작 20분 전까지 입장대기해 주세요\n` +
      `· 사정이 생기시면 홈페이지에서 취소해 주세요.\n` +
      `  다른 분이 관람하실 수 있습니다`
    );
  }
  if (kind === "press_received") {
    return (
      `[2026 부산패션위크] 프레스 신청이 접수되었습니다.\n\n` +
      `${r.reporter || ""}님, 신청 내용을 확인해 주세요.\n\n` +
      `▶ 매체 : ${r.media || ""}\n` +
      `▶ 취재일 : ${r.days || ""}\n\n` +
      `· 심사 후 승인 결과를 다시 안내해 드립니다\n` +
      `· 신청 내용은 홈페이지 프레스 신청 조회에서\n` +
      `  기자명과 연락처로 확인하실 수 있습니다`
    );
  }
  if (kind === "press_approved") {
    return (
      `[2026 부산패션위크] 프레스 신청이 승인되었습니다.\n\n` +
      `${r.reporter || ""}님, 취재 등록이 완료되었습니다.\n\n` +
      `▶ 매체 : ${r.media || ""}\n` +
      `▶ 취재일 : ${r.days || ""}\n` +
      `▶ 승인번호 : ${r.code || ""}\n\n` +
      `· 장소 : 벡스코 제1전시장 3B홀\n` +
      `· 홈페이지 프레스 신청 조회에서 프레스 QR을\n` +
      `  받으실 수 있습니다\n` +
      `· 행사 당일 프레스 데스크에서 QR을 제시하고\n` +
      `  비표를 받아 주세요`
    );
  }
  return (
    `[2026 부산패션위크] 관람 예약이 취소되었습니다.\n\n` +
    `${이름}님\n\n` +
    `▶ 패션쇼 : ${공연}\n` +
    `▶ 일시 : ${일시}\n` +
    `▶ 예약번호 : ${예약번호}\n\n` +
    `다시 예약하시려면 홈페이지를 이용해 주세요.`
  );
}

const TITLES = {
  reserved: "[부산패션위크] 관람 예약 완료",
  reminder: "[부산패션위크] 내일 관람 안내",
  cancelled: "[부산패션위크] 관람 예약 취소",
  press_received: "[부산패션위크] 프레스 신청 접수",
  press_approved: "[부산패션위크] 프레스 신청 승인"
};
function pressUrl() { return `${SITE}/press.html`; }

function buildMessage(kind, r) {
  const body = tmplText(kind, r);
  const isPress = kind === "press_received" || kind === "press_approved";
  const isCancel = kind === "cancelled";
  const link = isPress ? pressUrl() : isCancel ? registerUrl() : ticketUrl(r);
  // 버튼 이름도 승인 템플릿과 같아야 한다. 등록된 이름 끝에 화살표가 붙어 있다.
  const label = isPress
    ? (kind === "press_approved" ? "프레스 QR 보기 →" : "신청 조회 →")
    : isCancel ? "예약 페이지 →" : "모바일 입장권 보기 →";
  return {
    title: TITLES[kind] || TITLES.reserved,
    // 알림톡 본문 : 승인 템플릿과 동일해야 한다 (링크는 버튼이 담당)
    text: body,
    // 문자 / 대체문자 : 버튼이 없으므로 링크를 글자로 붙인다
    sms: `${body}\n\n▶ ${label}\n${link}`,
    button: { name: label, mo: link, pc: isCancel || isPress ? link : "" }
  };
}

/* ---------- 알리고 발송 ---------- */
async function postForm(url, params) {
  const body = new URLSearchParams();
  Object.keys(params).forEach((k) => {
    if (params[k] !== undefined && params[k] !== null && params[k] !== "") body.append(k, params[k]);
  });
  let r;
  if (ALIGO.relayUrl) {
    // 중계에 "이 주소로, 이 값들을 보내달라"고 넘긴다.
    // 알리고 API 키는 중계에 저장하지 않고 요청마다 실어 보낸다.
    r = await fetch(ALIGO.relayUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Relay-Secret": ALIGO.relaySecret
      },
      body: JSON.stringify({ url: url, form: body.toString() })
    });
  } else {
    r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" },
      body
    });
  }
  const t = await r.text();
  try {
    return JSON.parse(t);
  } catch (e) {
    return { result_code: -99, message: t.slice(0, 200) };
  }
}

/* 요청이 테스트/실제를 지정했으면 그걸 따르고, 없으면 환경변수를 따른다.
   환경변수를 고치려면 재배포가 필요해서, 요청 단위로 고를 수 있게 해 둔다. */
function resolveTest(opts) {
  if (opts && typeof opts.test === "boolean") return opts.test ? "Y" : "N";
  return ALIGO.testmode;
}

async function sendSms(to, msg, tmode) {
  const d = await postForm("https://apis.aligo.in/send/", {
    key: ALIGO.key,
    user_id: ALIGO.userId,
    sender: ALIGO.sender,
    receiver: to,
    msg: msg.sms,
    title: msg.title,
    msg_type: "LMS",
    testmode_yn: tmode || "N"
  });
  const ok = String(d.result_code) === "1";
  return {
    ok, channel: "sms", test: (tmode || "N") === "Y",
    detail: ok ? `msgid=${d.msg_id || ""}` : `${d.result_code} ${d.message || ""}`
  };
}

/* 발송 결과 캐묻기 — 알림톡이 거부되면 대체문자로 나가는데,
   묶음 응답만으로는 그 사실을 알 수 없다. mid 로 건별 결과를 본다. */
async function aligoHistory(mid, page, limit) {
  const url = mid
    ? "https://kakaoapi.aligo.in/akv10/history/detail/"
    : "https://kakaoapi.aligo.in/akv10/history/list/";
  const p = {
    apikey: ALIGO.key, userid: ALIGO.userId,
    page: Math.max(1, parseInt(page || 1, 10) || 1),
    limit: Math.max(1, Math.min(500, parseInt(limit || 10, 10) || 10))
  };
  if (mid) p.mid = mid;
  return postForm(url, p);
}

/* 승인된 템플릿 본문 받아오기 — 우리 본문과 글자 단위로 대조하기 위해서다 */
async function aligoTemplate(tplCode) {
  return postForm("https://kakaoapi.aligo.in/akv10/template/list/", {
    apikey: ALIGO.key,
    userid: ALIGO.userId,
    senderkey: ALIGO.senderKey,
    tpl_code: tplCode || ""
  });
}

async function aligoToken() {
  const tok = await postForm("https://kakaoapi.aligo.in/akv10/token/create/30/s/", {
    apikey: ALIGO.key,
    userid: ALIGO.userId
  });
  if (String(tok.code) !== "0" || !tok.token) {
    throw Object.assign(new Error("token"), { detail: `token ${tok.code} ${tok.message || ""}` });
  }
  return tok.token;
}

/* 알림톡 다건 발송. 알리고는 한 번에 최대 500명까지 받는다.
   items : [{ to, name, msg }]  — msg 는 buildMessage() 결과
   응답은 건별이 아니라 묶음 단위(성공/실패 건수)로만 온다. */

async function sendAlimtalkBulk(kind, items, tmode) {
  let token;
  try {
    token = await aligoToken();
  } catch (e) {
    return { ok: false, channel: "alimtalk", detail: e.detail || String(e && e.message) };
  }
  const p = {
    apikey: ALIGO.key,
    userid: ALIGO.userId,
    token: token,
    senderkey: ALIGO.senderKey,
    tpl_code: ALIGO.tpl[kind],
    sender: ALIGO.sender,
    // 알림톡이 막히면 문자로 대신 보낸다. 문자에는 버튼이 없으므로
    // 링크가 본문에 들어간 sms 를 쓴다.
    failover: "Y",
    testMode: tmode || "N"
  };
  items.forEach(function (it, i) {
    const n = i + 1;
    p["receiver_" + n] = it.to;
    p["recvname_" + n] = it.name || "";
    p["subject_" + n] = it.msg.title;
    p["message_" + n] = it.msg.text;
    p["button_" + n] = JSON.stringify({
      button: [{
        name: it.msg.button.name,
        linkType: "WL",
        linkTypeName: "웹링크",
        linkMo: it.msg.button.mo,
        linkPc: it.msg.button.pc || it.msg.button.mo
      }]
    });
    p["fsubject_" + n] = it.msg.title;
    p["fmessage_" + n] = it.msg.sms;
  });
  const d = await postForm("https://kakaoapi.aligo.in/akv10/alimtalk/send/", p);
  const ok = String(d.code) === "0";
  const info = d.info || {};
  return {
    ok,
    channel: "alimtalk",
    test: (tmode || "N") === "Y",
    detail: ok
      ? `mid=${info.mid || ""} 성공${info.scnt != null ? info.scnt : items.length}/실패${info.fcnt != null ? info.fcnt : 0}`
      : `${d.code} ${d.message || ""}`
  };
}

async function sendAlimtalk(kind, to, name, msg, tmode) {
  return sendAlimtalkBulk(kind, [{ to: to, name: name, msg: msg }], tmode);
}

/* 알림톡이 준비돼 있으면 알림톡, 아니면 문자. 둘 다 없으면 미리보기(발송 안 함) */
async function deliver(kind, to, name, msg, opts) {
  const tmode = resolveTest(opts);
  if (hasAlimtalk(kind)) {
    const r = await sendAlimtalk(kind, to, name, msg, tmode);
    if (r.ok) return r;
    // 알림톡 자체가 거부되면(예: 호출 IP 제한) 알리고의 자동 대체문자도
    // 작동하지 않는다. 안내가 아예 안 나가는 것보다는 문자로라도 보낸다.
    if (hasSms()) {
      const f = await sendSms(to, msg, tmode);
      return {
        ok: f.ok, channel: f.ok ? "sms(대체)" : "alimtalk", test: f.test,
        detail: "알림톡 실패(" + r.detail + ") → 문자 " + (f.ok ? "성공" : "실패(" + f.detail + ")")
      };
    }
    return r;
  }
  if (hasSms()) return sendSms(to, msg, tmode);
  return { ok: true, channel: "dryrun", test: true, detail: "발송 설정이 없어 미리보기만 했습니다" };
}

/* 다건 발송 — 한 건씩 보낸다. 반환값은 묶음별 결과 배열(묶음 하나에 한 명).

   예전에는 한 호출에 여러 명을 담아 보냈다. 그런데 우리는 고정 IP 중계
   서버(카페24 절약형)를 거쳐 나가고, 여러 명짜리 호출은 그쪽에서 처리가
   길어져 호스팅이 중간에 끊어 버린다. 알리고 응답 대신
   "페이지 로딩이 잠시 지연되었습니다" 안내 화면이 돌아오고, 그 묶음은
   통째로 실패한다. 2026-10-28 전날 안내에서 500명짜리도 50명짜리도 전부
   이렇게 죽었고, 5명짜리 하나만 통과했다. 같은 날 한 건씩 655건을 보냈을
   때는 실패가 0이었다.

   그래서 건별로 deliver() 를 부른다. 알림톡이 거부되면 문자로 대체되는
   처리까지 그대로 따라간다. 한 건이 3~4초 걸리므로 몇 건씩 나란히 보낸다.
   한 명이 실패해도 그 한 명만 실패로 남는다. */
const ALIMTALK_PARALLEL = 6;

async function deliverBulk(kind, items, opts) {
  const out = new Array(items.length);
  let next = 0;

  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      const it = items[i];
      let r;
      try {
        r = await deliver(kind, it.to, it.name, it.msg, opts);
      } catch (e) {
        r = {
          ok: false, channel: "alimtalk",
          detail: String((e && e.message) || e).slice(0, 180)
        };
      }
      out[i] = { result: r, items: [it] };
    }
  }

  const n = Math.max(1, Math.min(ALIMTALK_PARALLEL, items.length));
  const crew = [];
  for (let i = 0; i < n; i++) crew.push(worker());
  await Promise.all(crew);
  return out.filter(Boolean);
}

/* 지금 어떤 경로로 나가는지 알려준다 — 점검용.
   alimtalk : 알림톡으로 나감 (실패하면 문자로 자동 대체)
   sms      : 알림톡 설정이 없어 문자로만 나감
   dryrun   : 발송 설정이 아예 없어 미리보기만 하고 실제로는 안 나감 */
function mode() {
  var kinds = ["reserved", "reminder", "cancelled"];
  var ready = kinds.filter(function (k) { return hasAlimtalk(k); });
  if (ready.length === kinds.length) return "alimtalk";
  if (ready.length) return "alimtalk(" + ready.join(",") + ")+sms";
  if (hasSms()) return "sms";
  return "dryrun";
}

/* 설정이 어디까지 채워졌는지 — 값은 절대 내보내지 않고 채워졌는지만 */
function health() {
  return {
    mode: mode(),
    aligo: { key: !!ALIGO.key, userId: !!ALIGO.userId, sender: !!ALIGO.sender, senderKey: !!ALIGO.senderKey },
    // 템플릿 코드는 비밀이 아니다. 값이 그대로 보여야 '코드는 옛것인데 본문만 새것'
    // 같은 어긋남을 바로 잡을 수 있다.
    templates: ALIGO.tpl,
    // 주소는 비밀이 아니라 그대로, 키는 길이만 (오타·줄바꿈 섞임을 잡기 위해)
    supabase: { url: SB_URL || null, serviceKeyLen: SB_KEY.length, serviceKeyLooksJwt: SB_KEY.split(".").length === 3 },
    site: SITE,
    relay: ALIGO.relayUrl
      ? { set: true, secret: !!ALIGO.relaySecret, host: (ALIGO.relayUrl.match(/^https?:\/\/([^/]+)/) || [])[1] || null }
      : { set: false },
    testmode: ALIGO.testmode === "Y"
  };
}

module.exports = {
  json, digits, sb, sbAll, findByCodes, findPress, aligoHistory, aligoTemplate, alreadySent, alreadySentPress, logNoti, logNotiMany,
  reminderTargets, missedTargets, buildMessage, deliver, deliverBulk,
  hasSms, hasAlimtalk, mode, health, resolveTest, ALIGO, SITE
};

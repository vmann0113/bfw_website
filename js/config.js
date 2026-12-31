/* ===========================================================
   BUSAN FASHION WEEK — shared config layer
   Single source of truth for editable content.
   Stored in localStorage so the admin page and the public
   site share the same data on one origin.
   =========================================================== */
(function (global) {
  "use strict";

  var KEY = "bfw_config_v1";
  var SUBS_KEY = "bfw_submissions_v1";
  var RESV_KEY = "bfw_reservations_v1";
  var PRESS_KEY = "bfw_press_v1";
  var MEMBERS_KEY = "bfw_members_v1";
  var SESSION_KEY = "bfw_member_session_v1";

  /* -----------------------------------------------------------
     BACKEND KEYS — go-live switch.
     Fill these in to connect the real Supabase backend (see
     SUPABASE_SETUP.md). Kept OUT of the editable config object
     on purpose, so an admin "save" can never wipe them.
     Leave blank => the site runs in local/demo mode
     (reservations live only in this browser's storage).
  ----------------------------------------------------------- */
  var SUPABASE = {
    url: "https://hjcrzdzrgmubipxcgzce.supabase.co",
    anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhqY3J6ZHpyZ211YmlweGNnemNlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg1MTcwMzEsImV4cCI6MjEwNDA5MzAzMX0.T_61-FVfL0fKkR3IDEO8x30UQGfMWBVL6oQAF5m4tF8"
  };

  /* ---- default content (mirrors the original markup) ---- */
  var DEFAULTS = {
    brand: {
      logo: null,            // dataURL when uploaded; null = text fallback
      textPrimary: "BUSAN",
      textSecondary: "FW",
      nameKo: "부산패션위크"
    },

    event: {
      year: "2026",
      venue: "@BEXCO",
      dateLine: "10. 29. — 10. 31.",
      dateFull: "2026.10.29 (목) — 10.31 (토)"
    },

    /* D-Day countdown (visit 섹션) */
    countdown: {
      enabled: true,
      target: "2026-10-29T10:00",       // datetime-local 형식 · KST
      label: "D-DAY — 오프닝까지"
    },

    /* 행사 종료 안내.
       켜면 카운트다운 자리에 인사말이 들어가고 관람예약·프레스 신청
       진입점이 모두 닫힌다. 주소를 직접 친 사람도 안내문을 만난다.
       이 값은 baked() 로만 읽는다 — 예전에 관리자 화면을 쓴 브라우저에
       남아 있는 저장본이 종료 상태를 덮어쓰지 못하게 하기 위해서다. */
    closing: {
      enabled: true,
      message: "성원해주신 덕분에 성공적으로 행사가 종료되었습니다. 감사합니다. 내년에 또 만나요!"
    },

    /* per-section: enabled + offMode ("coming" | "hidden") */
    sections: {
      story:      { enabled: true, offMode: "coming", label: "About" },
      news:       { enabled: true, offMode: "hidden", label: "In the Press" },
      schedule:   { enabled: true, offMode: "coming", label: "Schedule" },
      lastyear:   { enabled: true, offMode: "hidden", label: "2025 Lineup" },
      brands:     { enabled: true, offMode: "hidden", label: "Designer Brands" },
      university: { enabled: true, offMode: "hidden", label: "University Show" },
      ir:         { enabled: false, offMode: "hidden", label: "Invest Connect" },
      media:      { enabled: false, offMode: "hidden", label: "On Film" },
      history:    { enabled: true,  offMode: "hidden", label: "History" },
      archive:    { enabled: false, offMode: "hidden", label: "Archive" },
      instagram:  { enabled: false, offMode: "hidden", label: "Instagram" },
      visit:      { enabled: true, offMode: "coming", label: "Visit & Register" }
    },

    /* On Film / media */
    media: {
      mode: "youtube",                 // "youtube" | "video" | "live"
      url: "",                         // youtube id OR full url OR mp4 (empty => 준비중)
      title: "2026 부산패션위크 · Official Highlight Film",
      live: false,                     // marks the source as a live stream
      poster: null                     // optional thumbnail dataURL
    },

    /* Press / news coverage — cards under the Media section.
       Auto mode pulls from the Naver News API via a small proxy (see PRESS_SETUP.md).
       Manual entries always show; auto results are merged in when configured. */
    press: {
      auto: true,                      // true => fetch from proxyUrl
      proxyUrl: "/api/news",           // 같은 주소에 있는 서버 함수 (api/news.js)
      query: "부산패션위크",            // search keyword
      count: 6,
      items: []                        // manual: [{title, source, date, link, image}]
    },

    /* Archive entries — feed both the index preview and archive.html.
       Empty by default; add real past events in the admin console. */
    archive: [],

    /* Instagram */
    instagram: {
      handle: "btfa_bfw",
      profileUrl: "https://www.instagram.com/btfa_bfw/",
      token: "",                       // IG Basic Display long-lived token (optional)
      userId: "",                      // IG user id for Graph API (optional)
      count: 6,
      posts: []                        // manual fallback: [{image, link, caption}]
    },

    /* Naver map (오시는 길) */
    map: {
      naverClientId: "3rq3r6poqp",     // NAVER Cloud Maps client id (ncpKeyId)
      lat: 35.16871,
      lng: 129.1339,
      zoom: 16,
      address: "벡스코(BEXCO) 제1전시장 3B홀",
      addressEn: "BEXCO Exhibition Hall 1, 3B · Busan"
    },

    /* Registration (legacy participate form — kept for back-compat) */
    register: {
      open: true,
      externalUrl: "",                 // if set, CTA links here instead of the built-in form
      deadline: "2026.10.10",
      note: "참가 신청은 심사 후 개별 안내됩니다."
    },

    /* Audience reservation — per-show, first-come-first-served */
    reserve: {
      published: false,                // false => hide entry points on the main site (launch later)
      open: true,                      // false => register page shows "마감" note
      note: "전 좌석 무료 · 1인 1석 · 선착순 마감. 예약 후 발급되는 QR을 현장에서 제시하세요.",
      defaultCap: 300
    },

    /* Press visit applications — reviewed & approved in admin */
    pressVisit: {
      open: true,
      note: "프레스 방문은 신청 후 심사를 거쳐 승인됩니다. 승인되면 프레스 QR이 발급되며, 행사 당일 프레스 데스크에서 QR 제시 후 비표를 수령하세요."
    },

    /* Participating designer brands — logo wall. Empty until recruitment;
       add brands (with logos) in the admin console. */
    brands: [
      { no: "01", name: "HARTONO GAN", nameKo: "HARTONO GAN", logo: "images/brand26-17.png", fill: true, cat: "intl", country: "INDONESIA", dark: true, link: "" },
      { no: "02", name: "LAKON", nameKo: "LAKON", logo: "images/brand26-16.png", fill: true, cat: "intl", country: "INDONESIA", link: "" },
      { no: "03", name: "코타로 타니야마", nameKo: "코타로 타니야마", logo: "images/brand26-src-14.png", fill: true, cat: "intl", country: "JAPAN", link: "" },
      { no: "04", name: "레뷰라", nameKo: "레뷰라", logo: "images/brand26-src-01.png", fill: true, cat: "kr", link: "" },
      { no: "05", name: "르망고", nameKo: "르망고", logo: "images/brand26-src-02.png", fill: true, cat: "kr", link: "" },
      { no: "06", name: "리온베", nameKo: "리온베", logo: "images/brand26-src-03.png", fill: true, cat: "kr", link: "" },
      { no: "07", name: "메르최", nameKo: "메르최", logo: "images/brand26-src-04.png", fill: true, cat: "kr", link: "" },
      { no: "08", name: "미지미지", nameKo: "미지미지", logo: "images/brand26-src-05.png", fill: true, cat: "kr", link: "" },
      { no: "09", name: "바주요", nameKo: "바주요", logo: "images/brand26-src-06.png", fill: true, cat: "kr", link: "" },
      { no: "10", name: "소언한복 × 경상국립대학교", nameKo: "소언한복 × 경상국립대학교", logo: "images/brand26-07-collab.png", fill: true, cat: "kr", link: "" },
      { no: "11", name: "소티에", nameKo: "소티에", logo: "images/brand26-src-08.png", fill: true, cat: "kr", link: "" },
      { no: "12", name: "스튜디오 디 뻬를라", nameKo: "스튜디오 디 뻬를라", logo: "images/brand26-src-09.png", fill: true, cat: "kr", link: "" },
      { no: "13", name: "오교", nameKo: "오교", logo: "images/brand26-src-10.png", fill: true, cat: "kr", link: "" },
      { no: "14", name: "이미경 뷰띠끄", nameKo: "이미경 뷰띠끄", logo: "images/brand26-src-11.png", fill: true, cat: "kr", link: "" },
      { no: "15", name: "이영희프레젠트", nameKo: "이영희프레젠트", logo: "images/brand26-src-12.png", fill: true, cat: "kr", link: "" },
      { no: "16", name: "카마모에", nameKo: "카마모에", logo: "images/brand26-src-13.png", fill: true, cat: "kr", link: "" },
      { no: "17", name: "프랭커스", nameKo: "프랭커스", logo: "images/brand26-15.png", fill: true, cat: "kr", dark: true, link: "" }
    ],

    /* Last year's (2025) participating lineup — split BRAND / UNIVERSITY (archive). */
    lastYear: {
      year: "2025",
      brands: [
        { name: "ERNESTO ABRAM", country: "INDONESIA", logo: "images/ly-ernesto-abram.png", link: "" },
        { name: "HARTONO GAN", country: "INDONESIA", logo: "images/ly-hartono-gan.png", dark: true, link: "" },
        { name: "Jérôme Blin", country: "FRANCE", logo: "images/ly-jerome-blin.png", link: "" },
        { name: "LAKON", country: "INDONESIA", logo: "images/ly-lakon.png", link: "" },
        { name: "강정석", logo: "images/ly-kangjungseok.png", link: "" },
        { name: "리온베", logo: "images/ly-reonve.png", fill: true, link: "" },
        { name: "마르즈", logo: "images/ly-marze.png", link: "" },
        { name: "바주요", logo: "images/ly-bajuyo.png", link: "" },
        { name: "박상조", logo: "images/ly-parksangjo.png", link: "" },
        { name: "부띠끄걸 × 경상국립대", logo: "images/ly-boutiquegirl.png", link: "" },
        { name: "스튜디오 디 뻬를라", logo: "images/ly-diperla.png", link: "" },
        { name: "신시얼리준", logo: "images/ly-sincerelyjune.png", link: "" },
        { name: "아꼬아", logo: "images/ly-accoa.png", link: "" },
        { name: "일로제", logo: "images/ly-ilroze.png", link: "" },
        { name: "이미경 뷰띠끄", logo: "images/ly-leemikyung.png", link: "" },
        { name: "이영희 프리젠트", logo: "images/ly-leeyounghee.png", link: "" },
        { name: "제이와이어패럴", logo: "images/ly-jyapparel.png", link: "" },
        { name: "PPBSTUDIO", logo: "images/ly-ppb.png", link: "" },
        { name: "13프로젝트", logo: "images/ly-13project.png", link: "" }
      ],
      universities: [
        { name: "경성대학교", country: "패션디자인학과", logo: "images/ly-uni-kyungsung.png", link: "" },
        { name: "동명대학교", country: "패션디자인학과", logo: "images/ly-uni-tongmyong.png", link: "" },
        { name: "동서대학교", country: "패션디자인학과", logo: "images/ly-uni-dongseo.png", link: "" },
        { name: "동아대학교", country: "패션디자인학과", logo: "images/ly-uni-donga.png", link: "" },
        { name: "동의대학교", country: "패션디자인학과", logo: "images/ly-uni-dongeui.png", link: "" },
        { name: "국립부경대학교", country: "패션디자인학과", logo: "images/ly-uni-pukyong.png", link: "" },
        { name: "부산대학교", country: "의류학과", logo: "images/ly-uni-pusan.png", link: "" },
        { name: "신라대학교", country: "디자인학부 패션디자인전공", logo: "images/ly-uni-silla.png", link: "" },
        { name: "영산대학교", country: "패션디자인학과", logo: "images/ly-uni-youngsan.png", link: "" }
      ]
    },

    /* Participating universities — logo wall. Empty until the open call;
       add schools (with logos) in the admin console. */
    universities: [
      { name: "경성대학교", country: "패션디자인학과", logo: "images/ly-uni-kyungsung.png", link: "" },
      { name: "동명대학교", country: "패션디자인학과", logo: "images/ly-uni-tongmyong.png", link: "" },
      { name: "동서대학교", country: "패션디자인학과", logo: "images/ly-uni-dongseo.png", link: "" },
      { name: "동아대학교", country: "패션디자인학과", logo: "images/ly-uni-donga.png", link: "" },
      { name: "동의대학교", country: "패션디자인학과", logo: "images/ly-uni-dongeui.png", link: "" },
      { name: "국립부경대학교", country: "패션디자인학과", logo: "images/ly-uni-pukyong.png", link: "" },
      { name: "부산대학교", country: "의류학과", logo: "images/ly-uni-pusan.png", link: "" },
      { name: "신라대학교", country: "디자인학부 패션디자인전공", logo: "images/ly-uni-silla.png", link: "" },
      { name: "영산대학교", country: "패션디자인학과", logo: "images/ly-uni-youngsan.png", link: "" }
    ],

    /* Runway shows — each capped, reservable. Edit freely in admin.
       Times from the official 본행사 타임테이블; lineups TBD until confirmed. */
    shows: [
      { id: "S01", day: 1, date: "2026.10.29", dow: "목", time: "11:00", end: "11:50", title: "Opening",            titleKo: "패패부산X부산패션위크 개막식", lineup: "오프닝",                        venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S02", day: 1, date: "2026.10.29", dow: "목", time: "13:00", end: "13:30", title: "Joint Show ①",       titleKo: "연합쇼 ①",  lineup: "레뷰라X코타로 타니야마 · HARTONO GAN · Sofie · LAKON", tag: "브랜드", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S03", day: 1, date: "2026.10.29", dow: "목", time: "14:30", end: "15:00", title: "Joint Show ②",       titleKo: "연합쇼 ②",  lineup: "동아대학교", tag: "대학", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S04", day: 1, date: "2026.10.29", dow: "목", time: "16:00", end: "16:30", title: "Joint Show ③",       titleKo: "연합쇼 ③",  lineup: "이미경 뷰띠끄 · Xiangqiao Sheng · 르망고", tag: "브랜드", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S05", day: 2, date: "2026.10.30", dow: "금", time: "10:30", end: "11:00", title: "Joint Show ④",       titleKo: "연합쇼 ④",  lineup: "오교 · 리온베 · 이영희 프리젠트", tag: "브랜드", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S06", day: 2, date: "2026.10.30", dow: "금", time: "12:00", end: "12:30", title: "Joint Show ⑤",       titleKo: "연합쇼 ⑤",  lineup: "국립부경대학교 · 동명대학교 · 소언한복X경상국립대", tag: "대학", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S07", day: 2, date: "2026.10.30", dow: "금", time: "14:00", end: "16:00", title: "Design Competition", titleKo: "부산패션디자인경진대회 & 부산컬렉션", lineup: "", venue: "메인 런웨이", cap: 300, tbd: false, noReserve: true },
      { id: "S08", day: 2, date: "2026.10.30", dow: "금", time: "17:00", end: "17:30", title: "Joint Show ⑥",       titleKo: "연합쇼 ⑥",  lineup: "동의대학교 · 경성대학교", tag: "대학", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S09", day: 3, date: "2026.10.31", dow: "토", time: "11:00", end: "11:30", title: "Joint Show ⑦",       titleKo: "연합쇼 ⑦",  lineup: "신라대학교 · 영산대학교", tag: "대학", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S10", day: 3, date: "2026.10.31", dow: "토", time: "13:00", end: "13:30", title: "Joint Show ⑧",       titleKo: "연합쇼 ⑧",  lineup: "부산대학교", tag: "대학", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S11", day: 3, date: "2026.10.31", dow: "토", time: "14:30", end: "15:00", title: "Joint Show ⑨",       titleKo: "연합쇼 ⑨",  lineup: "카마모에X소티에 · 스튜디오 디 뻬를라 · 프랭커스", tag: "브랜드", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S12", day: 3, date: "2026.10.31", dow: "토", time: "16:00", end: "16:30", title: "Joint Show ⑩",       titleKo: "연합쇼 ⑩",  lineup: "메르최 · 미지미지 · 바주요", tag: "브랜드", venue: "메인 런웨이", cap: 300, tbd: false },
      { id: "S13", day: 3, date: "2026.10.31", dow: "토", time: "17:30", end: "18:00", title: "Joint Show ⑪",       titleKo: "연합쇼 ⑪",  lineup: "동서대학교", tag: "대학", venue: "메인 런웨이", cap: 300, tbd: false }
    ]
  };

  /* ---- BAKED: live site state exported 2026-08-04 — applied over DEFAULTS for all visitors ---- */
  var BAKED = {"brand":{"logo":null,"textPrimary":"BUSAN","textSecondary":"FW","nameKo":"부산패션위크"},"event":{"year":"2026","venue":"@BEXCO","dateLine":"10. 29. — 10. 31.","dateFull":"2026.10.29 (목) — 10.31 (토)"},"countdown":{"enabled":true,"target":"2026-10-29T10:00","label":"D-DAY — 오프닝까지"},"closing":{"enabled":true,"message":"성원해주신 덕분에 성공적으로 행사가 종료되었습니다. 감사합니다. 내년에 또 만나요!"},"sections":{"story":{"enabled":true,"offMode":"coming","label":"About"},"news":{"enabled":true,"offMode":"hidden","label":"In the Press"},"schedule":{"enabled":true,"offMode":"coming","label":"Schedule"},"lastyear":{"enabled":true,"offMode":"hidden","label":"2025 Lineup"},"brands":{"enabled":true,"offMode":"hidden","label":"Designer Brands"},"university":{"enabled":true,"offMode":"hidden","label":"University Show"},"ir":{"enabled":false,"offMode":"hidden","label":"Invest Connect"},"media":{"enabled":false,"offMode":"hidden","label":"On Film"},"history":{"enabled":true,"offMode":"hidden","label":"History"},"archive":{"enabled":false,"offMode":"hidden","label":"Archive"},"instagram":{"enabled":false,"offMode":"hidden","label":"Instagram"},"visit":{"enabled":true,"offMode":"coming","label":"Visit & Register"}},"media":{"mode":"youtube","url":"","title":"2026 부산패션위크 · Official Highlight Film","live":false,"poster":null},"press":{"auto":true,"proxyUrl":"/api/news","query":"부산패션위크","count":6,"items":[]},"archive":[],"instagram":{"handle":"busanfashionweek","profileUrl":"https://www.instagram.com/busanfashionweek","token":"","userId":"","count":6,"posts":[]},"map":{"naverClientId":"3rq3r6poqp","lat":35.16871,"lng":129.1339,"zoom":16,"address":"벡스코(BEXCO) 제1전시장 3B홀","addressEn":"BEXCO Exhibition Hall 1, 3B · Busan"},"register":{"open":true,"externalUrl":"","deadline":"2026.10.10","note":"참가 신청은 심사 후 개별 안내됩니다."},"reserve":{"published":true,"open":true,"note":"전 좌석 무료 · 1인 1석 · 선착순 마감. 예약 후 발급되는 QR을 현장에서 제시하세요.","defaultCap":300},"pressVisit":{"open":true,"note":"프레스 방문은 신청 후 심사를 거쳐 승인됩니다. 승인되면 프레스 QR이 발급되며, 행사 당일 프레스 데스크에서 QR 제시 후 비표를 수령하세요."},"brands":[{"no":"02","name":"LAKON","nameKo":"LAKON","logo":"images/brand26-16.png","cat":"intl","link":"","fill":true,"country":"INDONESIA"},{"no":"04","name":"레뷰라","nameKo":"레뷰라","logo":"images/brand26-src-01.png","cat":"kr","link":"","fill":true},{"no":"05","name":"르망고","nameKo":"르망고","logo":"images/brand26-src-02.png","cat":"kr","link":"","fill":true},{"no":"06","name":"리온베","nameKo":"리온베","logo":"images/brand26-src-03.png","cat":"kr","link":"","fill":true},{"no":"07","name":"메르최","nameKo":"메르최","logo":"images/brand26-src-04.png","cat":"kr","link":"","fill":true},{"no":"08","name":"미지미지","nameKo":"미지미지","logo":"images/brand26-src-05.png","cat":"kr","link":"","fill":true},{"no":"09","name":"바주요","nameKo":"바주요","logo":"images/brand26-src-06.png","cat":"kr","link":"","fill":true},{"no":"10","name":"소언한복 × 경상국립대학교","nameKo":"소언한복 × 경상국립대학교","logo":"images/brand26-07-collab.png","cat":"kr","link":"","fill":true},{"no":"11","name":"소티에","nameKo":"소티에","logo":"images/brand26-src-08.png","cat":"kr","link":"","fill":true},{"no":"12","name":"스튜디오 디 뻬를라","nameKo":"스튜디오 디 뻬를라","logo":"images/brand26-src-09.png","cat":"kr","link":"","fill":true},{"no":"13","name":"오교","nameKo":"오교","logo":"images/brand26-src-10.png","cat":"kr","link":"","fill":true},{"no":"14","name":"이미경 뷰띠끄","nameKo":"이미경 뷰띠끄","logo":"images/brand26-src-11.png","cat":"kr","link":"","fill":true},{"no":"15","name":"이영희프레젠트","nameKo":"이영희프레젠트","logo":"images/brand26-src-12.png","cat":"kr","link":"","fill":true},{"no":"16","name":"카마모에","nameKo":"카마모에","logo":"images/brand26-src-13.png","cat":"kr","link":"","fill":true},{"no":"03","name":"코타로 타니야마","nameKo":"코타로 타니야마","logo":"images/brand26-src-14.png","cat":"intl","link":"","fill":true,"country":"JAPAN"},{"no":"17","name":"프랭커스","nameKo":"프랭커스","logo":"images/brand26-15.png","cat":"kr","link":"","fill":true,"dark":true},{"no":"01","name":"HARTONO GAN","nameKo":"HARTONO GAN","logo":"images/brand26-17.png","cat":"intl","link":"","fill":true,"country":"INDONESIA","dark":true}],"shows":[{"id":"S01","day":1,"date":"2026.10.29","dow":"목","time":"11:00","end":"11:50","title":"Opening","titleKo":"패패부산X부산패션위크 개막식","lineup":"오프닝","venue":"메인 런웨이","cap":300,"tbd":false},{"id":"S02","day":1,"date":"2026.10.29","dow":"목","time":"13:00","end":"13:30","title":"Joint Show ①","titleKo":"연합쇼 ①","lineup":"레뷰라X코타로 타니야마 · HARTONO GAN · Sofie · LAKON","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"브랜드"},{"id":"S03","day":1,"date":"2026.10.29","dow":"목","time":"14:30","end":"15:00","title":"Joint Show ②","titleKo":"연합쇼 ②","lineup":"동아대학교","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"대학"},{"id":"S04","day":1,"date":"2026.10.29","dow":"목","time":"16:00","end":"16:30","title":"Joint Show ③","titleKo":"연합쇼 ③","lineup":"이미경 뷰띠끄 · Xiangqiao Sheng · 르망고","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"브랜드"},{"id":"S05","day":2,"date":"2026.10.30","dow":"금","time":"10:30","end":"11:00","title":"Joint Show ④","titleKo":"연합쇼 ④","lineup":"오교 · 리온베 · 이영희 프리젠트","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"브랜드"},{"id":"S06","day":2,"date":"2026.10.30","dow":"금","time":"12:00","end":"12:30","title":"Joint Show ⑤","titleKo":"연합쇼 ⑤","lineup":"국립부경대학교 · 동명대학교 · 소언한복X경상국립대","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"대학"},{"id":"S07","day":2,"date":"2026.10.30","dow":"금","time":"14:00","end":"16:00","title":"Design Competition","titleKo":"부산패션디자인경진대회 & 부산컬렉션","lineup":"","venue":"메인 런웨이","cap":300,"tbd":false,"noReserve":true},{"id":"S08","day":2,"date":"2026.10.30","dow":"금","time":"17:00","end":"17:30","title":"Joint Show ⑥","titleKo":"연합쇼 ⑥","lineup":"동의대학교 · 경성대학교","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"대학"},{"id":"S09","day":3,"date":"2026.10.31","dow":"토","time":"11:00","end":"11:30","title":"Joint Show ⑦","titleKo":"연합쇼 ⑦","lineup":"신라대학교 · 영산대학교","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"대학"},{"id":"S10","day":3,"date":"2026.10.31","dow":"토","time":"13:00","end":"13:30","title":"Joint Show ⑧","titleKo":"연합쇼 ⑧","lineup":"부산대학교","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"대학"},{"id":"S11","day":3,"date":"2026.10.31","dow":"토","time":"14:30","end":"15:00","title":"Joint Show ⑨","titleKo":"연합쇼 ⑨","lineup":"카마모에X소티에 · 스튜디오 디 뻬를라 · 프랭커스","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"브랜드"},{"id":"S12","day":3,"date":"2026.10.31","dow":"토","time":"16:00","end":"16:30","title":"Joint Show ⑩","titleKo":"연합쇼 ⑩","lineup":"메르최 · 미지미지 · 바주요","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"브랜드"},{"id":"S13","day":3,"date":"2026.10.31","dow":"토","time":"17:30","end":"18:00","title":"Joint Show ⑪","titleKo":"연합쇼 ⑪","lineup":"동서대학교","venue":"메인 런웨이","cap":300,"tbd":false,"tag":"대학"}]};


  /* -----------------------------------------------------------
     전화번호 입력 도우미
     숫자만 받고 하이픈을 자동으로 넣는다. 입력칸마다 따로 만들면
     서로 달라지므로 여기 한 곳에 둔다.
       입력 중  : 010-1234-5678 (3-4-4)
       입력 완료: 10자리면 010-123-4567 (3-3-4) 로 맞춘다
  ----------------------------------------------------------- */
  function formatPhone(v, done) {
    var d = String(v == null ? "" : v).replace(/[^0-9]/g, "").slice(0, 11);
    // 서울(02)만 지역번호가 두 자리다
    if (d.indexOf("02") === 0) {
      d = d.slice(0, 10);
      if (d.length <= 2) return d;
      if (d.length <= 5) return "02-" + d.slice(2);
      if (d.length <= 9) return "02-" + d.slice(2, 5) + "-" + d.slice(5);
      return "02-" + d.slice(2, 6) + "-" + d.slice(6);
    }
    if (d.length <= 3) return d;
    if (d.length <= 7) return d.slice(0, 3) + "-" + d.slice(3);
    if (done && d.length === 10) return d.slice(0, 3) + "-" + d.slice(3, 6) + "-" + d.slice(6);
    return d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7);
  }

  function bindPhone(el) {
    if (!el || el.__phoneBound) return;
    el.__phoneBound = true;
    el.setAttribute("inputmode", "numeric");
    el.setAttribute("autocomplete", "tel");
    el.setAttribute("maxlength", "13");

    el.addEventListener("input", function () {
      var pos = el.selectionStart;
      var atEnd = pos === el.value.length;
      // 커서 앞에 있던 숫자 개수를 세어 두었다가 포맷 후 같은 자리로 되돌린다
      var before = el.value.slice(0, pos).replace(/[^0-9]/g, "").length;
      var f = formatPhone(el.value, false);
      if (f === el.value) return;
      el.value = f;
      if (atEnd) { try { el.setSelectionRange(f.length, f.length); } catch (e) {} return; }
      var i = 0, n = 0;
      while (i < f.length && n < before) {
        if (f.charCodeAt(i) >= 48 && f.charCodeAt(i) <= 57) n++;
        i++;
      }
      try { el.setSelectionRange(i, i); } catch (e) {}
    });

    el.addEventListener("blur", function () { el.value = formatPhone(el.value, true); });
  }

  function bindPhonesIn(root) {
    var list = (root || document).querySelectorAll('input[type="tel"]');
    for (var i = 0; i < list.length; i++) bindPhone(list[i]);
  }

  /* ---- deep merge so new default keys appear for old saved data ---- */
  function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }
  function merge(base, over) {
    var out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!isObj(over)) return out;
    Object.keys(over).forEach(function (k) {
      if (isObj(base[k]) && isObj(over[k])) out[k] = merge(base[k], over[k]);
      else out[k] = over[k];
    });
    return out;
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = global.localStorage.getItem(KEY);
      var base = merge(clone(DEFAULTS), BAKED);
      if (!raw) return base;
      return merge(base, JSON.parse(raw));
    } catch (e) {
      return clone(DEFAULTS);
    }
  }

  function save(cfg) {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(cfg));
      return true;
    } catch (e) {
      // most likely quota (large images). surface to caller.
      return e;
    }
  }

  function reset() {
    try { global.localStorage.removeItem(KEY); } catch (e) {}
    return merge(clone(DEFAULTS), BAKED);
  }

  /* ---- registration submissions ---- */
  function loadSubs() {
    try { return JSON.parse(global.localStorage.getItem(SUBS_KEY)) || []; }
    catch (e) { return []; }
  }
  function addSub(entry) {
    var list = loadSubs();
    entry.id = "S" + Date.now();
    entry.at = new Date().toISOString();
    list.unshift(entry);
    try { global.localStorage.setItem(SUBS_KEY, JSON.stringify(list)); } catch (e) { return e; }
    return entry;
  }
  function saveSubs(list) {
    try { global.localStorage.setItem(SUBS_KEY, JSON.stringify(list)); return true; }
    catch (e) { return e; }
  }

  /* ---- audience reservations (per-show, first-come-first-served) ---- */
  function loadResv() {
    try { return JSON.parse(global.localStorage.getItem(RESV_KEY)) || []; }
    catch (e) { return []; }
  }
  function saveResv(list) {
    try { global.localStorage.setItem(RESV_KEY, JSON.stringify(list)); return true; }
    catch (e) { return e; }
  }
  function normCode(code) {
    return String(code == null ? "" : code).trim().toUpperCase()
      .replace(/\s+/g, "").replace(/^BFW-?/, "");
  }
  function activeFor(list, showId) {
    return list.filter(function (r) { return r.showId === showId && r.status !== "cancelled"; });
  }
  // count of valid (non-cancelled) reservations for a show
  function reservedCount(showId) { return activeFor(loadResv(), showId).length; }
  // does this phone already hold a seat for this show?
  function hasReservation(showId, phone) {
    return activeFor(loadResv(), showId).some(function (r) { return r.phone === phone; });
  }
  function makeCode(showId, list) {
    var stub = String(showId).toUpperCase().replace(/[^A-Z0-9]/g, "");
    var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no confusable chars
    for (var attempt = 0; attempt < 60; attempt++) {
      var s = "";
      for (var i = 0; i < 4; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
      var code = stub + "-" + s;
      if (!list.some(function (r) { return r.code === code; })) return code;
    }
    return stub + "-" + Date.now().toString(36).toUpperCase();
  }
  // attempt a reservation. returns {ok:true, entry} or {ok:false, reason:'full'|'dup'}
  function addResv(entry, cap) {
    var list = loadResv();
    var active = activeFor(list, entry.showId);
    if (cap && active.length >= cap) return { ok: false, reason: "full" };
    if (active.some(function (r) { return r.phone === entry.phone; })) return { ok: false, reason: "dup" };
    entry.id = "R" + Date.now() + Math.random().toString(36).slice(2, 6);
    entry.code = makeCode(entry.showId, list);
    entry.status = "reserved";
    entry.checkedIn = false;
    entry.checkedInAt = null;
    entry.at = new Date().toISOString();
    list.unshift(entry);
    var res = saveResv(list);
    if (res !== true) return { ok: false, reason: "storage", error: res };
    return { ok: true, entry: entry };
  }
  function findByCode(code) {
    var norm = normCode(code);
    if (!norm) return null;
    return loadResv().find(function (r) { return r.code === norm && r.status !== "cancelled"; }) || null;
  }
  function findByPhone(phone) {
    phone = String(phone || "").trim();
    return loadResv().filter(function (r) { return r.phone === phone && r.status !== "cancelled"; });
  }
  // mark a reservation as entered. {ok:true,entry} | {ok:false,reason:'notfound'|'already',entry?}
  function checkIn(code) {
    var list = loadResv();
    var norm = normCode(code);
    var r = list.find(function (x) { return x.code === norm && x.status !== "cancelled"; });
    if (!r) return { ok: false, reason: "notfound" };
    if (r.checkedIn) return { ok: false, reason: "already", entry: r };
    r.checkedIn = true;
    r.checkedInAt = new Date().toISOString();
    saveResv(list);
    return { ok: true, entry: r };
  }
  function undoCheckIn(id) {
    var list = loadResv();
    var r = list.find(function (x) { return x.id === id; });
    if (r) { r.checkedIn = false; r.checkedInAt = null; saveResv(list); }
    return r;
  }
  function cancelResv(id) {
    var list = loadResv();
    var r = list.find(function (x) { return x.id === id; });
    if (r) { r.status = "cancelled"; saveResv(list); }
    return r;
  }

  /* ---- members (간편 회원) ---- */
  function loadMembers() {
    try { return JSON.parse(global.localStorage.getItem(MEMBERS_KEY)) || []; } catch (e) { return []; }
  }
  function saveMembers(list) {
    try { global.localStorage.setItem(MEMBERS_KEY, JSON.stringify(list)); return true; } catch (e) { return e; }
  }
  function addMember(m) {
    var list = loadMembers();
    if (list.some(function (x) { return x.phone === m.phone; })) return { ok: false, reason: "dup" };
    m.id = "M" + Date.now() + Math.random().toString(36).slice(2, 6);
    m.at = new Date().toISOString();
    list.unshift(m);
    if (saveMembers(list) !== true) return { ok: false, reason: "storage" };
    return { ok: true, member: m };
  }
  function findMemberByPhone(phone) {
    phone = String(phone || "").trim();
    return loadMembers().find(function (m) { return m.phone === phone; }) || null;
  }
  function getSession() { try { return JSON.parse(global.localStorage.getItem(SESSION_KEY)); } catch (e) { return null; } }
  function setSession(m) { try { global.localStorage.setItem(SESSION_KEY, JSON.stringify(m)); } catch (e) {} }
  function clearSession() { try { global.localStorage.removeItem(SESSION_KEY); } catch (e) {} }

  /* ---- press visit applications ---- */
  function loadPress() {
    try { return JSON.parse(global.localStorage.getItem(PRESS_KEY)) || []; } catch (e) { return []; }
  }
  function savePress(list) {
    try { global.localStorage.setItem(PRESS_KEY, JSON.stringify(list)); return true; } catch (e) { return e; }
  }
  function addPressApp(e) {
    var list = loadPress();
    if (list.some(function (p) { return p.phone === e.phone && p.status !== "rejected"; })) return { ok: false, reason: "dup" };
    e.id = "P" + Date.now() + Math.random().toString(36).slice(2, 6);
    e.status = "pending";
    e.code = null;
    e.checkedIn = false;
    e.checkedInAt = null;
    e.at = new Date().toISOString();
    list.unshift(e);
    if (savePress(list) !== true) return { ok: false, reason: "storage" };
    return { ok: true, entry: e };
  }
  function findPressByPhone(phone) {
    phone = String(phone || "").trim();
    return loadPress().filter(function (p) { return p.phone === phone; });
  }
  function setPressStatus(id, status) {
    var list = loadPress();
    var p = list.find(function (x) { return x.id === id; });
    if (!p) return null;
    p.status = status;
    if (status === "approved" && !p.code) p.code = makeCode("PRS", list);
    savePress(list);
    return p;
  }
  function findPressByCode(code) {
    var norm = normCode(code);
    if (!norm) return null;
    return loadPress().find(function (p) { return p.code === norm && p.status === "approved"; }) || null;
  }
  function pressCheckIn(code) {
    var list = loadPress();
    var norm = normCode(code);
    var p = list.find(function (x) { return x.code === norm && x.status === "approved"; });
    if (!p) return { ok: false, reason: "notfound" };
    if (p.checkedIn) return { ok: false, reason: "already", entry: p };
    p.checkedIn = true;
    p.checkedInAt = new Date().toISOString();
    savePress(list);
    return { ok: true, entry: p };
  }
  function undoPressCheckIn(id) {
    var list = loadPress();
    var p = list.find(function (x) { return x.id === id; });
    if (p) { p.checkedIn = false; p.checkedInAt = null; savePress(list); }
    return p;
  }
  function deletePressApp(id) {
    savePress(loadPress().filter(function (x) { return x.id !== id; }));
    return true;
  }

  global.BFW = {
    KEY: KEY,
    formatPhone: formatPhone,
    bindPhone: bindPhone,
    bindPhonesIn: bindPhonesIn,
    // 브라우저 저장값(관리자 편집)이 덮을 수 없는 원본 설정.
    // 오픈 여부처럼 '남이 켜면 안 되는' 판단은 반드시 이걸로 한다.
    baked: function () { return merge(clone(DEFAULTS), BAKED); },
    SUPABASE: SUPABASE,
    hasBackend: function () { return !!(SUPABASE.url && SUPABASE.anonKey); },
    DEFAULTS: DEFAULTS,
    clone: clone,
    load: load,
    save: save,
    reset: reset,
    loadSubs: loadSubs,
    addSub: addSub,
    saveSubs: saveSubs,
    /* reservations */
    loadResv: loadResv,
    saveResv: saveResv,
    reservedCount: reservedCount,
    hasReservation: hasReservation,
    addResv: addResv,
    findByCode: findByCode,
    findByPhone: findByPhone,
    checkIn: checkIn,
    undoCheckIn: undoCheckIn,
    cancelResv: cancelResv,
    normCode: normCode,
    /* members */
    loadMembers: loadMembers,
    addMember: addMember,
    findMemberByPhone: findMemberByPhone,
    getSession: getSession,
    setSession: setSession,
    clearSession: clearSession,
    /* press visit */
    loadPress: loadPress,
    savePress: savePress,
    addPressApp: addPressApp,
    findPressByPhone: findPressByPhone,
    setPressStatus: setPressStatus,
    findPressByCode: findPressByCode,
    pressCheckIn: pressCheckIn,
    undoPressCheckIn: undoPressCheckIn,
    deletePressApp: deletePressApp
  };
})(window);

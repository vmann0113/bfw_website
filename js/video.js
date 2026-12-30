/* ===========================================================
   대문 홍보영상 · 프레스브리핑 영상

   브라우저는 소리가 켜진 자동재생을 막는다. 그래서 둘 다 소리를 끈
   채로 시작하고, 소리는 사람이 단추를 눌러 켠다.

   화면 크기에 따라 1080p 와 720p 중 하나만 받는다.
   데이터 절약 설정이나 '움직임 줄이기' 설정을 켠 사람에게는
   대문 영상을 받지 않고 배경 사진을 그대로 보여준다.
   =========================================================== */
(function () {
  "use strict";

  var small = window.matchMedia("(max-width: 820px)").matches;
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var conn = navigator.connection || navigator.webkitConnection;
  var thrifty = !!(conn && (conn.saveData || /^(slow-)?2g$/.test(conn.effectiveType || "")));

  function src(name) {
    return "video/" + name + (small ? "-720.mp4" : "-1080.mp4");
  }

  function tryPlay(v) {
    var p = v.play();
    if (p && p.catch) p.catch(function () { /* 막히면 그대로 둔다 */ });
  }

  /* 소리 단추 하나를 영상 하나에 묶는다 */
  function wireSound(btn, v) {
    if (!btn || !v) return;
    btn.hidden = false;
    btn.addEventListener("click", function () {
      v.muted = !v.muted;
      btn.setAttribute("aria-pressed", String(!v.muted));
      btn.classList.toggle("is-on", !v.muted);
      btn.setAttribute("aria-label", v.muted ? "소리 켜기" : "소리 끄기");
      if (!v.muted) tryPlay(v);
    });
  }

  /* ---- 대문 : 상시 재생 ---- */
  var heroGone = false;
  var hero = document.getElementById("heroVideo");
  var heroBtn = document.getElementById("heroSound");
  if (hero) {
    if (calm || thrifty) {
      hero.parentNode.removeChild(hero);
      if (heroBtn) heroBtn.parentNode.removeChild(heroBtn);
    } else {
      hero.addEventListener("loadeddata", function () { hero.classList.add("is-on"); });
      hero.addEventListener("error", function () {
        hero.classList.remove("is-on");
        if (heroBtn) heroBtn.hidden = true;
      });
      hero.src = src("promo");
      tryPlay(hero);
      wireSound(heroBtn, hero);
      /* 다른 탭에 갔다 오면 멈춰 있는 경우가 있다 */
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden && !heroGone && hero.paused) tryPlay(hero);
      });

      /* 대문을 지나쳐 내려가면 멈춘다. 안 보이는 영상을 계속 돌리면
         노트북과 휴대폰 배터리만 닳는다. 올라오면 다시 튼다. */
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (items) {
          items.forEach(function (it) {
            heroGone = !it.isIntersecting;
            if (it.isIntersecting) tryPlay(hero);
            else hero.pause();
          });
        }, { threshold: 0.05 }).observe(hero);
      }
    }
  }

  /* ---- 프레스브리핑 : 화면에 들어오면 틀고, 벗어나면 멈춘다 ---- */
  var film = document.getElementById("filmVideo");
  if (film) {
    film.src = src("press");
    wireSound(document.getElementById("filmSound"), film);

    if (!calm && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (items) {
        items.forEach(function (it) {
          if (it.isIntersecting) tryPlay(film);
          else film.pause();
        });
      }, { threshold: 0.4 });
      io.observe(film);
    } else {
      film.controls = true;
    }
  }

  /* ---- 섹션마다 한 칸씩 부드럽게 서기 ----

     휠을 한 번 굴리면 다음 섹션 머리에 가서 선다. 섹션이 한 화면보다
     길면 그 안에서도 한 화면씩 끊어 서기 때문에, 긴 섹션의 내용이
     통째로 건너뛰어지지 않는다.

     브라우저 기본 멈춤(scroll-snap)은 쓰지 않는다. 조금만 굴렸을 때
     '가장 가까운 자리'인 제자리로 도로 끌어당겨 아래로 내려갈 수가 없다.
     손가락으로 미는 스크롤은 휠 신호를 내지 않으므로 평소대로 움직인다. */
  var root = document.documentElement;
  var blocks = document.querySelectorAll(".hero, .film, .section, .footer");
  var glideTo = null;              // '맨 위로' 도 같은 움직임을 쓰게 내어 둔다

  if (blocks.length && !calm) {
    var busy = false;

    /* 설 자리 목록. 창 크기와 펼침 상태에 따라 달라지므로 그때그때 잰다. */
    function stops() {
      var y = window.pageYOffset || root.scrollTop || 0;
      var vh = window.innerHeight;
      var end = Math.max(0, root.scrollHeight - vh);
      var list = [];
      for (var i = 0; i < blocks.length; i++) {
        var el = blocks[i];
        var top = el.getBoundingClientRect().top + y;
        var h = el.offsetHeight;
        list.push(top);
        /* 한 화면보다 긴 섹션은 안에서도 한 화면씩 끊어 선다 */
        var screens = Math.ceil(h / vh);
        for (var k = 1; k < screens; k++) {
          list.push(Math.min(top + k * vh, top + h - vh));
        }
      }
      list.push(end);
      list = list.map(function (v) { return Math.max(0, Math.min(Math.round(v), end)); });
      list.sort(function (a, b) { return a - b; });
      /* 너무 붙어 있는 자리는 하나로 친다 */
      return list.filter(function (v, i, a) { return i === 0 || v - a[i - 1] > 40; });
    }

    /* 끝에서 천천히 서도록 민다 */
    function glide(to) {
      var from = window.pageYOffset || root.scrollTop || 0;
      var gap = to - from;
      if (!gap) return;
      busy = true;
      root.classList.add("gliding");
      var span = Math.min(950, Math.max(430, Math.abs(gap) * 0.78));
      var t0 = 0;
      /* rAF 가 멈추는 상황(다른 탭 등)에 대비한 안전장치.
         이것이 없으면 busy 가 켜진 채로 남아 휠이 먹지 않는다. */
      var guard = setTimeout(function () {
        root.classList.remove("gliding");
        busy = false;
      }, span + 700);
      var step = function (now) {
        if (!t0) t0 = now;
        var p = Math.min(1, (now - t0) / span);
        var ease = 1 - Math.pow(1 - p, 3);   // 끝으로 갈수록 느려진다
        window.scrollTo(0, from + gap * ease);
        if (p < 1) { window.requestAnimationFrame(step); return; }
        clearTimeout(guard);
        root.classList.remove("gliding");
        /* 손을 떼도 휠 신호가 조금 더 들어온다.
           잠깐 쉬어야 두 칸이 한꺼번에 넘어가지 않는다. */
        setTimeout(function () { busy = false; }, 200);
      };
      window.requestAnimationFrame(step);
    }

    /* 안쪽에 따로 구르는 상자가 있으면 그쪽에 양보한다 */
    function insideScroller(node) {
      for (var n = node; n && n !== document.body && n !== root; n = n.parentNode) {
        if (n.nodeType !== 1) continue;
        var s = window.getComputedStyle(n);
        if ((s.overflowY === "auto" || s.overflowY === "scroll") &&
            n.scrollHeight > n.clientHeight + 2) return true;
      }
      return false;
    }

    window.addEventListener("wheel", function (e) {
      if (e.ctrlKey || !e.deltaY) return;    // 확대·축소는 건드리지 않는다
      if (insideScroller(e.target)) return;

      e.preventDefault();
      if (busy) return;

      var y = window.pageYOffset || root.scrollTop || 0;
      var list = stops();
      var to = null;
      if (e.deltaY > 0) {
        for (var i = 0; i < list.length; i++) {
          if (list[i] > y + 4) { to = list[i]; break; }
        }
      } else {
        for (var k = list.length - 1; k >= 0; k--) {
          if (list[k] < y - 4) { to = list[k]; break; }
        }
      }
      if (to !== null) glide(to);
    }, { passive: false });

    glideTo = glide;
  }

  /* ---- 아래쪽 고정 띠 높이 ----
     영상 밑자락 글자가 띠에 가리지 않게, 띠가 덮는 높이를 재어
     CSS 에 넘긴다. 띠 안의 글과 단추가 바뀌면 높이도 달라지므로
     크기가 변할 때마다 다시 잰다. */
  var bar = document.getElementById("ctaBar");
  if (bar) {
    var measure = function () {
      var r = bar.getBoundingClientRect();
      root.style.setProperty("--cta-h", Math.round(r.height) + "px");
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("load", measure);
    if (window.ResizeObserver) new ResizeObserver(measure).observe(bar);
    else setTimeout(measure, 600);
  }

  /* ---- 맨 위로 ----
     대문을 지나면 떠오른다. 눌러서 한 번에 맨 위로 올라간다. */
  var toTop = document.getElementById("toTop");
  if (toTop) {
    var pending = false;
    var mark = function () {
      pending = false;
      var y = window.pageYOffset || root.scrollTop || 0;
      if (y > window.innerHeight * 0.6) toTop.classList.add("is-on");
      else toTop.classList.remove("is-on");
    };
    mark();
    window.addEventListener("scroll", function () {
      if (pending) return;
      pending = true;
      window.requestAnimationFrame(mark);
    }, { passive: true });
    window.addEventListener("resize", mark);
    toTop.addEventListener("click", function () {
      if (glideTo) glideTo(0);
      else window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
})();

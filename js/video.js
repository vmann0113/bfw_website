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
      var t = btn.querySelector(".t");
      if (t) t.textContent = v.muted ? "소리 켜기" : "소리 끄기";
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
})();

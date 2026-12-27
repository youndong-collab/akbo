// 연주하는 동안 화면이 꺼지거나 잠기지 않게 한다.
// 1) 브라우저의 화면 켜 두기 기능(Wake Lock)  2) 그것이 없거나 듣지 않으면 영상 볼 때처럼 무음 영상을 틀어 둔다
'use strict';
const WAKE = (() => {
  let want = false, lock = null, asking = null, film = null, rolling = false, told = null, tm = 0;
  const ua = navigator.userAgent, ios = /iP(hone|ad|od)/.test(ua) || navigator.platform == 'MacIntel' && navigator.maxTouchPoints > 1, alone = navigator.standalone === true;
  // 홈 화면에 추가한 아이폰 앱에서는 iOS 18.4 전까지 1)이 허락만 하고 듣지 않는다. 판을 알 수 없으면 둘 다 쓴다
  const ver = /OS (\d+)_(\d+)/.exec(ua) || /Version\/(\d+)\.(\d+)/.exec(ua), hollow = ios && alone && !(ver && +ver[1] * 100 + +ver[2] >= 1804);
  const has = !!navigator.wakeLock, seen = () => document.visibilityState == 'visible';
  const state = () => lock ? hollow && !rolling ? 'none' : 'lock' : rolling ? 'film' : 'none';
  const tell = () => { const s = want ? state() : 'off'; if (s != told) { told = s; WAKE.onchange?.(s); } };

  function roll() {
    if (rolling || !want || !seen()) return Promise.resolve();
    if (!film) {
      film = document.createElement('video'); film.src = SILENCE; film.playsInline = true; film.setAttribute('playsinline', ''); film.disableRemotePlayback = true; film.tabIndex = -1; film.setAttribute('aria-hidden', 'true'); film.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1'; document.body.append(film);
      // 사파리는 반복(loop) 설정이 된 영상에는 화면을 켜 두지 않으므로 끝나기 전에 손수 되감는다
      film.ontimeupdate = () => { if (film.currentTime > film.duration - 6) film.currentTime = 0; }; film.onended = () => { film.currentTime = 0; if (want) film.play().catch(() => { }); }; film.onpause = () => { rolling = false; if (want && seen() && !film.ended) setTimeout(() => roll().then(tell), 400); else tell(); };
    }
    return film.play().then(() => { rolling = true; if (!want) film.pause(); }, () => { rolling = false; });
  }
  function grab() {
    if (!has || lock || !want || !seen()) return Promise.resolve(); if (asking) return asking;
    return asking = navigator.wakeLock.request('screen').then(l => {
      lock = l; l.addEventListener('release', () => { if (lock == l) lock = null; if (want && seen()) setTimeout(() => keep(), 500); else tell(); }); if (!want) l.release();
    }, () => { }).finally(() => asking = null);
  }
  // 손가락이 닿은 순간에 불러야 영상도 시작할 수 있다
  function keep() { if (!want || !seen()) return; clearTimeout(tm); const g = grab(), f = !has || hollow ? roll() : null; Promise.all([g, f]).then(async () => { if (want && seen() && !lock && !rolling) await roll(); if (lock && !hollow && rolling) film.pause(); tm = setTimeout(tell, 300); }); }
  function on() { want = true; keep(); }
  function off() { want = false; clearTimeout(tm); if (lock) { const l = lock; lock = null; l.release().catch(() => { }); } if (film) film.pause(); rolling = false; tell(); }
  document.addEventListener('visibilitychange', () => { if (want && seen()) keep(); });
  return { on, off, state, onchange: null, get want() { return want; } };
})();

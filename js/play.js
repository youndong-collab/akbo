// 연주 화면 : 시간에 맞춰 줄을 넘기고 지금 마디를 칠한다.
'use strict';
const PLAY = (() => {
  const TOP = 18, GAP = 14; let E = null, R = [], pages = null, pdf = null, tl = [], doc, p, sel, mode = 'flow', cur = -1, rest = 0, warned = false, quiet = 0, hl, groups = [], seen = null, told = false, anim = 0, live = false, gen = 0;
  const stage = $('stage'), root = $('play'), prefs = SETUP.prefs, still = matchMedia('(prefers-reduced-motion:reduce)');

  // shot(쪽) : 저장해 둔 쪽 그림을 주는 함수. pdfDoc이 없으면(저장한 PDF가 안 읽힘) 그 그림만으로 연주한다
  async function open(pdfDoc, shot) {
    pdf = pdfDoc; ({ doc } = SETUP.book); p = SETUP.piece(); sel = new Set(SETUP.conf().sel); tl = SETUP.plan(); mode = prefs.mode; pages = new VIEW.Pages(pdf, doc, shot); told = !pdf; live = true; UI.show('play');
    E = new Engine(tl, p.M, SETUP.mark(), { measure, beat, count, state, done, time: t => { $('prog').style.transform = `scaleX(${E.end ? t / E.end : 0})`; const s = Math.ceil(E.left(t)); if (s != time.s) { time.s = s; $('remain').textContent = UI.clock(s) + ' 남음'; } } }); E.metro = prefs.metro; E.count = prefs.count; E.loop = prefs.loop; time.s = -1;
    layout(0); speed(); controls(); E.audio(); await Promise.race([warm(0), new Promise(r => setTimeout(r, 2500))]); if (live) E.start(0); awake(); if (live && !prefs.tip) { prefs.tip = 1; SETUP.save(); UI.toast('악보를 누르면 멈춥니다. 멈춘 뒤에는 누른 마디로 옮겨 갑니다.', 5000); }
  }
  const time = { s: -1 };

  // 알맞은 크기 : 한 화면에 보이는 마디 수와 음표 크기를 함께 따져 고른다. 적어도 두 줄은 한눈에 보이게 한다
  function scale() {
    const w = stage.clientWidth - 16, h = stage.clientHeight, S = p.sys.map(k => doc.sys[k]), d = OMR.med(S.map(s => s.d)), fit = w / (Math.max(...S.map(s => s.x1 - Math.max(0, s.xa))) + 6); let best = fit, top = -1;
    for (let u = Math.max(5.6, fit * d); u <= Math.max(7, fit * d) + .01; u += .2) {
      const R = VIEW.rows(doc, p, tl, sel, u / d, w).filter(r => !r.empty); if (!R.length) break; const H = OMR.med(R.map(r => r.h * r.z + TOP + GAP)), n = tl.length / R.length, v = n * h / H * u ** 1.6 * (H * 2.05 > h ? .3 : 1); if (v > top) { top = v; best = u / d; }
    }
    for (let i = 0; i < 6 && best > fit * .8; i++) { const R = VIEW.rows(doc, p, tl, sel, best, w).filter(r => !r.empty), H = R.length ? OMR.med(R.map(r => r.h * r.z + TOP + GAP)) : 0; if (H * 2.05 <= h || H < 1) break; best = Math.max(fit * .8, best * Math.max(.85, h / 2.05 / H)); }
    return Math.max(.12, best * prefs.zoom);
  }

  function layout(n) {
    const w = stage.clientWidth - 16, H = stage.clientHeight, g0 = ++gen; if (seen) seen.disconnect(); const z = scale(); R = VIEW.rows(doc, p, tl, sel, z, w); hl = el('div', { className: 'hl' });
    // 두 구역·한 화면 방식에서는 줄 하나가 구역보다 크면 줄여 넣는다
    const room = mode == 'half' ? H / 2 - 4 : mode == 'page' ? H - 6 : 1e9; for (const r of R) if (r.h * r.z + TOP > room) r.z = (room - TOP) / r.h;
    const first = {}; R.forEach((r, i) => {
      const e = r.el = el('div', { className: 'row' }), q = p.M[r.it[0].i]; r.H = r.h * r.z + TOP; e.style.cssText = `width:${r.w * r.z}px;height:${r.H}px;margin-bottom:${GAP}px`; e.dataset.r = i;
      const again = r.it[0].pass > 1 && first[r.it[0].i] != null; r.it.forEach(o => first[o.i] ??= i); e.append(el('span', { className: 'rn' }, `${q.no || '첫'}마디`, again ? el('b', { textContent: '되풀이' }) : null));
      if (r.empty) e.append(el('div', { className: 'none', textContent: '이 줄에는 고른 악기가 쉽니다' })); r.at.forEach((a, k) => { const b = el('div', { className: 'hit' }); b.style.cssText = `left:${a.x * r.z}px;width:${(a.z - a.x) * r.z}px`; b.dataset.n = r.it[k].n; e.append(b); });
    });
    stage.className = mode == 'half' ? 'zones' : mode == 'page' ? 'pages' : ''; groups = [];
    if (mode == 'flow') { const pad = el('div'); pad.style.height = Math.max(40, H - (R.at(-1)?.H || 0) - 30) + 'px'; stage.replaceChildren(el('div', { style: 'height:6px' }), ...R.map(r => r.el), pad); }
    else {
      let g = null, h = 0; R.forEach((r, i) => { if (!g || h + r.H > room) { groups.push(g = { a: i, z: i }); h = 0; } g.z = i; h += r.H + GAP; r.g = groups.length - 1; });
      groups.forEach(g => { g.el = el('div', { className: 'screen' }, ...R.slice(g.a, g.z + 1).map(r => r.el)); g.el.style.height = (mode == 'half' ? H / 2 - 1 : H) + 'px'; });
      if (mode == 'page') stage.replaceChildren(...groups.map(g => g.el)); else stage.replaceChildren(...[0, 1].map(k => { const v = el('div', { className: 'zone' }); v.style.cssText = `top:${k * 50}%;height:50%`; return v; }));
    }
    seen = new IntersectionObserver(L => L.forEach(x => { const r = R[+x.target.dataset.r]; if (!r || g0 != gen) return; r.near = x.isIntersecting; if (r.near) paint(r); else drop(r); }), { root: stage, rootMargin: '120% 0px' }); if (mode != 'half') R.forEach(r => seen.observe(r.el));
    cur = -1; measure(n, true);
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const clear = r => { if (r.cv) { r.cv.width = r.cv.height = 0; r.cv.remove(); r.cv = null; } }, drop = r => { r.job = r.ready = null; clear(r); };
  const put = (r, cv) => { clear(r); r.cv = cv; cv.style.cssText = `width:${r.w * r.z}px;height:${r.h * r.z}px`; r.el.prepend(cv); };
  // 줄 하나를 그린다. 선명한 그림이 조금만 늦어도 저장해 둔 쪽 그림을 먼저 보여 주고, 실패하면 빈 줄로 두지 않고 다시 해 본다
  function paint(r) {
    if (r.job || r.empty) return r.ready || Promise.resolve(); const me = r.job = {}, g = gen, on = () => live && g == gen && r.job == me, dpr = Math.min(3, devicePixelRatio || 1), n = doc.sys[r.s].p; let sharp = false;
    const make = async q => { const cv = el('canvas'); try { await VIEW.draw(cv, r, doc, pages, dpr, q); if (!on()) throw new DOMException('지나감', 'AbortError'); if (!VIEW.inked(cv)) throw Error('빈 그림'); return cv; } catch (e) { cv.width = cv.height = 0; throw e; } };
    (async () => { await wait(250); for (let k = 0; k < 4 && on() && !sharp; k++) try { const cv = await make(0); if (sharp) cv.width = cv.height = 0; else put(r, cv); return; } catch { pages.low.delete(n); await wait(700); } })();
    return r.ready = (async () => {
      for (let k = 0; on() && pdf; k++) try { const cv = await make(k ? .7 : 1); sharp = true; put(r, cv); return; } catch (e) {
        if (!on()) return; console.warn(`${n + 1}쪽 그리기 ${k + 1}번째 실패`, e); pages.forget(n); if (k == 1 && !told) { told = true; UI.toast('선명한 그림이 늦어져 저장해 둔 그림으로 먼저 보여 드립니다.', 4000); } if (k == 4) return; await wait([600, 2500, 8000, 20000][k]);
      }
    })();
  }
  // 앱이 뒤로 갔다 오면 그려 둔 그림이 지워져 있을 수 있다 : 비어 있으면 다시 그린다
  function check(L = R) { if (live) for (const r of L) if (r?.cv && !VIEW.inked(r.cv)) { pages.forget(doc.sys[r.s].p); drop(r); paint(r); } }
  const warm = i => Promise.all(R.slice(i, i + 3).map(paint));
  const rowOf = n => R.findIndex(r => n >= r.n0 && n <= r.n1);

  function slide(to) { cancelAnimationFrame(anim); const from = stage.scrollTop, t0 = performance.now(), D = still.matches ? 0 : 420; to = Math.max(0, Math.min(stage.scrollHeight - stage.clientHeight, to)); if (Math.abs(to - from) < 2) return; const f = t => { const k = D ? Math.min(1, (t - t0) / D) : 1, e = 1 - (1 - k) ** 3; stage.scrollTop = from + (to - from) * e; if (k < 1) anim = requestAnimationFrame(f); }; f(t0); if (!D) stage.scrollTop = to; }

  function measure(n, jump) {
    const i = rowOf(n); if (i < 0) return; const r = R[i], k = r.it.findIndex(o => o.n == n), a = r.at[k], q = p.M[r.it[k].i]; r.el.append(hl); hl.style.left = a.x * r.z + 'px'; hl.style.width = (a.z - a.x) * r.z + 'px'; $('where').textContent = q.no ? q.no + '마디' : '첫 마디'; dots(Engine.grid(q.T).n);
    if (mode == 'flow') { if (i != cur) { const y = r.el.offsetTop - 6; jump ? (cancelAnimationFrame(anim), stage.scrollTop = y) : slide(y); } }
    else if (mode == 'page') { stage.scrollTop = r.g * stage.clientHeight; }
    else { // 지금 묶음은 제자리에 두고, 다른 구역에는 다음 묶음을 미리 띄운다
      const g = r.g, nx = groups[g + 1] || (E?.loop && groups.length > 1 ? groups[0] : null), z = stage.children; if (groups[g].el.parentNode !== z[g % 2]) z[g % 2].replaceChildren(groups[g].el); const o = z[1 - g % 2]; if (nx ? nx.el.parentNode !== o : i != cur && groups[g - 1]?.el.parentNode !== o) { nx ? o.replaceChildren(nx.el) : o.replaceChildren(); } z[g % 2].classList.remove('wait'); o.classList.add('wait');
      for (let j = groups[g].a; j <= (groups[g + 2] || groups.at(-1)).z; j++) paint(R[j]); R.forEach((x, j) => { if (x.cv && (x.g < g - 1 || x.g > g + 2) && x.g) drop(x); });
    }
    if (i != cur) setTimeout(() => check(R.slice(i, i + 2)), 60); cur = i;
  }
  // 한 화면씩 방식은 마지막 줄 끝나기 한 박 전에 미리 넘긴다
  function early() { if (mode != 'page' || !E.playing || E.pre > 0) return; const r = R[cur], o = tl[r.n1], g = groups[r.g]; if (R[g.z] != r || !groups[r.g + 1]) return; const b = Engine.grid(p.M[o.i].T).main; if (E.pos > o.t + o.len - b) stage.scrollTop = (r.g + 1) * stage.clientHeight; }
  function dots(n) { const d = $('dots'); if (d.children.length != n) d.replaceChildren(...Array.from({ length: Math.min(n, 12) }, () => el('i'))); }
  function beat(b) { [...$('dots').children].forEach((d, i) => d.classList.toggle('on', i == b)); early(); }
  function count(c) { const k = $('cnt'); k.hidden = !c; if (c) { k.replaceChildren(el('span', { textContent: c.num })); [...$('dots').children].forEach((d, i) => d.classList.toggle('on', i == c.num - 1)); } }
  function state(on) { root.classList.toggle('on', on); $('toggle').setAttribute('aria-label', on ? '멈춤' : '시작'); hush(); awake(); }
  function done() { hush(); $('prog').style.transform = 'scaleX(1)'; E.go(0); measure(0, true); $('remain').textContent = '끝'; }
  function hush() { clearTimeout(quiet); root.classList.remove('quiet'); if (E?.playing) quiet = setTimeout(() => { if ($('panel').hidden) root.classList.add('quiet'); }, 2600); }
  // 연주 화면에 있는 동안 화면을 켜 둔다. 멈춘 채 10분이 지나면 배터리를 위해 놓아주고, 다시 시작하면 또 켠다
  function awake() { clearTimeout(rest); if (!live) return; WAKE.on(); if (E && !E.playing) rest = setTimeout(() => { if (live && !E.playing) WAKE.off(); }, 600000); }
  WAKE.onchange = s => { const t = $('awake'); t.textContent = { lock: '켜짐', film: '켜짐', none: '안 됨', off: '쉬는 중' }[s]; t.dataset.s = s; $('awakehint').hidden = s != 'none'; if (s == 'none' && live && !warned) { warned = true; UI.toast('이 기기에서는 화면 꺼짐을 막지 못했습니다. 기기 설정에서 화면 자동 꺼짐(자동 잠금)을 길게 늘려 주세요.', 7000); } };

  const toggle = () => { WAKE.on(); E.playing ? E.pause() : E.start(E.index()); };
  function hop(d) { const i = rowOf(E.index()), j = Math.max(0, Math.min(R.length - 1, d < 0 && E.index() > R[i].n0 ? i : i + d)); E.go(R[j].n0); hush(); if (!E.playing) E.on.time(E.pos); }
  function speed(d = 0) { if (d) { E.mark.bpm = Math.max(20, Math.min(300, E.mark.bpm + d)); const c = SETUP.conf(); c.unit = E.mark.unit; c.bpm = E.mark.bpm; c.mode = 'mine'; SETUP.save(); hush(); } $('snow').innerHTML = UI.note(E.mark.unit) + ' ' + E.mark.bpm; time.s = -1; E.on.time(E.pos); }
  function zoom(k) { prefs.zoom = k ? Math.max(.4, Math.min(3, prefs.zoom * k)) : 1; SETUP.save(); layout(E.index()); }
  function controls() { UI.seg($('pmetro'), [[true, '켬'], [false, '끔']], () => prefs.metro, v => { E.metro = prefs.metro = v; SETUP.save(); }); UI.seg($('pmode'), UI.MODES, () => prefs.mode, v => { mode = prefs.mode = v; SETUP.save(); layout(E.index()); }); }
  function close() { if (!live) return; live = false; E.pause(); gen++; seen?.disconnect(); clearTimeout(quiet); cancelAnimationFrame(anim); pages.close(); R.forEach(drop); R = []; stage.replaceChildren(); $('panel').hidden = true; $('cnt').hidden = true; root.classList.remove('on', 'quiet'); Engine.ac?.suspend?.().catch(() => { }); clearTimeout(rest); WAKE.off(); }

  function init() {
    $('toggle').onclick = toggle; $('prev').onclick = () => hop(-1); $('next').onclick = () => hop(1); $('sm').onclick = () => speed(-2); $('sp').onclick = () => speed(2); $('zm').onclick = () => zoom(1 / 1.15); $('zp').onclick = () => zoom(1.15); $('z0').onclick = () => zoom(0); $('more').onclick = () => { $('panel').hidden = !$('panel').hidden; hush(); };
    // 연주 중에는 악보 아무 데나 누르면 멈추고, 멈춰 있을 때는 누른 마디로 옮긴다
    let dn = null; stage.addEventListener('pointerdown', e => dn = { x: e.clientX, y: e.clientY }); stage.addEventListener('click', e => { if (dn && Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 12) return; if (!$('panel').hidden) return $('panel').hidden = true; if (E.playing) return E.pause(); const n = e.target.dataset?.n; if (n != null) { const y = stage.scrollTop; E.go(+n); E.on.time(E.pos); if (mode == 'flow') { cancelAnimationFrame(anim); stage.scrollTop = y; } } });
    addEventListener('keydown', e => { if (document.body.dataset.view != 'play' || $('dlg').open) return; const k = e.key; if (k == ' ') toggle(); else if (['PageDown', 'ArrowDown', 'ArrowRight'].includes(k)) hop(1); else if (['PageUp', 'ArrowUp', 'ArrowLeft'].includes(k)) hop(-1); else if (k == 'Escape') history.back(); else if (k == '+' || k == '=') speed(2); else if (k == '-') speed(-2); else return; e.preventDefault(); });
    document.addEventListener('visibilitychange', () => { if (!live) return; if (document.hidden) E.pause(); else { if (WAKE.want) awake(); for (const t of [50, 1200]) setTimeout(check, t); } });
    let rt; addEventListener('resize', () => { if (!live) return; clearTimeout(rt); rt = setTimeout(() => live && layout(E.index()), 180); });
  }
  return { init, open, close, get engine() { return E; }, get rows() { return R; }, get live() { return live; } };
})();

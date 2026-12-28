// 준비 화면 : 보여 줄 성부, 마디, 빠르기를 고른다.
'use strict';
const SETUP = (() => {
  let B = null, shots = [], P = 0, field = 'from', taps = []; // B : 지금 책 { id, name, doc, set:{곡 번호:설정} }
  const TIMES = ['2/2', '3/2', '4/2', '2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '3/8', '4/8', '5/8', '6/8', '7/8', '9/8', '12/8', '6/16', '12/16'];
  const piece = () => B.doc.pieces[P], conf = () => B.set[P], prefs = STORE.prefs(), save = () => { STORE.setPrefs(prefs); clearTimeout(save.t); save.t = setTimeout(() => STORE.save(B).catch(() => { }), 300); };
  Object.assign(prefs, { count: 1, metro: true, mode: 'flow', zoom: 1, loop: false, rep: true, ...prefs });

  // 곡마다 처음 설정
  function basic(p) {
    const m = p.mark, c = B.set[P] ||= {}; c.sel = (c.sel || []).filter(k => k < p.lanes.length); if (!c.sel.length) c.sel = p.lanes.map((_, i) => i);
    c.from = Math.min(c.from ?? 0, p.M.length - 1); c.to = Math.min(c.to ?? p.M.length - 1, p.M.length - 1); if (c.to < c.from) c.to = p.M.length - 1;
    const T = p.time; c.unit ??= m ? m.unit : T.den == 8 && T.num % 3 == 0 && T.num > 3 ? 3 / 8 : T.den >= 8 ? 1 / 8 : T.den == 2 ? 1 / 2 : 1 / 4; c.bpm ??= m ? m.bpm : 80; c.mode ??= m && m.sure ? 'score' : 'mine'; if (!m) c.mode = 'mine'; return c;
  }
  const mark = () => { const c = conf(), p = piece(); return c.mode == 'score' && p.mark ? { unit: p.mark.unit, bpm: p.mark.bpm } : { unit: c.unit, bpm: c.bpm }; };
  function plan() { const p = piece(), c = conf(); let seq = SCORE.order(p, c.from, c.to, prefs.rep); if (prefs.rep) seq = SCORE.dacapo(B.doc, p, seq, c.from, c.to); return SCORE.timeline(p, seq, mark()); }

  function open(book, urls) { B = book; shots = urls; B.set ||= {}; P = Math.min(B.last || 0, B.doc.pieces.length - 1); field = 'from'; $('title').textContent = B.name; paint(); UI.show('setup'); requestAnimationFrame(seek); }
  function paint() { basic(piece()); movs(); sheets(); lanes(); range(); tempo(); opts(); sum(); }

  function movs() {
    const L = B.doc.pieces; $('movs').hidden = L.length < 2; $('movs').replaceChildren(...L.map((p, i) => { const b = el('button', { className: 'chip', textContent: p.title && L.filter(q => q.title == p.title).length == 1 ? `${i + 1}. ${p.title}` : `${i + 1}번째 곡 · ${p.M.length}마디`, onclick: () => { P = i; B.last = i; field = 'from'; paint(); save(); seek(); } }); b.setAttribute('aria-pressed', i == P); return b; }));
  }

  // 쪽 그림 위에 마디 칸을 겹친다
  const NS = 'http://www.w3.org/2000/svg', mk = (t, a, x) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (x != null) e.textContent = x; return e; };
  const box = (s, m) => { const f = s.st[0], l = s.st.at(-1), y0 = Math.max(OMR.topAt(f, m.a) - 2.2 * s.d, Math.min(...s.cut[0])), y1 = Math.min(OMR.topAt(l, m.a) + 6.2 * l.d, Math.max(...s.cut.at(-1))); return { x: m.a, y: y0, width: m.z - m.a, height: y1 - y0 }; };
  function sheets() {
    const fixing = document.body.classList.contains('fixing'), p = piece(), use = new Set((fixing ? B.doc.sys : p.sys.map(k => B.doc.sys[k])).map(s => s.p)), old = $('sheets').scrollLeft;
    $('sheets').replaceChildren(...[...use].sort((a, b) => a - b).map(n => {
      const pg = B.doc.pages[n], svg = mk('svg', { viewBox: `0 0 ${pg.w} ${pg.h}` }), img = el('img', { src: shots[n], alt: `${n + 1}쪽`, width: pg.w, height: pg.h, loading: 'lazy', onerror: () => { img.onerror = null; APP.again().then(u => img.src = u[n]).catch(() => { }); } });
      if (fixing) FIX.overlay(svg, n, mk, box); else p.M.forEach((q, i) => { const s = B.doc.sys[q.s]; if (s.p != n) return; const r = mk('rect', box(s, q.m)); r.dataset.i = i; r.append(mk('title', {}, q.no + '마디')); svg.append(r); });
      const d = el('div', { className: 'sheet' }, img); d.append(svg); d.dataset.p = n; svg.onclick = e => { if (fixing) FIX.tap(e, svg, n); else if (e.target.dataset.i) hit(+e.target.dataset.i); }; return d;
    })); $('sheets').scrollLeft = old; shade(); pageno();
  }
  function shade() { const c = conf(); $('sheets').querySelectorAll('rect[data-i]').forEach(r => { const i = +r.dataset.i; r.setAttribute('class', i >= c.from && i <= c.to ? 'in' : 'out'); }); }
  function pageno() { const L = [...$('sheets').children]; if (!L.length || document.body.classList.contains('fixing')) return $('pageno').textContent = ''; const m = $('sheets').scrollLeft + $('sheets').clientWidth / 2, k = L.reduce((b, d) => Math.abs(d.offsetLeft + d.offsetWidth / 2 - m) < Math.abs(b.offsetLeft + b.offsetWidth / 2 - m) ? d : b, L[0]); $('pageno').textContent = `${+k.dataset.p + 1} / ${B.doc.pages.length}쪽`; }
  function seek() { const r = $('sheets').querySelector(`rect[data-i="${conf()[field]}"]`); if (r) { const d = r.closest('.sheet'); $('sheets').scrollTo({ left: d.offsetLeft - ($('sheets').clientWidth - d.offsetWidth) / 2, behavior: 'smooth' }); } }
  function hit(i) { const c = conf(); if (field == 'from') { c.from = i; if (c.to < i) c.to = piece().M.length - 1; field = 'to'; } else { if (i < c.from) { c.from = i; } else { c.to = i; field = 'from'; } } range(); shade(); sum(); save(); }
  function nudge(f, d) { const c = conf(), n = piece().M.length - 1; field = f; if (f == 'from') c.from = Math.max(0, Math.min(c.to, c.from + d)); else c.to = Math.max(c.from, Math.min(n, c.to + d)); range(); shade(); sum(); save(); seek(); }
  function range() {
    const p = piece(), c = conf(), t = i => p.M[i].no || '여린내기'; $('ffrom').querySelector('b').textContent = t(c.from); $('fto').querySelector('b').textContent = t(c.to); $('ffrom').classList.toggle('on', field == 'from'); $('fto').classList.toggle('on', field == 'to');
    $('lookmsg').textContent = field == 'from' ? '시작할 마디를 악보에서 누르세요.' : '끝낼 마디를 악보에서 누르세요.';
  }

  // 성부 : 실제 악보 조각을 보여 주고, 누르면 켜고 끈다
  function lanes() {
    const p = piece(), c = conf(), s = B.doc.sys[p.sample], same = (a, b) => a.length == b.length && a.every(k => b.includes(k)), sets = [['전체', p.lanes.map((_, i) => i)]];
    p.groups.forEach((g, i) => { const ks = p.lanes.map((l, k) => l.g == i ? k : -1).filter(k => k >= 0); if (p.groups.length > 1) sets.push([g.name, ks]); if (ks.length == 2) sets.push(['오른손', [ks[0]]], ['왼손', [ks[1]]]); }); if (sets[1] && p.groups.length == 1 && p.lanes.length == 2) sets[0][0] = '양손';
    const press = () => { [...$('presets').children].forEach((b, i) => b.setAttribute('aria-pressed', same(sets[i][1], c.sel))); [...$('lanes').children].forEach((b, i) => b.setAttribute('aria-pressed', c.sel.includes(i))); };
    $('presets').hidden = p.lanes.length < 2; $('presets').replaceChildren(...sets.map(([t, ks]) => el('button', { className: 'chip', textContent: t, onclick: () => { c.sel = [...ks]; press(); sum(); save(); } })));
    const im = new Image(); $('lanes').replaceChildren(...p.lanes.map((l, i) => {
      const cv = el('canvas', { width: 560, height: 120 }), b = el('button', { className: 'lane', type: 'button', onclick: () => { if (c.sel.includes(i)) { if (c.sel.length == 1) return UI.toast('적어도 하나는 켜 두어야 합니다.'); c.sel = c.sel.filter(k => k != i); } else c.sel = [...c.sel, i].sort((a, b) => a - b); press(); sum(); save(); } }), nm = el('span', { className: 'nm', textContent: l.name }); const g = p.groups[l.g]; if (g.n > 1 && p.groups.length > 1) nm.append(el('small', { textContent: g.name })); b.append(nm, cv); return b;
    }));
    im.onload = () => p.lanes.forEach((_, i) => { const st = s.st[i], f = im.width / OMR.W, cv = $('lanes').children[i]?.children[1]; if (!cv) return; const w = Math.min(s.x1 - s.x0, 30 * s.d), top = Math.min(...st.ys) - 2.4 * st.d, h = 8.8 * st.d; cv.width = Math.round(w * f); cv.height = Math.round(h * f); cv.getContext('2d').drawImage(im, (s.x0 - 4) * f, top * f, w * f, h * f, 0, 0, cv.width, cv.height); }); im.src = shots[s.p]; press();
  }

  function tempo() {
    const p = piece(), c = conf(), m = p.mark, S = $('tscore'), N = $('tmine'), big = q => UI.note(q.unit) + '<span>= ' + q.bpm + '</span>';
    S.disabled = !m; S.querySelector('b').innerHTML = m ? big(m) : '없음'; S.querySelector('em').textContent = m ? m.sure ? m.word : `${m.word} — 숫자가 없어 어림한 값` : '악보에서 찾지 못했습니다'; N.querySelector('b').innerHTML = big(c);
    const base = m && m.unit * m.bpm, per = base ? Math.round(c.unit * c.bpm / base * 100) : 0; N.querySelector('em').textContent = m ? per == 100 ? '악보와 같은 빠르기' : `악보의 ${per}%` : '';
    S.setAttribute('aria-checked', c.mode == 'score'); N.setAttribute('aria-checked', c.mode == 'mine'); $('mine').hidden = c.mode != 'mine'; $('bpm').value = c.bpm;
    const now = mark().unit; $('units').replaceChildren(...UI.UNITS.map(([u, t]) => { const b = el('button', { type: 'button', innerHTML: UI.note(u), title: t, onclick: () => { if (c.mode == 'score') { p.user.unit = u; p.mark = { ...p.mark, unit: u }; } else c.unit = u; tempo(); sum(); save(); } }); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', t); b.setAttribute('aria-checked', Math.abs(u - now) < 1e-6); return b; }));
    const T = p.time.num + '/' + p.time.den; $('time').replaceChildren(...[...new Set([...TIMES, T])].map(t => el('option', { value: t, textContent: t, selected: t == T }))); $('timewarn').hidden = !!p.time.sure; $('timewarn').textContent = `박자표를 읽지 못해 ${T}로 두었습니다. 악보와 다르면 바꿔 주세요.`;
    $('pickrow').hidden = !p.pickup; $('pickup').querySelector('b').textContent = p.pickup; crop();
  }
  // 악보의 빠르기 표시를 그대로 오려 보여 준다
  function crop() { const p = piece(), m = p.mark, b = m?.box; $('crop').hidden = !b; if (!b) return; const im = new Image(), cv = $('crop').firstElementChild; im.onload = () => { const f = im.width / OMR.W, w = Math.max(b[2] - b[0], 200) + 30, h = b[3] - b[1] + 14; cv.width = w * f * 2; cv.height = h * f * 2; const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(im, (b[0] - 15) * f, (b[1] - 7) * f, w * f, h * f, 0, 0, cv.width, cv.height); cv.style.width = Math.round(w * .62) + 'px'; }; im.src = shots[m.p]; }
  const setBpm = v => { conf().bpm = Math.max(20, Math.min(240, Math.round(v))); conf().mode = 'mine'; tempo(); sum(); save(); };
  // 고친 값을 곡에 새기고 다시 계산한다
  function redo() { SCORE.regroup(B.doc); P = Math.min(P, B.doc.pieces.length - 1); paint(); save(); }

  function opts() {
    const on = [[true, '켬'], [false, '끔']], set = k => v => { prefs[k] = v; save(); sum(); }, p = piece();
    UI.seg($('ocount'), [[0, '없음'], [1, '한 마디'], [2, '두 마디']], () => prefs.count, set('count')); UI.seg($('ometro'), on, () => prefs.metro, set('metro')); UI.seg($('orep'), on, () => prefs.rep, set('rep')); UI.seg($('oloop'), on, () => prefs.loop, set('loop')); UI.seg($('omode'), UI.MODES, () => prefs.mode, set('mode')); $('reprow').hidden = !p.M.some(q => q.m.end || q.v) && !p.sys.some(k => (B.doc.sys[k].text || []).some(t => t.k == 'DC'));
  }
  function sum() { const p = piece(), c = conf(), m = mark(), tl = plan(), names = c.sel.length == p.lanes.length ? p.lanes.length == 2 && p.groups.length == 1 ? '양손' : '전체' : c.sel.map(k => { const l = p.lanes[k]; return l.name; }).join('·'); $('sum').innerHTML = ''; $('sum').append(`${names} · ${p.M[c.from].no || '첫'}–${p.M[c.to].no}마디 · `); $('sum').insertAdjacentHTML('beforeend', UI.note(m.unit)); $('sum').append(` ${m.bpm} · 약 ${UI.time(SCORE.seconds(tl, m))}`); }

  function init() {
    $('sheets').addEventListener('scroll', pageno, { passive: true }); $('ffrom').onclick = () => { field = 'from'; range(); seek(); }; $('fto').onclick = () => { field = 'to'; range(); seek(); };
    const [a, b] = $('stfrom').children, [c, d] = $('stto').children; a.onclick = () => nudge('from', -1); b.onclick = () => nudge('from', 1); c.onclick = () => nudge('to', -1); d.onclick = () => nudge('to', 1);
    $('whole').onclick = () => { const q = conf(); q.from = 0; q.to = piece().M.length - 1; field = 'from'; range(); shade(); sum(); save(); };
    $('tscore').onclick = () => { conf().mode = 'score'; tempo(); sum(); save(); }; $('tmine').onclick = () => { conf().mode = 'mine'; tempo(); sum(); save(); };
    $('bpm').oninput = e => setBpm(+e.target.value); $('bm').onclick = () => setBpm(conf().bpm - 1); $('bp').onclick = () => setBpm(conf().bpm + 1);
    $('tap').onclick = () => { const t = performance.now(); if (taps.length && t - taps.at(-1) > 2500) taps = []; taps.push(t); if (taps.length > 8) taps.shift(); if (taps.length > 2) setBpm(60000 * (taps.length - 1) / (taps.at(-1) - taps[0])); else UI.toast('원하는 빠르기로 서너 번 더 두드리세요.', 1500); };
    $('time').onchange = e => { const [n, d] = e.target.value.split('/').map(Number); const p = piece(), auto = !p.mark?.sure; p.user.time = { num: n, den: d, sure: 1 }; if (auto) { delete conf().unit; } redo(); };
    const [pm, , pp] = $('pickup').children, pick = v => { const p = piece(); p.user.pickup = Math.max(.5, Math.min(p.time.num, p.pickup + v)); redo(); }; pm.onclick = () => pick(-.5); pp.onclick = () => pick(.5);
    $('fix').onclick = () => { const on = document.body.classList.toggle('fixing'); $('fix').textContent = on ? '고치기 마침' : '마디 고치기'; if (on) $('lookmsg').textContent = '고칠 마디를 누르세요. 파란 선이 찾아낸 마디선입니다.'; else redo(); sheets(); if (!on) { range(); seek(); } window.scrollTo(0, 0); };
  }
  return { init, open, pictures: u => shots = u, redo, sheets, plan, mark, prefs, save, piece, conf, seek, get book() { return B; }, get shots() { return shots; }, get p() { return P; }, set p(v) { P = v; } };
})();

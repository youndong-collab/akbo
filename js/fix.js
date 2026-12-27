// 마디 고치기 : 잘못 나뉜 마디를 나누고 합치고, 도돌이표·박 수·빠르기를 바로잡는다.
'use strict';
const FIX = (() => {
  const flat = () => SETUP.book.doc.pieces.flatMap((p, pi) => p.M.map((q, i) => ({ ...q, i, pi, p })));
  function overlay(svg, n, mk, box) {
    const { doc } = SETUP.book; for (const s of doc.sys) {
      if (s.p != n) continue; if (s.skip) { const b = box(s, { a: s.x0, z: s.x1 }); svg.append(mk('rect', { ...b, class: 'out', 'data-s': s.id, 'data-k': 0 }), mk('text', { x: s.x0 + 10, y: b.y + 30 }, '쓰지 않는 줄')); continue; }
      s.ms.forEach((m, k) => { const b = box(s, m), q = find(s.id, k); svg.append(mk('rect', { ...b, 'data-s': s.id, 'data-k': k }), mk('line', { x1: m.z, x2: m.z, y1: b.y, y2: b.y + b.height, class: 'bl' + (s.guess ? ' guess' : '') })); if (q) svg.append(mk('text', { x: m.a + 6, y: b.y + 20 }, `${q.no || '여린'}${m.start ? ' |:' : ''}${m.end ? ' :|' : ''}${q.v ? ` [${q.v}.]` : ''}${q.b != q.T.num ? ` ${q.b}박` : ''}`)); });
      if (s.doubt) { const b = box(s, { a: s.x0, z: s.x1 }); svg.append(mk('text', { x: s.x1 - 330, y: b.y - 8, class: 'warnt' }, `마디선 ${s.doubt}개가 모자란 듯`)); }
    }
  }
  const find = (s, k) => { for (const p of SETUP.book.doc.pieces) { const i = p.M.findIndex(q => q.s == s && q.k == k); if (i >= 0) return { ...p.M[i], i, p }; } return null; };

  async function tap(e, svg, n) {
    const t = e.target; if (t.dataset.s == null) return; const { doc } = SETUP.book, s = doc.sys[+t.dataset.s], k = +t.dataset.k, r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * doc.pages[n].w;
    if (s.skip) { const y = await UI.ask({ title: '쓰지 않는 줄', text: '이 줄을 다시 악보로 쓸까요?', acts: [[null, '닫기', 'ghost'], [1, '다시 쓰기']] }); if (y) { delete s.skip; done(); } return; }
    sheet(s, k, x);
  }
  const done = () => { SCORE.regroup(SETUP.book.doc); SETUP.save(); SETUP.sheets(); };

  function sheet(s, k, x) {
    const m = s.ms[k], q = find(s.id, k), T = q.T, body = el('div'), row = (t, c) => el('div', { className: 'rowopt' }, el('span', { textContent: t }), c); x = Math.max(m.a + s.d, Math.min(m.z - s.d, x));
    // 나눌 자리를 끌어서 정하는 그림
    const cut = el('div', { className: 'cut' }), cv = el('canvas'), ln = el('i'), a = m.a - 6, w = m.z - m.a + 12, y0 = Math.max(0, OMR.topAt(s.st[0], m.a) - 2.5 * s.d), h = OMR.topAt(s.st.at(-1), m.a) + 6.5 * s.d - y0, im = new Image();
    im.onload = () => { const f = im.width / OMR.W; cv.width = w * f * 1.5; cv.height = h * f * 1.5; cv.getContext('2d').drawImage(im, a * f, y0 * f, w * f, h * f, 0, 0, cv.width, cv.height); }; im.src = SETUP.shots[s.p]; cut.append(cv, ln);
    const place = () => ln.style.left = (x - a) / w * 100 + '%', drag = e => { const r = cut.getBoundingClientRect(); x = Math.max(m.a + 6, Math.min(m.z - 6, a + (e.clientX - r.left) / r.width * w)); place(); }; place(); cut.onpointerdown = e => { cut.setPointerCapture(e.pointerId); drag(e); cut.onpointermove = drag; }; cut.onpointerup = cut.onpointercancel = () => cut.onpointermove = null;
    const close = v => { $('dlg').close(); if (v) UI.toast(v); done(); }, btn = (t, f, c = 'ghost') => el('button', { type: 'button', className: 'btn ' + c, textContent: t, onclick: f });
    const join = (i, t) => { const p = s.ms[i], n = s.ms[i + 1]; s.ms.splice(i, 2, { ...p, z: n.z, end: n.end, open: n.open }); if (p.beats || n.beats) delete s.ms[i].beats; s.guess = 0; s.nobar = 0; close(t); };
    body.append(cut, el('div', { className: 'acts' }, btn('파란 선에서 나누기', () => { const c = Math.round(x); s.ms.splice(k, 1, { ...m, z: c, end: 0, open: 0 }, { a: c, z: m.z, c, start: 0, end: m.end, v: m.v, volta: m.volta, open: m.open }); delete s.ms[k].beats; s.guess = 0; s.nobar = 0; close('마디를 나눴습니다.'); }, '')));
    const j = el('div', { className: 'acts' }); if (k) j.append(btn('앞 마디와 합치기', () => join(k - 1, '앞 마디와 합쳤습니다.'))); if (k < s.ms.length - 1) j.append(btn('뒤 마디와 합치기', () => join(k, '뒤 마디와 합쳤습니다.'))); if (j.children.length) body.append(j);
    const beat = el('b', { textContent: q.b }), st = el('span', { className: 'step num' }, btn('−', () => bump(-.5), ''), beat, btn('+', () => bump(.5), '')); [...st.querySelectorAll('button')].forEach(b => b.className = ''); const bump = v => { const b = Math.max(.5, Math.min(T.num * 3, (m.beats || q.b) + v)); if (b == q.auto) delete m.beats; else m.beats = b; beat.textContent = b; }; body.append(row(`이 마디의 박 수 (${T.num}/${T.den})`, st));
    const tog = (key, box) => UI.seg(box, [[0, '없음'], [1, '있음']], () => m[key] ? 1 : 0, v => m[key] = v), r1 = el('div', { className: 'seg' }), r2 = el('div', { className: 'seg' }), r3 = el('div', { className: 'seg' }); tog('start', r1); tog('end', r2); UI.seg(r3, [[0, '없음'], [1, '1번'], [2, '2번'], [3, '3번']], () => m.volta ?? q.v, v => m.volta = v); body.append(row('왼쪽 도돌이표 |:', r1), row('오른쪽 도돌이표 :|', r2), row('되풀이 괄호', r3));
    if (q.i) {
      const ts = el('select'); ts.append(el('option', { value: '', textContent: '그대로' }), ...['2/2', '2/4', '3/4', '4/4', '5/4', '6/4', '3/8', '4/8', '5/8', '6/8', '7/8', '9/8', '12/8'].map(t => el('option', { value: t, textContent: t, selected: m.time && t == m.time.num + '/' + m.time.den }))); ts.onchange = () => { if (ts.value) { const [a, b] = ts.value.split('/').map(Number); m.time = { num: a, den: b }; } else delete m.time; }; body.append(row('여기부터 박자표', ts));
      const tp = el('input', { type: 'number', min: 20, max: 300, inputMode: 'numeric', placeholder: '그대로', value: m.tempo ? m.tempo.bpm : '' }); tp.style.cssText = 'width:110px;height:44px;border:1px solid var(--line);border-radius:10px;padding:0 10px'; tp.onchange = () => { const v = +tp.value; if (v >= 20 && v <= 300) m.tempo = { unit: m.tempo?.unit || q.p.mark?.unit || (T.den == 8 ? 1 / 8 : 1 / 4), bpm: v }; else { delete m.tempo; tp.value = ''; } }; const lab = el('span', { innerHTML: '여기부터 빠르기 ' + UI.note(m.tempo?.unit || q.p.mark?.unit || (T.den == 8 ? 1 / 8 : 1 / 4)) + ' =' }); body.append(el('div', { className: 'rowopt' }, lab, tp));
    }
    if (k == 0) { const c = el('div', { className: 'seg' }); if (s.id) { UI.seg(c, [[0, '아니요'], [1, '예']], () => s.cutb ? 1 : 0, v => { s.cutb = v; }); body.append(row('여기서 새 곡(악장) 시작', c)); } const z = el('div', { className: 'acts' }, btn('이 줄은 악보로 쓰지 않기', () => { s.skip = 1; if (SETUP.book.doc.sys.every(q => q.skip)) { delete s.skip; return UI.toast('마지막 남은 줄은 뺄 수 없습니다.'); } close('이 줄을 뺐습니다.'); })); body.append(z); }
    UI.ask({ title: q.no ? q.no + '마디' : '첫 마디(여린내기)', body, acts: [[1, '닫기']] }).then(done);
  }
  return { overlay, tap };
})();

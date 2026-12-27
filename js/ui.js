// 화면들이 함께 쓰는 작은 도구
'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const UI = (() => {
  let tt; const toast = (s, ms = 2600) => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), ms); };
  const show = v => { document.body.dataset.view = v; window.scrollTo(0, 0); };
  // 음표 그림 : 1/2, 3/8(점4분), 1/4, 3/16(점8분), 1/8, 1/16
  const UNITS = [[1 / 2, '2분음표'], [3 / 8, '점4분음표'], [1 / 4, '4분음표'], [3 / 16, '점8분음표'], [1 / 8, '8분음표']];
  const note = u => { const half = u >= .5, dot = u == 3 / 8 || u == 3 / 16 || u == 3 / 4, flag = u < .25 ? 1 : 0; return `<svg class="note" viewBox="0 0 15 21" aria-hidden="true"><ellipse cx="4.800" cy="17" rx="4" ry="2.900" transform="rotate(-22 4.800 17)" ${half ? 'fill="none" stroke-width="1.500"' : 'stroke="none"'}/><path d="M8.400 16V1.500${flag ? 'c.4 3.400 4.600 4.200 3.800 9' : ''}" fill="none" stroke-width="1.400"/>${dot ? '<circle cx="12.800" cy="16.600" r="1.300" stroke="none"/>' : ''}</svg>`; };
  const unitName = u => (UNITS.find(q => Math.abs(q[0] - u) < 1e-6) || [0, '음표'])[1];
  const time = s => { s = Math.round(s); return s < 60 ? s + '초' : `${Math.floor(s / 60)}분${s % 60 ? ' ' + s % 60 + '초' : ''}`; };
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  // 둘 이상 가운데 하나를 고르는 단추 묶음
  function seg(box, list, get, set) { box.replaceChildren(...list.map(([v, t, svg]) => { const b = el('button', { type: 'button' }); b.innerHTML = (svg || '') + `<span>${t}</span>`; b.setAttribute('aria-pressed', get() === v); b.onclick = () => { set(v); [...box.children].forEach((c, i) => c.setAttribute('aria-pressed', list[i][0] === get())); }; return b; })); }
  const MODES = [['flow', '위로 흐르기', '<svg viewBox="0 0 46 40"><g fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h28M4 20h28M4 32h28"/><path d="M40 33V8m-4 5l4-5 4 5"/></g></svg>'], ['half', '위아래 번갈아', '<svg viewBox="0 0 46 40"><g fill="none" stroke="currentColor" stroke-width="2"><path d="M3 20h40"/><path d="M6 8h20M6 32h20"/><path d="M33 7c7 4 7 22 0 26m0-26l5 0m-5 0l1 5"/></g></svg>'], ['page', '한 화면씩', '<svg viewBox="0 0 46 40"><g fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="24" height="32"/><path d="M8 12h16M8 20h16M8 28h16M34 20h8m-4-4l4 4-4 4"/></g></svg>']];
  // 물어보기 창. 단추를 누르면 그 값으로, 닫으면 null로 끝난다
  function ask({ title, text, body, acts }) {
    return new Promise(done => {
      const d = $('dlg'); let out = null; const box = el('div', { className: 'acts' }, ...acts.map(([v, t, c]) => el('button', { type: 'button', className: 'btn ' + (c || ''), textContent: t, onclick: () => { out = typeof v == 'function' ? v() : v; d.close(); } })));
      d.replaceChildren(el('h2', { textContent: title }), ...(text ? [el('p', { textContent: text })] : []), ...(body ? [body] : []), box); d.onkeydown = e => { if (e.key == 'Enter' && e.target.type == 'password') { e.preventDefault(); box.lastChild.click(); } }; d.onclick = e => { const r = d.getBoundingClientRect(); if (e.target == d && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) d.close(); }; d.onclose = () => { d.replaceChildren(); done(out); }; d.showModal();
    });
  }
  return { toast, show, note, UNITS, unitName, time, clock, seg, MODES, ask };
})();

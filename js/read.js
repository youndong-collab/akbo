// PDF 한 권을 처음부터 끝까지 읽어 악보 자료(doc)로 만든다. 모든 일은 이 기기 안에서만 한다.
'use strict';
const READ = (() => {
  const pause = () => new Promise(r => setTimeout(r));
  const grab = (cv) => OMR.binarize(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);

  // 조표까지 단 머리로 본다 : 여러 단의 같은 자리에 똑같이 나오는 덩어리는 음표가 아니라 조표다
  function heads(im, sys, th, seen) {
    const n = v => v.length, look = s => [s.st[0], s.st.at(-1)].map(q => SIGN.lumps(im, q, s.x0 + .5 * s.d, s.x0 + 15 * s.d, th).map(l => ({ a: (l.a - s.x0) / s.d, z: (l.z - s.x0) / s.d, lo: l.lo, hi: l.hi })));
    const mine = sys.map(look), all = [...seen, ...mine]; seen.push(...mine); if (seen.length > 14) seen.splice(0, seen.length - 14); if (all.length < 3 || !sys.length) return;
    let h = OMR.med(sys.map(s => (s.head - s.x0) / s.d)), more = 0;
    // 앞쪽에서 알아낸 너비가 이 쪽에서도 덩어리의 끝과 맞으면 그대로 쓴다
    if (seen.h && Math.abs(h - seen.h) > 1 && n(mine.filter(o => o.some(v => v.some(l => Math.abs(l.z + .3 - seen.h) < .5)))) >= mine.length * .5) { h = seen.h; more = 1; }
    for (let step = 0; step < 8; step++) {
      let best = null; for (const k of [0, 1]) {
        const F = all.map(o => o[k].find(l => l.a > h - .4 && l.z > h + .15)).filter(Boolean);
        for (const f of F) { const c = n(F.filter(g => Math.abs(g.a - f.a) < .4 && Math.abs(g.z - f.z) < .4 && Math.abs(g.lo - f.lo) < .4 && Math.abs(g.hi - f.hi) < .4)); if (c >= 3 && c >= all.length * .45 && (!best || c > best.c)) best = { c, f, k }; }
      }
      // 조표는 음자리표에 바짝 붙어 있고, 모든 오선에서 같은 자리에 시작한다(클라리넷처럼 조표가 없는 악기는 그 자리가 비어 있다)
      if (!best || best.f.a - h > (step ? .5 : 1.4) || best.f.z - best.f.a > (step || h > 5 ? 1.8 : 7.6) || n(all.filter(o => { const v = o[1 - best.k]; return v.some(l => Math.abs(l.a - best.f.a) < .5) || !v.some(l => l.a < best.f.z + .3 && l.z > h); })) < all.length * .6) break;
      h = best.f.z + .3; more = 1;
    }
    seen.h = h; for (const s of sys) if (more || s.head - s.x0 < (h - 1) * s.d) s.head = s.x0 + h * s.d;
  }

  async function page(pdf, n, cv, seen = []) {
    const pg = await pdf.getPage(n); await PDF.draw(pg, OMR.W, 0, cv); let im = grab(cv); const angle = OMR.skew(im);
    if (angle) { await PDF.draw(pg, OMR.W, angle, cv); im = grab(cv); }
    await pause(); const r = OMR.analyze(im); let words = []; try { words = await PDF.words(pg, OMR.W, angle); } catch { }
    heads(im, r.sys, r.th, seen);
    const info = MARKS.attach(words, r.sys, im);
    r.sys.forEach((s, i) => {
      const d = s.d, last = s.bars.at(-1); s.fin = last && last.thick && !last.end && !last.start && s.x1 - last.z < 2 * d ? 1 : 0;
      // 박자표 : 단 머리와 마디선 바로 뒤에서 찾는다. 글자로 적혀 있으면 그것을, 아니면 그림으로
      const find = (a, z, min) => { const t = MARKS.timeText(words, s, a, z); if (t) return { ...t, z: a + 4 * d }; const g = SIGN.read(im, s, r.th, a, z); return g && g.s >= min ? g : null; };
      const h = find(s.x0 + 2.2 * d, s.x0 + 17 * d, i ? .8 : .55); s.time = h && h.x == null ? { ...h, z: SIGN.read(im, s, r.th, s.x0 + 2.2 * d, s.x0 + 17 * d)?.z ?? s.head + 3 * d } : h;
      s.ms = SCORE.boxes(s);
      s.ms.forEach((m, k) => { if (!k) { if (s.time) m.time = { num: s.time.num, den: s.time.den }; return; } const t = find(m.a + .1 * d, m.a + 4 * d, .85); if (t) m.time = { num: t.num, den: t.den }; });
      // 곡 중간의 "♩ = 72" 는 그 마디부터 빠르기를 바꾼다
      s.tempo.forEach((t, j) => { const m = s.ms.filter(m => m.a - 2 * d <= t.x).at(-1) || s.ms[0]; m.tempo = { unit: t.unit * (t.dot ? 1.5 : 1), bpm: t.bpm }; });
    });
    pg.cleanup();
    return { w: cv.width, h: cv.height, angle, paper: Math.round(im.paper), title: info.title, d: r.d, sys: OMR.slim(r.sys) };
  }

  // onPage({n, of, canvas, sys}) : 한 쪽이 끝날 때마다 부른다
  async function run(bytes, name, { ask, onPage, stop } = {}) {
    const pdf = await PDF.open(bytes, ask), pages = [], shots = [], seen = []; const cv = document.createElement('canvas');
    for (let n = 1; n <= pdf.numPages; n++) {
      if (stop?.()) throw new DOMException('멈춤', 'AbortError');
      const p = await page(pdf, n, cv, seen); pages.push(p);
      const k = document.createElement('canvas'); k.width = 1000; k.height = Math.round(cv.height * 1000 / cv.width); k.getContext('2d').drawImage(cv, 0, 0, k.width, k.height);
      shots.push(await new Promise(r => k.toBlob(r, 'image/jpeg', .72))); if (onPage) await onPage({ n, of: pdf.numPages, canvas: k, page: p }); k.width = k.height = 0; await pause();
    }
    cv.width = cv.height = 0;
    // 첫 단의 첫 마디에 붙은 박자·빠르기는 곡의 것이므로 마디에서는 뗀다
    const doc = SCORE.assemble(pages, name); for (const p of doc.pieces) { const m = p.M[0]?.m; if (m) { delete m.time; delete m.tempo; } } SCORE.regroup(doc);
    return { doc, shots, pdf };
  }
  return { run, page };
})();

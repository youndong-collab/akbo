// PDF 한 권을 처음부터 끝까지 읽어 악보 자료(doc)로 만든다. 모든 일은 이 기기 안에서만 한다.
'use strict';
const READ = (() => {
  const VER = 4; // 읽는 방법이 눈에 띄게 좋아지면 하나 올린다. 전에 읽어 둔 악보를 열 때 다시 읽을지 묻는다
  const tune = { few: 24, heavy: 4e7, big: 1e6 }; // few쪽이나 heavy바이트를 읽을 때마다 PDF를 새로 열어 메모리를 비운다. big : 한 쪽이 이보다 크면(바이트) 무거운 스캔으로 본다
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

  async function page(pdf, n, cv, seen = [], cv2 = null) {
    const pg = await pdf.getPage(n); await PDF.draw(pg, OMR.W, 0, cv); let im = grab(cv); const angle = OMR.skew(im);
    if (angle && !(cv2 && pdf.size / pdf.numPages > tune.big)) { await PDF.draw(pg, OMR.W, angle, cv); im = grab(cv); } else if (angle) { PDF.turn(cv, cv2, angle); cv.getContext('2d').drawImage(cv2, 0, 0); im = grab(cv); }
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
  async function run(file, name, { ask, onPage, stop } = {}) {
    // 그림판은 셋만 만들어 끝까지 돌려 쓴다. 쪽마다 새로 만들면 아이폰에서 70쪽쯤에 한도를 넘는다
    const pdf = await PDF.open(file, ask), of = pdf.numPages, pages = [], shots = [], seen = [], lost = [], [cv, cv2, k] = [0, 0, 0].map(() => document.createElement('canvas')); let since = 0, why = null;
    try {
      for (let n = 1; n <= of; n++) {
        const halt = () => { if (stop?.()) throw new DOMException('멈춤', 'AbortError'); }; halt(); let p = null;
        if (since >= tune.few || pdf.eaten > tune.heavy) { since = 0; await pdf.fresh(); }
        // 한 쪽이 안 되면 PDF를 새로 열어 한 번 더 해 보고, 그래도 안 되면 그 쪽만 비워 두고 나아간다
        for (let t = 0; t < 2 && !p; t++) { let bell; try { p = await Promise.race([pdf.guard(page(pdf, n, cv, seen, cv2)), new Promise((_, no) => bell = setTimeout(() => no(Error('시간이 너무 오래 걸립니다')), 90000))]); } catch (e) { halt(); why = pdf.fault || e; console.warn(n + '쪽', why); if (pdf.fault) throw why; since = 0; await pdf.fresh(); } finally { clearTimeout(bell); } }
        since++; if (!p) { lost.push(n); cv.width = OMR.W; cv.height = Math.round(OMR.W * 1.414); const c = cv.getContext('2d'); if (!c) throw why; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); p = { w: cv.width, h: cv.height, angle: 0, paper: 255, title: '', d: pages.at(-1)?.d || 16, sys: [] }; }
        pages.push(p); k.width = 1000; k.height = Math.round(cv.height * 1000 / cv.width); k.getContext('2d').drawImage(cv, 0, 0, k.width, k.height);
        shots.push(await new Promise((r, no) => k.toBlob(b => b ? r(b) : no(Error('쪽 그림을 만들지 못했습니다')), 'image/jpeg', .72))); if (onPage) await onPage({ n, of, canvas: k, page: p }); await pause();
      }
      if (lost.length == of) throw why;
    } catch (e) { pdf.destroy(); throw e; } finally { for (const c of [cv, cv2, k]) c.width = c.height = 0; }
    // 첫 단의 첫 마디에 붙은 박자·빠르기는 곡의 것이므로 마디에서는 뗀다
    const doc = SCORE.assemble(pages, name); for (const p of doc.pieces) { const m = p.M[0]?.m; if (m) { delete m.time; delete m.tempo; } } SCORE.regroup(doc);
    return { doc, shots, pdf, lost };
  }
  return { run, page, tune, VER };
})();

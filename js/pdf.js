// PDF 파일을 열고, 원하는 크기와 기울기로 그림을 그려 주고, 글자의 자리를 알려 준다(PDF.js를 감싼 것).
'use strict';
const PDF = (() => {
  let lib = null;
  const base = new URL('lib/pdfjs/', document.baseURI).href;
  async function load() {
    if (!lib) { const m = await import(base + 'pdf.min.js'); m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js'; lib = m; }
    return lib;
  }
  // ask(다시물음) : 잠긴 PDF일 때 비밀번호를 물어보는 함수
  async function open(bytes, ask) {
    const m = await load();
    const task = m.getDocument({ data: bytes.slice(0), cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', isEvalSupported: false });
    if (ask) task.onPassword = async (give, why) => { const p = await ask(why === 2); if (p == null) { task.destroy(); return; } give(p); };
    return task.promise;
  }
  // 가로 width점으로 그린다. angle은 기울어진 스캔을 바로 세우는 각도(도)
  async function draw(page, width, angle = 0, canvas = document.createElement('canvas')) {
    const v1 = page.getViewport({ scale: 1 }), scale = width / v1.width, viewport = page.getViewport({ scale });
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    const c = canvas.getContext('2d', { willReadFrequently: false }), a = -angle * Math.PI / 180, cx = canvas.width / 2, cy = canvas.height / 2;
    c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height);
    const transform = angle ? [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), cx - cx * Math.cos(a) + cy * Math.sin(a), cy - cx * Math.sin(a) - cy * Math.cos(a)] : undefined;
    // 'print'로 그리면 화면이 가려져 있어도 멈추지 않는다
    await page.render({ canvasContext: c, viewport, transform, intent: 'print', background: '#fff' }).promise;
    return canvas;
  }
  // 글자 조각마다 { s, x, y, w, h, font } : x·y는 가로 width점 그림에서 글자 바닥선의 왼쪽 끝
  async function words(page, width, angle = 0) {
    const v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: width / v1.width }), m = await load(), t = await page.getTextContent({ disableNormalization: true });
    const a = -angle * Math.PI / 180, cx = vp.width / 2, cy = vp.height / 2, out = [];
    for (const i of t.items) {
      if (!i.str || !i.str.trim() && !/[^\s]/.test(i.str)) continue;
      const q = m.Util.transform(vp.transform, i.transform); let x = q[4], y = q[5]; const h = Math.hypot(q[2], q[3]);
      if (angle) { const dx = x - cx, dy = y - cy; x = cx + dx * Math.cos(a) - dy * Math.sin(a); y = cy + dx * Math.sin(a) + dy * Math.cos(a); }
      let font = ''; try { font = page.commonObjs.has(i.fontName) ? page.commonObjs.get(i.fontName).name || '' : ''; } catch { }
      out.push({ s: i.str, x, y, w: i.width * vp.scale, h, font: font.replace(/^[A-Z]{6}\+/, '') });
    }
    return out;
  }
  return { open, draw, words, load };
})();

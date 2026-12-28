// PDF 파일을 열고, 원하는 크기와 기울기로 그림을 그려 주고, 글자의 자리를 알려 준다(PDF.js를 감싼 것).
'use strict';
const PDF = (() => {
  let lib = null;
  const base = new URL('lib/pdfjs/', document.baseURI).href;
  async function load() {
    if (!lib) { const m = await import(base + 'pdf.min.js?v=246b088f41'); m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js?v=00b807c4e4'; lib = m; }
    return lib;
  }
  const SMALL = 4e6, PIECE = 1 << 18; // 이보다 큰 파일은 통째로 올리지 않고 필요한 곳만 조각내어 읽는다
  const opt = { canvasMaxAreaInBytes: 64e6, isImageDecoderSupported: true }; // 이보다 큰 스캔 그림은 줄여서 넘겨받는다(휴대폰 메모리 때문에)

  // src : 파일(Blob)이나 바이트. ask(다시물음) : 잠긴 PDF일 때 비밀번호를 물어보는 함수
  // 돌려주는 것의 fresh()는 PDF를 새로 열어 쌓인 메모리를 비우고, guard(일)는 파일이 끊기면 그 일을 바로 실패로 끝내며(PDF.js는 그냥 멈춰 버린다), swap(파일)은 읽을 곳을 바꾼다
  // source : 파일 손잡이가 끊겼을 때(아이폰은 앱이 뒤로 갔다 오면 그럴 수 있다) 저장소에서 새 손잡이를 꺼내 오는 함수
  async function open(src, ask) {
    const m = await load(); let blob = src instanceof Blob ? src : new Blob([src]), task = null, doc = null, pw, fault = null, eaten = 0, cut, dead, source = null;
    const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => t = setTimeout(() => no(new DOMException('파일이 대답하지 않습니다', 'NotReadableError')), ms))]).finally(() => clearTimeout(t)); };
    async function piece(a, z) { for (let k = 0; ; k++) try { return new Uint8Array(await within(blob.slice(a, z).arrayBuffer(), source ? 5000 : 30000)); } catch (e) { if (k == 2) throw e; const b = source && await within(source(), 5000).catch(() => null); if (b && b.size == blob.size) blob = b; else await new Promise(r => setTimeout(r, 200)); } }
    async function begin() {
      const o = { cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', isEvalSupported: false, password: pw, ...opt }; let mine = null, gone = false; eaten = 0; fault = null; dead = new Promise((_, no) => cut = no); dead.catch(() => { }); const mycut = cut;
      if (blob.size <= SMALL) o.data = await piece(0, blob.size);
      else {
        const t = o.range = new m.PDFDataRangeTransport(blob.size, null); Object.assign(o, { rangeChunkSize: PIECE, disableStream: true, disableAutoFetch: true }); t.abort = () => gone = true;
        t.requestDataRange = (a, z) => piece(a, z).then(b => { eaten += b.length; if (!gone) t.onDataRange(a, b); }, e => { if (gone) return; gone = true; fault = e; mycut(e); mine.destroy(); });
      }
      mine = task = m.getDocument(o);
      if (ask) mine.onPassword = async (give, why) => { const p = await ask(why === 2); if (p == null) { mine.destroy(); return; } give(pw = p); };
      try { doc = await Promise.race([mine.promise, dead]); } catch (e) { throw fault || e; }
    }
    await begin();
    return { size: blob.size, get numPages() { return doc.numPages; }, getPage: n => doc.getPage(n), destroy: () => task.destroy(), fresh: async () => { await within(task.destroy(), 3000).catch(() => { }); await begin(); }, guard: p => Promise.race([p, dead]), swap: b => { blob = b; }, set source(f) { source = f; }, get fault() { return fault; }, get eaten() { return eaten; } };
  }

  // 이미 그린 그림을 angle만큼 돌려 다른 그림판에 옮긴다. 큰 스캔을 두 번 풀지 않으려는 것이다
  function turn(from, to, angle) {
    to.width = from.width; to.height = from.height; const c = to.getContext('2d'), a = -angle * Math.PI / 180, x = to.width / 2, y = to.height / 2; c.fillStyle = '#fff'; c.fillRect(0, 0, to.width, to.height); c.imageSmoothingQuality = 'high'; c.translate(x, y); c.rotate(a); c.drawImage(from, -x, -y); c.setTransform(1, 0, 0, 1, 0, 0); return to;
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
  return { open, draw, turn, words, load, opt };
})();

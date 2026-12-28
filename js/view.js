// 고른 성부와 마디만 오려 내어 화면 줄(row)로 짜고 그린다.
'use strict';
const VIEW = (() => {
  const { W, STEP, BLK } = OMR;
  const cutAt = (s, k, x) => { const c = s.cut[k]; return c.length == 1 ? c[0] : c[Math.max(0, Math.min(c.length - 1, Math.round((x - s.xa) / STEP)))]; };

  // 큰 쪽 그림을 필요할 때 그려 두고 최근 것만 남긴다(휴대폰 메모리 때문에)
  const later = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => t = setTimeout(() => no(Error('그림을 그리는 데 너무 오래 걸립니다')), ms))]).finally(() => clearTimeout(t)); };
  // 누런 스캔 종이를 희게
  function whiten(cv, paper) {
    if (paper >= 246) return cv; const c = cv.getContext('2d'), d = c.getImageData(0, 0, cv.width, cv.height), a = d.data, w = Math.max(120, paper * .93), t = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) t[i] = Math.max(0, (i - 25) * 255 / (w - 25)); for (let i = 0; i < a.length; i += 4) { a[i] = t[a[i]]; a[i + 1] = t[a[i + 1]]; a[i + 2] = t[a[i + 2]]; } c.putImageData(d, 0, 0); return cv;
  }
  // shot(쪽) : 읽을 때 저장해 둔 쪽 그림을 돌려주는 함수. PDF가 늦거나 끊겨도 이것으로 먼저 보여 준다
  class Pages {
    constructor(pdf, doc, shot) { this.pdf = pdf; this.doc = doc; this.shot = shot; this.low = new Map(); this.has = new Map(); this.line = Promise.resolve(); this.off = false; }
    get(p, width) {
      const key = p + '@' + width, was = this.has.get(key); if (was) { this.has.delete(key); this.has.set(key, was); return was; }
      const job = this.line.then(async () => {
        if (this.off) throw new DOMException('닫힘', 'AbortError'); if (!this.pdf) throw Error('PDF가 없습니다'); const info = this.doc.pages[p], go = async () => { const pg = await this.pdf.getPage(p + 1), cv = await PDF.draw(pg, width, info.angle); pg.cleanup(); return cv; }; let cv;
        try { cv = await later(this.pdf.guard(go()), 20000); } catch (e) { if (this.off) throw e; console.warn(e); await later(this.pdf.fresh(), 20000); cv = await later(this.pdf.guard(go()), 40000); } // 한 번은 PDF를 새로 열어 다시 해 본다
        return whiten(cv, info.paper);
      });
      this.line = job.catch(() => { }); this.has.set(key, job); job.catch(() => this.has.delete(key));
      while (this.has.size > 3) { const [k, j] = this.has.entries().next().value; this.has.delete(k); j.then(c => setTimeout(() => { if (![...this.has.values()].includes(j)) c.width = c.height = 0; }, 4000), () => { }); }
      return job;
    }
    // 저장해 둔 쪽 그림(가로 1000점)
    sketch(p) {
      let j = this.low.get(p); if (j) return j; j = (async () => { const im = await this.shot(p), cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0); return whiten(cv, this.doc.pages[p].paper); })();
      this.low.set(p, j); j.catch(() => this.low.delete(p)); while (this.low.size > 3) { const [k, o] = this.low.entries().next().value; this.low.delete(k); o.then(c => setTimeout(() => c.width = c.height = 0, 4000), () => { }); } return j;
    }
    // 잘못 그려졌거나 지워진 쪽을 버리고 다음에 새로 그리게 한다
    forget(p) { for (const [k, j] of [...this.has]) if (k.startsWith(p + '@')) { this.has.delete(k); j.then(c => setTimeout(() => c.width = c.height = 0, 4000), () => { }); } this.low.delete(p); }
    close() { this.off = true; for (const j of this.low.values()) j.then(c => c.width = c.height = 0, () => { }); this.low.clear(); for (const j of this.has.values()) j.then(c => c.width = c.height = 0, () => { }); this.has.clear(); }
  }

  // 단 s에서 고른 성부가 차지하는 띠들. 이웃한 오선은 한 띠로 묶어 원래 간격을 지킨다
  function bands(s, map, sel, segs) {
    const out = [], ks = s.st.map((_, k) => k).filter(k => sel.has(map[k]));
    for (const k of ks) { const b = out.at(-1); if (b && b.k1 == k - 1) b.k1 = k; else out.push({ k0: k, k1: k }); }
    for (const b of out) {
      let t = 1e9, z = -1e9; for (const g of segs) for (let j = Math.max(0, Math.floor((g.a - s.xa) / BLK)); j <= Math.min(s.lo[0].length - 1, Math.floor((g.z - s.xa - 1) / BLK)); j++) { t = Math.min(t, s.lo[b.k0][j]); z = Math.max(z, s.hi[b.k1][j]); }
      b.t = t - s.d * .5; b.z = z + s.d * .5; b.h = b.z - b.t;
    }
    return out;
  }

  // 마디 묶음 하나의 모양 : 가로 조각(segs)과 세로 띠(bands), 마디마다의 자리
  function shape(doc, p, items, sel) {
    const s = doc.sys[p.M[items[0].i].s], segs = [], at = []; let x = 0, lead = 0;
    items.forEach((o, n) => {
      const q = p.M[o.i], m = q.m; let a = m.a;
      if (!n) { if (q.k == 0) a = Math.max(0, s.xa); else { const h = { a: Math.max(0, s.x0 - 3), z: s.head, x: 0, head: 1 }; segs.push(h); x = lead = h.z - h.a; } }
      else if (p.M[items[n - 1].i].k + 1 != q.k) a = m.a; // 1번 괄호를 건너뛴 자리
      const last = segs.at(-1); if (n && last && !last.head && Math.abs(last.z - a) < 2) last.z = m.z; else segs.push({ a: n || q.k == 0 ? a : a - 2, z: m.z, x });
      const g = segs.at(-1); at.push({ x: g.x + Math.max(m.a, g.a) - g.a, c: g.x + m.c - g.a, z: g.x + m.z - g.a }); x = g.x + g.z - g.a;
    });
    const bs = bands(s, p.map[s.id], sel, segs); let y = 0; for (const b of bs) { b.y = y; y += b.h + s.d * .6; }
    return { s: s.id, segs, bands: bs, at, w: x + 3, h: bs.length ? y - s.d * .6 : s.d * 5, empty: !bs.length };
  }

  // 연주 순서(tl)를 화면 너비에 맞는 줄로 나눈다. z : 분석 그림 1점이 화면에서 차지할 크기
  function rows(doc, p, tl, sel, z, width) {
    const runs = []; tl.forEach((o, n) => { const r = runs.at(-1), q = p.M[o.i]; if (r && q.s == r.s && o.i > r.last) { r.it.push({ ...o, n }); r.last = o.i; } else runs.push({ s: q.s, last: o.i, it: [{ ...o, n }] }); });
    const out = [], max = width / z;
    for (const r of runs) {
      const s = doc.sys[r.s], L = r.it.length, w = r.it.map(o => { const m = p.M[o.i].m; return m.z - m.a; }), head = s.head - s.x0, pre = [0]; w.forEach(v => pre.push(pre.at(-1) + v));
      const wide = (a, b) => pre[b] - pre[a] + (p.M[r.it[a].i].k ? head : p.M[r.it[a].i].m.a - s.xa);
      let k = 1; for (let a = 0, b = 0; b < L; b++) if (b > a && wide(a, b + 1) > max) { k++; a = b; }
      // k줄로 나누되 가장 긴 줄이 되도록 짧게
      const best = Array.from({ length: k + 1 }, () => Array(L + 1).fill(1e9)), from = best.map(b => b.slice()); best[0][0] = 0;
      for (let j = 1; j <= k; j++) for (let b = 1; b <= L; b++) for (let a = 0; a < b; a++) { const v = Math.max(best[j - 1][a], wide(a, b)); if (v < best[j][b]) { best[j][b] = v; from[j][b] = a; } }
      const cuts = [L]; for (let j = k, b = L; j > 0; j--) { b = from[j][b]; cuts.unshift(b); }
      for (let j = 0; j < k; j++) { const it = r.it.slice(cuts[j], cuts[j + 1]); if (!it.length) continue; const g = shape(doc, p, it, sel); g.it = it; g.n0 = it[0].n; g.n1 = it.at(-1).n; g.z = Math.min(z, width / g.w); out.push(g); }
    }
    return out;
  }

  // 그림에 정말 악보가 있는가. 오선은 어느 세로 띠에나 지나가므로 띠 하나만 본다. 아이폰은 메모리가 모자라면 그림판을 말없이 비우거나 빈 쪽을 그려 준다
  let probe = null;
  function inked(cv) {
    if (!cv.width || !cv.height) return false; probe ||= document.createElement('canvas'); const w = Math.min(40, cv.width), h = cv.height; probe.width = w; probe.height = h; const c = probe.getContext('2d', { willReadFrequently: true }); if (!c) return true;
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(cv, Math.floor((cv.width - w) * .45), 0, w, h, 0, 0, w, h); const d = c.getImageData(0, 0, w, h).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200 && ++n > 20) return true; return false;
  }

  // q : 1 선명하게, 1보다 작으면 그만큼 작게(메모리가 모자랄 때), 0 저장해 둔 쪽 그림으로
  async function draw(cv, row, doc, pages, dpr, q = 1) {
    if (row.empty) return; const s = doc.sys[row.s], k = row.z * dpr, width = Math.min(3600, Math.max(900, Math.ceil(W * k / 200) * 200)), info = doc.pages[s.p], cap = Math.floor(Math.sqrt(16e6 * info.w / info.h)), src = q ? await pages.get(s.p, Math.round(Math.min(width, cap) * q)) : await pages.sketch(s.p), f = src.width / W;
    cv.width = Math.round(row.w * k); cv.height = Math.round(row.h * k); const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.imageSmoothingQuality = 'high';
    for (const b of row.bands) for (const g of row.segs) {
      const roof = g.head && b == row.bands[0] ? x => Math.max(b.t, OMR.topAt(s.st[b.k0], x) - 1.7 * s.d) : () => b.t; // 줄머리만 옮겨 올 때 마디 번호 조각은 뺀다
      const X = x => (x - g.a + g.x) * k, Y = y => (y - b.t + b.y) * k; c.save(); c.beginPath();
      for (let x = g.a; ; x = Math.min(g.z, x + STEP)) { c.lineTo(X(x), Y(Math.max(roof(x), cutAt(s, b.k0, x)))); if (x >= g.z) break; }
      for (let x = g.z; ; x = Math.max(g.a, x - STEP)) { c.lineTo(X(x), Y(Math.min(b.z, cutAt(s, b.k1 + 1, x)))); if (x <= g.a) break; }
      c.closePath(); c.clip(); const w = g.z - g.a, y0 = Math.max(0, b.t), y1 = Math.min(info.h, b.z);
      c.drawImage(src, g.a * f, y0 * f, w * f, (y1 - y0) * f, X(g.a), Y(y0), w * k, (y1 - y0) * k); { c.fillStyle = '#fff'; for (const q of g.head ? s.nobox ? [s.nobox] : [] : g.a < s.x0 - 4 ? s.wipe || [] : []) c.fillRect(X(q[0]), Y(q[1]), (q[2] - q[0]) * k, (q[3] - q[1]) * k); } c.restore(); // 악기 이름 꼬리, 옮겨 온 줄머리의 마디 번호 지우기
    }
  }
  return { Pages, rows, draw, inked, shape, bands };
})();

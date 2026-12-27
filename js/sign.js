// 박자표를 그림으로 읽는다. 스캔한 악보처럼 글자 정보가 없는 PDF에서도 쓸 수 있다.
'use strict';
const SIGN = (() => {
  const GW = 10, GH = 14; let D = null; // 숫자 본(가로 10 × 세로 14칸의 진하기)
  // 오선 줄을 지운 점
  function dot({ w, h, b }, st, t, th, x, y) {
    if (y < 0 || y >= h || !b[y * w + x]) return 0;
    const k = Math.round((y - t) / st.d); if (k < 0 || k > 4 || Math.abs(y - t - k * st.d) > th * .5 + 1.2) return 1;
    let a = y, z = y; while (b[(a - 1) * w + x]) a--; while (b[(z + 1) * w + x]) z++; return z - a + 1 > th + 2 ? 1 : 0;
  }
  // 세로로 잇닿은 덩어리 : 시작·끝 x와 위아래 끝(오선 간격 단위)
  function lumps(im, st, xa, xz, th) {
    const d = st.d, out = []; let cur = null, gap = 0;
    for (let x = Math.round(xa); x <= xz; x++) {
      const t = st.at(x); let lo = 1e9, hi = -1e9, c = 0;
      for (let y = Math.round(t - .75 * d); y <= t + 4.75 * d; y++) if (dot(im, st, t, th, x, y)) { c++; const u = (y - t) / d; if (u < lo) lo = u; if (u > hi) hi = u; }
      if (c > 1) { if (!cur) out.push(cur = { a: x, z: x, lo, hi }); cur.z = x; cur.lo = Math.min(cur.lo, lo); cur.hi = Math.max(cur.hi, hi); gap = 0; } else if (cur && ++gap > 1) cur = null;
    }
    // C 모양은 위아래 이음매가 오선 줄에 가려 둘로 갈라져 보인다 : 다시 합친다
    for (let i = 0; i < out.length - 1; i++) { const p = out[i], q = out[i + 1]; if (p.lo > .3 && q.lo > .3 && p.hi < 3.8 && q.hi < 3.8 && q.a - p.z < .85 * d && q.z - p.a < 2.3 * d && p.hi - p.lo > 1.4) { out.splice(i, 2, { a: p.a, z: q.z, lo: Math.min(p.lo, q.lo), hi: Math.max(p.hi, q.hi) }); } }
    return out;
  }
  function grid(im, st, x0, x1, u0, u1, th) {
    // 먼저 실제 잉크가 있는 네모로 좁힌다
    const d = st.d; let a = 1e9, z = -1, lo = 1e9, hi = -1; const on = (x, y) => dot(im, st, st.at(x), th, x, y);
    const y0 = Math.round(st.at(x0) + u0 * d), y1 = Math.round(st.at(x0) + u1 * d);
    const cx = new Uint16Array(x1 - x0 + 1), cy = new Uint16Array(y1 - y0 + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (on(x, y)) { cx[x - x0]++; cy[y - y0]++; }
    cx.forEach((c, i) => { if (c > 1) { if (a > x0 + i) a = x0 + i; z = x0 + i; } }); cy.forEach((c, i) => { if (c > 1) { if (lo > y0 + i) lo = y0 + i; hi = y0 + i; } });
    if (z < 0 || hi < 0) return null; const g = new Float32Array(GW * GH), w = z - a + 1, h = hi - lo + 1;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { let c = 0, n = 0; for (let y = Math.floor(lo + j * h / GH); y < Math.max(Math.floor(lo + j * h / GH) + 1, lo + (j + 1) * h / GH); y++) for (let x = Math.floor(a + i * w / GW); x < Math.max(Math.floor(a + i * w / GW) + 1, a + (i + 1) * w / GW); x++) { n++; c += im.b[y * im.w + x]; } g[j * GW + i] = c / n; }
    return { g, r: w / h, w: w / d, h: h / d, a, z };
  }
  const LINE = new Set([0, 6, 7, 13]); // 오선 줄이 지나가는 칸은 견주지 않는다
  const near = (p, q) => { let s = 0, a = 0, b = 0, m = 0, k = 0; let n = 0; for (let i = 0; i < p.length; i++) if (!LINE.has((i / GW) | 0)) { n++; m += p[i]; k += q[i]; } m /= n; k /= n; for (let i = 0; i < p.length; i++) if (!LINE.has((i / GW) | 0)) { s += (p[i] - m) * (q[i] - k); a += (p[i] - m) ** 2; b += (q[i] - k) ** 2; } return s / Math.sqrt(a * b || 1); };
  function digit(G) {
    if (!G || G.h < 1.2) return null; const sc = {};
    for (const [n, r, t] of D) { const s = near(G.g, t) - Math.min(.5, Math.abs(Math.log(G.r / r)) * .35); if (!(sc[n] > s)) sc[n] = s; }
    const o = Object.entries(sc).sort((p, q) => q[1] - p[1]); return { n: o[0][0], s: o[0][1], gap: o[0][1] - o[1][1] };
  }
  // 위 칸 또는 아래 칸의 숫자 : 한 자리로도, 가운데쯤에서 갈라 두 자리로도 읽어 보고 더 닮은 쪽을 고른다
  function number(im, st, a, z, u0, u1, th) {
    const one = digit(grid(im, st, a, z, u0, u1, th)); let best = one && one.n > 0 ? { n: +one.n, s: one.s } : null; const w = z - a;
    if (w > 1.7 * st.d) for (let x = Math.round(a + w * .25); x < a + w * .7; x++) {
      const p = digit(grid(im, st, a, x, u0, u1, th)), q = digit(grid(im, st, x + 1, z, u0, u1, th)); if (!p || !q || p.n != '1' || !(q.n >= 0)) continue;
      const s = Math.min(p.s, q.s); if (!best || s > best.s) best = { n: +(p.n + q.n), s };
    }
    return best;
  }
  const OK = new Set(['2/2', '3/2', '4/2', '2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '3/8', '4/8', '5/8', '6/8', '7/8', '9/8', '12/8', '6/16', '12/16']);
  // 단의 xa~xz 사이에서 모든 오선에 똑같이 나타나는 박자표를 찾는다
  function read(im, sys, th, xa, xz) {
    const all = sys.st.map(s => lumps(im, s, xa, xz, th)), d = sys.d; let best = null;
    for (const p of all[0]) {
      const w = (p.z - p.a + 1) / sys.st[0].d; if (w < .7 || w > 3.6) continue;
      const by = q => Math.abs((q.a + q.z - p.a - p.z) / 2) < .7 * d, same = all.map((L, i) => i ? L.find(q => by(q) && Math.abs(q.lo - p.lo) < .5 && Math.abs(q.hi - p.hi) < .5) : p);
      // 넷 가운데 하나까지는 위의 글자가 붙어 모양이 달라 보여도 된다. 그 자리에 무언가 있기는 해야 한다
      const odd = same.filter(q => !q).length; if (odd > all.length >> 2 || same.some((q, i) => !q && !all[i].some(by))) continue;
      const vote = {}, one = (k, s) => (vote[k] ||= []).push(s);
      same.forEach((q, i) => {
        if (!q) return; const st = sys.st[i];
        if (q.lo > -.5 && q.hi < 4.6 && q.hi - q.lo > 3.4) { // 위아래 두 숫자
          const n = number(im, st, q.a, q.z, -.2, 1.93, th), m = number(im, st, q.a, q.z, 2.07, 4.2, th);
          if (n && m && OK.has(n.n + '/' + m.n)) one(n.n + '/' + m.n, Math.min(n.s, m.s));
        }
        if (q.lo > .1 && q.lo < 1.35 && q.hi > 2.65 && q.hi < 4 && w > 1 && w < 2.4) { // C 또는 가운데에 세로줄이 있는 C
          const G = grid(im, st, q.a, q.z, .2, 3.9, th), r = G && digit(G); if (r && (r.n == 'C' || r.n == 'V')) one(r.n == 'C' ? 'C' : 'V', r.s);
        }
      });
      for (const [k, v] of Object.entries(vote)) { const s = v.reduce((x, y) => x + y, 0) / (same.length - odd); if (s > (k.length == 1 ? .55 : .62) && (!best || s > best.s)) best = { k, s, x: p.a, z: p.z }; }
    }
    if (!best) return null; const [n, m] = best.k == 'C' ? [4, 4] : best.k == 'V' ? [2, 2] : best.k.split('/').map(Number);
    return { num: n, den: m, s: best.s, sym: best.k.length == 1 ? best.k : '', x: best.x, z: best.z };
  }
  return { number, read, grid, lumps, digit, set: t => D = t, GW, GH };
})();

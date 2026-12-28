// 악보 한 쪽의 그림에서 오선·단(시스템)·마디선·도돌이표를 찾는다. 화면이나 PDF는 전혀 모르고, 흑백 점 그림만 다룬다.
// 좌표는 모두 "분석 그림"(가로 W점) 기준이다.
'use strict';
const OMR = (() => {
  const W = 1600;
  const med = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

  // ── 1. 흑백으로 : 둘레 밝기를 기준으로 삼아 사진처럼 얼룩진 스캔도 견딘다
  function binarize(rgba, w, h) {
    const n = w * h; let g = new Uint8Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = (rgba[p] * 77 + rgba[p + 1] * 151 + rgba[p + 2] * 28) >> 8;
    // 잡티(위아래와 홀로 다른 점)가 많으면 둘레 아홉 점의 평균으로 고른다
    let odd = 0, seen = 0; for (let i = w + 1; i < n - w; i += 37) { seen++; if (Math.abs(g[i] * 2 - g[i - w] - g[i + w]) > 24 && Math.abs(g[i] * 2 - g[i - 1] - g[i + 1]) > 24) odd++; }
    const noisy = odd > seen * .06;
    if (noisy) { const q = new Uint8Array(g); for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) q[i] = (g[i - w - 1] + g[i - w] + g[i - w + 1] + g[i - 1] + g[i] + g[i + 1] + g[i + w - 1] + g[i + w] + g[i + w + 1]) / 9; g = q; }
    const B = 40, bw = Math.ceil(w / B), bh = Math.ceil(h / B), bg = new Float32Array(bw * bh), hist = new Uint32Array(256);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      hist.fill(0); let c = 0;
      for (let y = by * B; y < Math.min(h, by * B + B); y += 2) for (let x = bx * B; x < Math.min(w, bx * B + B); x += 2) { hist[g[y * w + x]]++; c++; }
      let k = c * .2, v = 255; while (v > 0 && (k -= hist[v]) > 0) v--;
      bg[by * bw + bx] = v;
    }
    const paper = med(bg), b = new Uint8Array(n), row = new Float32Array(w);
    for (let y = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(bh - 1, y / B - .5)), y0 = fy | 0, y1 = Math.min(bh - 1, y0 + 1), ty = fy - y0;
      if (y % 4 == 0) for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(bw - 1, x / B - .5)), x0 = fx | 0, x1 = Math.min(bw - 1, x0 + 1), tx = fx - x0;
        row[x] = .72 * ((bg[y0 * bw + x0] * (1 - tx) + bg[y0 * bw + x1] * tx) * (1 - ty) + (bg[y1 * bw + x0] * (1 - tx) + bg[y1 * bw + x1] * tx) * ty);
      }
      for (let x = 0, i = y * w; x < w; x++, i++) b[i] = g[i] < row[x] ? 1 : 0;
    }
    return { w, h, b, paper, noisy };
  }

  // ── 2. 기울기(도) : 비스듬히 스캔한 악보를 바로 세울 각도
  function skew({ w, h, b }) {
    const xs = [], ys = [];
    for (let y = 2; y < h - 2; y += 1) for (let x = (y * 7) % 5; x < w; x += 5) if (b[y * w + x]) { xs.push(x - w / 2); ys.push(y); }
    if (xs.length < 500) return 0;
    const H = new Float64Array(h + 400), score = a => {
      H.fill(0); const t = Math.tan(a * Math.PI / 180);
      for (let i = 0; i < xs.length; i++) { const v = ys[i] - xs[i] * t + 200, k = v | 0, f = v - k; if (k >= 0 && k < H.length - 1) { H[k] += 1 - f; H[k + 1] += f; } }
      let s = 0; for (const v of H) s += v * v; return s;
    };
    let best = 0, bs = score(0) * 1.01;
    for (let a = -4; a <= 4; a += .25) { const s = score(a); if (s > bs) { bs = s; best = a; } }
    const c = best; for (let a = c - .2; a <= c + .21; a += .05) { const s = score(a); if (s > bs) { bs = s; best = a; } }
    return Math.abs(best) < .08 ? 0 : best;
  }

  // ── 3. 오선 간격 : 세로로 훑어 "검은 줄 + 흰 틈" 길이 가운데 가장 흔한 값
  function spacing({ w, h, b }) {
    const H = new Float64Array(90), T = Array.from({ length: 90 }, () => new Uint32Array(12));
    for (let x = 1; x < w; x += 3) {
      let y = 0; while (y < h && b[y * w + x]) y++;
      while (y < h) {
        while (y < h && !b[y * w + x]) y++; const s = y; while (y < h && b[y * w + x]) y++; const k = y - s;
        let e = y; while (e < h && !b[e * w + x]) e++;
        if (k > 0 && k < 9 && e < h && e - s < 88) { H[e - s]++; T[e - s][k]++; }
      }
    }
    let d = 0, bs = 0; for (let i = 6; i < 80; i++) { const s = H[i - 1] * .7 + H[i] + H[i + 1] * .7; if (s > bs) { bs = s; d = i; } }
    if (bs < 200) return null;
    const dd = (H[d - 1] * (d - 1) + H[d] * d + H[d + 1] * (d + 1)) / (H[d - 1] + H[d] + H[d + 1]);
    let th = 1; for (let k = 1; k < 9; k++) if (T[d][k] > T[d][th]) th = k;
    return { d: dd, th };
  }

  // ── 4. 오선 찾기 : 세로 띠마다 "같은 간격의 다섯 줄"을 찾고 옆 띠와 이어 붙인다
  function staves(im, d0, th) {
    const { w, h, b } = im, sw = Math.max(24, Math.round(d0 * 3)), ns = Math.floor(w / sw), tracks = [], L = new Float32Array(h + 2), M = new Float32Array(h + 2);
    const ds = []; for (let d = d0 * .55; d <= d0 * 1.4; d += .25) ds.push(d);
    for (let s = 0; s < ns; s++) {
      const x0 = s * sw;
      for (let y = 0; y < h - 1; y++) { let c = 0, e = 0, i = y * w + x0; for (let x = 0; x < sw; x++, i++) { const q = b[i]; e += q; c += q | b[i + w]; } L[y] = c / sw; M[y] = e / sw; }
      const cand = [];
      for (const d of ds) {
        const q = Math.round(d * 1), end = Math.ceil(4 * d) + 3;
        for (let y = 2; y < h - end; y++) {
          if (L[y] < .6) continue;
          let mn = 1, sum = 0, k = 0;
          for (; k < 5; k++) { const v = L[Math.round(y + k * d)]; if (v < .55) break; sum += v; if (v < mn) mn = v; }
          if (k < 5 || sum < 3.9) continue;
          let gap = 0; for (k = 0; k < 4; k++) gap += M[Math.round(y + (k + .5) * d)];
          if (gap > 2) continue;
          const out = Math.max(L[Math.max(0, y - q)], 0) + (L[Math.min(h - 1, Math.round(y + 5 * d))] || 0);
          cand.push({ s: sum + mn - gap * .35 - out * .5, y, d });
        }
      }
      cand.sort((p, q) => q.s - p.s);
      const pick = []; for (const c of cand) { if (pick.length > 60) break; if (pick.every(p => Math.abs(p.y + 2 * p.d - c.y - 2 * c.d) > 2.2 * Math.max(p.d, c.d))) pick.push(c); }
      for (const c of pick) {
        let bt = null, be = 1e9;
        for (const t of tracks) { const g = s - t.ls; if (g < 1 || g > 9) continue; const e = Math.abs(c.y + 2 * c.d - t.ly - 2 * t.d) / (d0 * (.3 + .04 * g)) + Math.abs(c.d - t.d) / (t.d * .1); if (Math.abs(c.d - t.d) < t.d * .1 && Math.abs(c.y + 2 * c.d - t.ly - 2 * t.d) < d0 * (.3 + .04 * g) && e < be) { be = e; bt = t; } }
        if (bt) { bt.p.push({ s, y: c.y, d: c.d, q: c.s }); bt.ls = s; bt.ly = c.y; bt.d = bt.d * .8 + c.d * .2; bt.q += c.s; }
        else tracks.push({ p: [{ s, y: c.y, d: c.d, q: c.s }], ls: s, ly: c.y, d: c.d, q: c.s });
      }
    }
    // 줄이 겹치는 후보 가운데 가장 길게 이어진 것만 남긴다
    const keep = [];
    for (const t of tracks.filter(t => t.p.length >= 3).sort((p, q) => q.q - p.q)) {
      const y = med(t.p.map(p => p.y)), d = med(t.p.map(p => p.d)), a = t.p[0].s * sw, z = (t.p.at(-1).s + 1) * sw;
      const clash = keep.find(k => a < k.x1 && z > k.x0 && Math.abs(k.at(Math.max(a, k.x0)) + 2 * k.d - y - 2 * d) < 4.6 * Math.max(k.d, d));
      if (clash) continue;
      const st = extent(im, t.p, d, sw, th); if (st.x1 - st.x0 < 6 * d) continue;
      const twin = keep.find(k => st.x0 < k.x1 + 2 && st.x1 > k.x0 - 2 && Math.abs(k.at((st.x0 + st.x1) / 2) + 2 * k.d - st.at((st.x0 + st.x1) / 2) - 2 * d) < 4.2 * d);
      if (!twin) keep.push(st);
    }
    return keep.sort((p, q) => p.at((p.x0 + p.x1) / 2) - q.at((q.x0 + q.x1) / 2));
  }
  // 띠마다 구한 높이를 부드럽게 이은 뒤, 줄이 끊기는 곳까지 양옆으로 따라간다
  function extent({ w, h, b }, p, d, sw, th) {
    for (const q of p) { // 다섯 줄 각각의 무게중심에 곧은 자를 댄다
      let n = 0, sk = 0, sy = 0, skk = 0, sky = 0; const R = Math.max(2, Math.round(q.d * .28));
      for (let k = 0; k < 5; k++) { const c = Math.round(q.y + k * q.d); let m = 0, a = 0; for (let y = Math.max(0, c - R); y <= Math.min(h - 1, c + R); y++) { let v = 0; for (let x = q.s * sw; x < (q.s + 1) * sw; x++) v += b[y * w + x]; v = Math.max(0, v / sw - .45); m += v; a += v * y; } if (m > .1) { const y = a / m; n++; sk += k; sy += y; skk += k * k; sky += k * y; } }
      if (n > 3) { const e = (n * sky - sk * sy) / (n * skk - sk * sk); if (Math.abs(e - q.d) < q.d * .06) { q.d = e; q.y = (sy - e * sk) / n; } }
    }
    d = med(p.map(q => q.d));
    const ys = p.map((q, i) => med(p.slice(Math.max(0, i - 2), i + 3).map(v => v.y))), xs = p.map(q => (q.s + .5) * sw);
    const st = { d, xs, ys, x0: 0, x1: 0 }; st.at = topAt.bind(null, st);
    const on = x => { let c = 0; for (let k = 0; k < 5; k++) { const y = Math.round(st.at(x) + k * d); for (let j = -2; j <= 2; j++) if (b[(y + j) * w + x]) { c++; break; } } return c >= 4; };
    const walk = (x, dir) => { let last = x, miss = 0; for (; x > 0 && x < w - 1; x += dir) { if (on(x)) { last = x; miss = 0; } else if (++miss > d * .8) break; } return last; };
    st.x0 = walk(Math.round(xs[0]), -1); st.x1 = walk(Math.round(xs.at(-1)), 1);
    return st;
  }
  function topAt(st, x) {
    const { xs, ys } = st, n = xs.length; if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
    let i = 1; while (xs[i] < x) i++; const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[i - 1] * (1 - t) + ys[i] * t;
  }
  const revive = st => (st.at = topAt.bind(null, st), st);

  // ── 5. 세로선 살피기
  const bar3 = ({ w, h, b }, x, y) => y >= 0 && y < h && (b[y * w + x] | b[y * w + x + 1] | (x > 0 ? b[y * w + x - 1] : 0));
  function cover(im, x, y0, y1) { let c = 0, n = 0, run = 0, worst = 0; for (let y = Math.round(y0); y <= y1; y++) { n++; if (bar3(im, x, y)) { c++; run = 0; } else if (++run > worst) worst = run; } return n < 1 ? { c: 1, worst: 0 } : { c: c / n, worst }; }
  // 오선 한 줄에서 맨 윗줄부터 맨 아랫줄까지 꽉 찬 세로선 후보들
  function verticals(im, st, th) {
    const { w, h, b } = im, d = st.d, out = [], ok = new Uint8Array(w + 2);
    for (let x = Math.max(1, st.x0 - 2); x <= Math.min(w - 2, st.x1 + 3); x++) {
      const t = st.at(x); let good = 1, tot = 0, n = 0;
      for (let k = 0; k < 4 && good; k++) { let c = 0, m = 0; for (let y = Math.round(t + k * d + th * .5 + 1); y < t + (k + 1) * d - th * .5 - .5; y++) { m++; c += b[y * w + x] | b[y * w + x + 1]; } if (m && c / m < .7) good = 0; tot += c; n += m; }
      ok[x] = good && tot / n >= .9 ? 1 : 0;
    }
    for (let x = 1; x < w; x++) if (ok[x]) {
      const a = x; while (ok[x]) x++; const z = x, wd = z - a; // 실제 두께는 wd-1 남짓
      if (wd > d * 1.6) continue;
      const m = (a + z) >> 1, t = st.at(m), up = cover(im, m, t - d * .9, t - d * .3).c, dn = cover(im, m, t + 4 * d + d * .35, t + 4 * d + d * .95).c;
      const side = dir => { let c = 0; const e = dir < 0 ? a - 1 : z + 1; for (let q = 1; q <= d * .5; q++) { const X = e + dir * q; if (X < 1 || X >= w - 1) break; let run = 0, best = 0; for (let y = Math.round(t - d * .7); y < t + 4.7 * d; y++) { if (b[y * w + X]) { if (++run > best) best = run; } else run = 0; } if (best > d * .55 && best < d * 3.4) c++; } return c >= Math.max(3, d * .24); };
      out.push({ a, z, x: m, w: wd, up: up > .6, dn: dn > .6, L: side(-1), R: side(1) });
    }
    return out;
  }

  // ── 6. 오선을 단으로 묶기
  function systems(im, sts, th) {
    const used = new Set(), out = [];
    sts.forEach((s, i) => { s.i = i; s.v = verticals(im, s, th); });
    const overlap = (p, q) => Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
    const below = p => sts.filter(q => q.i > p.i && overlap(p, q) > .6 * Math.min(p.x1 - p.x0, q.x1 - q.x0)).sort((x, y) => x.at((x.x0 + x.x1) / 2) - y.at((y.x0 + y.x1) / 2))[0];
    for (const s of sts) {
      if (used.has(s.i)) continue; const sys = { st: [s], gap: [], lead: [] }; used.add(s.i);
      for (let p = s, q; (q = below(p)) && !used.has(q.i); p = q) {
        const d = (p.d + q.d) / 2, y0 = x => p.at(x) + 4 * p.d + th + 1, y1 = x => q.at(x) - 1, dist = y1(p.x0) - y0(p.x0);
        if (dist > 22 * d || dist < 0) break;
        const cols = []; let last = -9; // 두 오선 사이를 끊김 없이 잇는 세로선들 [왼쪽, 오른쪽]
        for (let x = Math.max(1, Math.round(Math.min(p.x0, q.x0) - d)); x < Math.min(im.w - 2, Math.max(p.x1, q.x1) + 4); x++) { const c = cover(im, x, y0(x), y1(x)); if (c.c > .93 && c.worst < d * .6) { if (x - last > 1) cols.push([x, x]); cols.at(-1)[1] = last = x; } }
        const lx = Math.min(p.x0, q.x0), near = cols.filter(x => Math.abs(x[0] - lx) < 1.5 * d), left = near.length > 0; if (left) sys.lead.push(near.at(-1)[0]);
        if (!left && cols.length < 2) break;
        sys.st.push(q); used.add(q.i); sys.gap.push(cols.filter(x => x[0] > lx + 1.6 * d && x[1] - x[0] < 1.8 * d));
      }
      // 중괄호가 아니라 단 맨 앞의 세로줄이 시작점이다
      sys.x0 = Math.min(...sys.st.map(q => q.x0)); if (sys.lead.length) { sys.x0 = med(sys.lead); sys.st.forEach(q => { if (Math.abs(q.x0 - sys.x0) < 2 * q.d) q.x0 = sys.x0; }); } sys.x1 = Math.max(...sys.st.map(q => q.x1)); sys.d = med(sys.st.map(q => q.d));
      // 같은 단의 오선은 길이가 같다 : 짧게 잡힌 오선을 늘려 끝의 마디선을 놓치지 않게 한다
      for (const q of sys.st) if (sys.x1 - q.x1 > 2 && sys.x1 - q.x1 < 12 * q.d || q.x0 - sys.x0 > 2 && q.x0 - sys.x0 < 12 * q.d) { q.x1 = sys.x1; q.x0 = sys.x0; q.v = verticals(im, q, th); }
      out.push(sys);
    }
    return out;
  }

  // 옛 인쇄본은 손 사이에 글자(poco a poco cresc. 따위)가 지나가면 마디선을 그 자리만 끊어 놓는다.
  // 위아래 오선에서 나온 선이 서로를 향해 뻗다가 글자 높이만큼만 비어 있고, 양 끝이 바깥 오선에서 딱 멈추면 끊긴 마디선으로 본다(음표 기둥은 머리가 붙어 있거나 오선 밖으로 나간다)
  function severed(im, sys, g, k, th) {
    const p = sys.st[k], q = sys.st[k + 1], d = sys.d, u = g.v.find(v => v.i == k), l = g.v.find(v => v.i == k + 1); if (!u || !l || u.L || u.R || l.L || l.R || g.x < sys.x0 + 1.6 * d) return false; // 단 맨 앞의 세로줄은 마디선이 아니다
    if (u.up && !(k && sys.link?.[k - 1]) || l.dn && !(k + 2 < sys.st.length && sys.link?.[k + 1])) return false;
    let best = 0; for (let x = Math.min(u.x, l.x) - 1; x <= Math.max(u.x, l.x) + 1; x++) {
      const y0 = Math.round(p.at(x) + 4 * p.d + th + 1), y1 = Math.round(q.at(x) - 1), on = y => bar3(im, x, y); let a = 0, z = 0;
      while (y0 + a < y1 && (on(y0 + a) || on(y0 + a + 1))) a++; while (y1 - z > y0 && (on(y1 - z) || on(y1 - z - 1))) z++;
      const hole = y1 - y0 - a - z; if (hole > 4.2 * d || Math.min(a, z) < .3 * d || a + z < 1.1 * d) continue; best = Math.max(best, a + z);
    }
    return best > 0;
  }

  // 음자리표나 셈여림표가 마디선 위에 겹쳐 찍혀 선이 군데군데 끊긴 자리를 살핀다. 오선 k의 윗줄부터 k+1의 아랫줄까지 내려가며
  // 선이 있는 줄, 다른 잉크에 가린 구멍, 그냥 빈 구멍을 나누어 센다(오선 줄이 지나는 높이는 세지 않는다)
  function trail(im, sys, k, X, th) {
    const { w, b } = im, p = sys.st[k], q = sys.st[k + 1], d = sys.d, t = p.at(X), u = q.at(X), g0 = t + 4 * p.d + th * .5 + 1.5, g1 = u - th * .5 - 1.5, end = u + 4 * q.d, R = Math.round(1.4 * d), r = { n: 0, c: 0, gn: 0, gc: 0, holes: [] }; let h = null;
    const line = y => { for (const [s, v] of [[p, t], [q, u]]) { const j = Math.round((y - v) / s.d); if (j >= 0 && j <= 4 && Math.abs(y - v - j * s.d) <= th * .5 + 1.2) return 1; } return 0; };
    for (let y = Math.round(t); y <= end; y++) {
      if (line(y)) continue; const on = bar3(im, X, y), gap = y > g0 && y < g1; r.n++; if (gap) r.gn++;
      if (on) { r.c++; if (gap) r.gc++; h = null; continue; }
      if (!h) r.holes.push(h = { a: y, z: y, n: 0, held: 0 }); h.z = y; h.n++; for (let x = Math.max(0, X - R), e = Math.min(w - 1, X + R); x <= e; x++) if (b[y * w + x]) { h.held++; break; }
    }
    return Object.assign(r, { t, end, g0, g1 });
  }
  // 오선 바깥 끝(dir : -1 윗줄, 1 아랫줄)에서 선이 딱 멈추고 그 옆에 음표 머리가 없는가
  function stops(im, X, y, dir, d, th) {
    const { w, b } = im; let c = 0, n = 0, far = 0, m = 0, side = [0, 0], area = 0;
    for (let i = Math.ceil(th * .5 + 1.5); i < .8 * d - th * .5; i++) { const Y = Math.round(y - dir * i); n++; if (bar3(im, X, Y)) c++; for (let j = Math.round(.2 * d) + 2; j < .6 * d + 2; j++) { area++; side[0] += b[Y * w + X - j]; side[1] += b[Y * w + X + j]; } }
    for (let i = Math.round(.35 * d); i <= .95 * d; i++) { m++; if (bar3(im, X, Math.round(y + dir * i))) far++; }
    return c >= n * .75 && far < m * .6 && Math.max(...side) < area * .3;
  }
  // 한쪽 오선의 선은 온전하고 나머지가 가려진 마디선. first·last : 이 두 오선이 묶음의 맨 위·맨 아래인가
  function mended(im, sys, g, k, th, first, last) {
    const d = sys.d, u = g.v.find(v => v.i == k), l = g.v.find(v => v.i == k + 1), clean = v => v && !v.L && !v.R; if (g.x < sys.x0 + 1.6 * d || !clean(u) && !clean(l) && !g.gap) return false;
    if (first && u?.up || last && l?.dn) return false; let T = null, X = 0; const r = Math.max(1, Math.round(.18 * d));
    for (let x = Math.round(g.x) - r; x <= g.x + r; x++) { const q = trail(im, sys, k, x, th); if (!T || q.c > T.c) { T = q; X = x; } }
    if (T.c < T.n * .5 || T.gc < Math.max(.25 * T.gn, Math.min(1.1 * d, .6 * T.gn))) return false; let loose = 0, big = 0;
    for (const h of T.holes) {
      const len = h.z - h.a + 1, tip = h.z > T.end - 1.2 * d || h.a < T.t + 1.2 * d; if (len <= 1.3 * d && h.held < h.n * .5) { loose += len; continue; }
      if (h.held < h.n * .5 || len > (tip ? 5.6 : 4.6) * d) return false; if (tip && len > 1.3 * d) big = T.holes.every(o => o == h || o.z - o.a < .5 * d) && h.held > h.n * .8 && (h.a < T.t + d || h.z > T.end - d) ? 1 : 0;
    }
    if (loose > 1.8 * d || big && T.gc < T.gn - 2.4 * d) return false;
    // 온전하지 않은 쪽은 바깥 끝을 따로 확인한다(큰 음자리표가 끝까지 덮은 때는 볼 수 없다)
    const top = !first || stops(im, X, T.t, -1, d, th), bot = !last || stops(im, X, T.end, 1, d, th); if (g.gap) return top && bot && T.gc > T.gn * .93;
    // 오선 사이를 빈틈없이 지나 다른 오선의 끝에서 딱 멈추면, 이쪽 오선은 음자리표에 다 덮여 있어도 된다
    const full = T.gc > T.gn * .97 && T.holes.every(h => h.z - h.a < .5 * d || h.held > h.n * .7);
    return (clean(u) || top || big || full && bot) && (clean(l) || bot || big || full && top);
  }

  // 두 손에 걸친 긴 음표 기둥인가(라벨의 파반느에서 마디선으로 잘못 보았다). 기둥은 음표 머리에서 끝난다 : 아래 끝이면 머리가 왼쪽에, 위 끝이면 오른쪽에 붙는다.
  // 머리는 선 옆에 붙은 한 칸 크기의 둥근 잉크이고, 바깥쪽과 선 건너편은 비어 있다. 음자리표나 글자는 더 크거나 선 양쪽에 걸친다
  // e : -1 왼쪽, 1 오른쪽. 높이 y0~y1 안에 머리의 가운데가 있는가
  function head(im, sys, k, X, th, e, y0, y1) {
    const { w, h, b } = im, d = sys.d, V = [sys.st[k].at(X), sys.st[k + 1].at(X)], line = y => V.some(v => { const j = Math.round((y - v) / d); return j >= 0 && j <= 4 && Math.abs(y - v - j * d) <= th * .5 + 1; });
    const fill = (c, e, a, z, r) => { let n = 0, m = 0; for (let y = Math.round(c - r); y <= c + r; y++) { if (y < 0 || y >= h || line(y)) continue; for (let i = Math.round(a); i <= z; i++) { const x = X + e * i; if (x > 0 && x < w) { n++; m += b[y * w + x]; } } } return n ? m / n : 0; };
    for (let c = Math.ceil(y0); c <= y1; c++) {
      // 한 칸 높이 안에서 세로줄마다 잉크가 있는가 : 속이 찬 머리와 빈 머리 모두 폭 한 칸 남짓을 빠짐없이 채운다
      let col = 0, n = 0, ink = 0, m = 0; for (let i = Math.round(.2 * d) + 1; i <= 1.05 * d; i++) { let on = 0; n++; for (let y = Math.round(c - .42 * d); y <= c + .42 * d; y++) { if (y < 0 || y >= h || line(y)) continue; m++; if (b[y * w + X + e * i]) { on++; ink++; } } if (on > 1) col++; }
      if (col >= n * .9 && ink >= m * .42 && fill(c, e, 1.5 * d, 1.85 * d, .3 * d) <= .34 && fill(c, -e, .28 * d + 1, .85 * d, .3 * d) <= .34) return true;
    }
    return false;
  }
  // 오선 k와 k+1 사이를 지나는 선의 평균 굵기
  function girth(im, sys, x, k, th) {
    const { w, b } = im, d = sys.d, y0 = Math.round(sys.st[k].at(x) + 4 * d + th + 1), y1 = Math.round(sys.st[k + 1].at(x) - th - 1), L = [], X0 = Math.round(x);
    for (let y = y0; y <= y1; y++) { let X = -1; for (const o of [0, 1, -1, 2, -2]) if (b[y * w + X0 + o]) { X = X0 + o; break; } if (X < 0) continue; let a = X, z = X; while (z - a < d && b[y * w + a - 1]) a--; while (z - a < d && b[y * w + z + 1]) z++; if (z - a + 1 < .5 * d) L.push(z - a + 1); }
    return L.length > d ? L.reduce((p, q) => p + q, 0) / L.length : 0;
  }
  function stem(im, sys, g, k, th) {
    const d = sys.d, r = Math.max(1, Math.round(.18 * d)); let T = null, X = 0; for (let x = Math.round(g.x) - r; x <= g.x + r; x++) { const q = trail(im, sys, k, x, th); if (!T || q.c > T.c) { T = q; X = x; } }
    // 오선 사이에서 위아래로 따라가 선이 끝나는 자리를 찾는다
    const inner = y => Math.min(Math.abs(y - T.end + 4 * d), Math.abs(y - T.t - 4 * d)) < .3 * d; // 두 오선이 마주 보는 안쪽 끝 줄
    const walk = (y, dir) => { let last = y, miss = 0; for (; y > 0 && y < im.h - 1 && y > T.t - 4 * d && y < T.end + 4 * d; y += dir) { if (bar3(im, X, y)) { last = y; miss = 0; } else if (++miss > Math.max(2, .15 * d)) break; } return last; };
    const mid = Math.round((T.g0 + T.g1) / 2), a = walk(mid, -1), z = walk(mid, 1), at = (e, y) => { const r = (inner(y) ? .15 : .3) * d; return head(im, sys, k, X, th, e, y - r, y + r); }; // 오선의 안쪽 끝 줄에서 멈춘 선은 음자리표에 가려진 것일 때가 많아 더 엄격하게 본다
    // 끝난 자리 너머에서 선이 다시 이어지면 글자에 끊긴 마디선이다
    const more = (y0, y1) => { let run = 0, best = 0; for (let y = Math.round(y0); y <= y1; y++) { if (bar3(im, X, y)) { if (++run > best) best = run; } else run = 0; } return best > 1.3 * d; };
    const
      // 오선의 안쪽 끝 줄에서 멈췄고 그 너머로도 잉크가 이어지면 음표 머리가 아니라 선을 덮은 음자리표다
      veil = (y, dir) => { if (!inner(y)) return false; let c = 0, n = 0; for (let i = .75 * d; i < 2.6 * d; i++) { const Y = Math.round(y + dir * i), s = dir > 0 ? T.end - 4 * d : T.t; if (Math.abs((Y - s) - Math.round((Y - s) / d) * d) < th * .5 + 1.2) continue; n++; for (let x = Math.round(X - 1.3 * d); x < X + .8 * d; x++) if (im.b[Y * im.w + x]) { c++; break; } } return c > n * .4; },
      low = at(-1, z) && !veil(z, 1) && !more(z + .3 * d, T.end), high = at(1, a) && !veil(a, -1) && !more(T.t, a - .3 * d);
    // 마디선은 오선 밖으로 나가지 않는다 : 바깥으로 길게 뻗은 가는 선이면 기둥이다
    const out = (y0, y1) => { if (y1 - y0 < 1.1 * d) return false; let c = 0, n = 0; for (let y = Math.round(y0); y <= y1; y++) for (const e of [-1, 1]) for (let i = Math.round(.25 * d) + 1; i < .7 * d; i++) { n++; c += im.b[y * im.w + X + e * i]; } return c < n * .2; };
    // 위 끝 줄에서 아래 끝 줄까지 온전한 선은 마디 끝 음표가 바짝 붙어 있어도 마디선이다
    const full = Math.abs(a - T.t) < .4 * d && Math.abs(z - T.end) < .4 * d, over = out(a, T.t - th) || out(T.end + th, z);
    return { X, a, z, T, low, high, over, yes: over || (low || high) && !full && z - a > .6 * (T.end - T.t), doubt: !over && full && (low || high) };
  }

  // 아르페지오 물결선인가(파반느 28마디에서 마디선으로 잘못 보아 음자리표만 있는 빈 마디가 생겼다). 마디선은 곧고, 물결선은 위에서 아래까지 내내 한 칸 남짓마다 양옆으로 출렁인다.
  // 오선 i의 윗줄부터 j의 아랫줄까지를 셋으로 나누어 왼쪽 끝과 오른쪽 끝이 되돌아서는 횟수를 한 칸마다 몇 번인지로 바꾸고, 셋 가운데 중간 값을 돌려준다
  // (한쪽 끝만 거친 인쇄 흠집은 두 끝 가운데 작은 쪽을 보아, 글자나 음자리표에 한 곳만 가린 마디선은 중간 값을 보아 거른다)
  function waves(im, sys, x, i, j, th) {
    const { w, b } = im, d = sys.d, X0 = Math.round(x), V = sys.st.slice(i, j + 1).map(s => s.at(X0)), t = V[0], e = V.at(-1) + 4 * d, far = Math.round(.8 * d), hop = Math.round(.35 * d) + 1, step = Math.max(1.5, .12 * d), P = [0, 1, 2].map(() => ({ n: [0, 0], rows: 0 })), s = [];
    const line = y => V.some(v => { const k = Math.round((y - v) / d); return k >= 0 && k <= 4 && Math.abs(y - v - k * d) <= th * .5 + 1; }), run = (y, X, dir) => { let last = X; for (let q = X + dir; Math.abs(q - X) <= far && Math.abs(q - last) <= hop && q > 0 && q < w; q += dir) if (b[y * w + q]) last = q; return last; }; // hop : 겹세로줄은 한 줄로 본다
    for (let y = Math.round(t); y <= e; y++) {
      if (line(y)) continue; let X = -1; for (let o = 0; o <= .4 * d && X < 0; o++) for (const q of [X0 + o, X0 - o]) if (q > 0 && q < w && b[y * w + q]) { X = q; break; } if (X < 0) continue;
      const a = run(y, X, -1), z = run(y, X, 1), p = P[Math.min(2, Math.floor((y - t) / (e - t) * 3))]; if (z - a > .8 * d) continue; p.rows++;
      [a, z].forEach((v, k) => { const q = s[k] ||= { lo: v, hi: v, dir: 0 }; if (v > q.hi) q.hi = v; if (v < q.lo) q.lo = v; if (q.dir <= 0 && v - q.lo >= step) { if (q.dir) p.n[k]++; q.dir = 1; q.hi = v; } else if (q.dir >= 0 && q.hi - v >= step) { if (q.dir) p.n[k]++; q.dir = -1; q.lo = v; } });
    }
    return med(P.map(p => p.rows > .8 * d ? Math.min(...p.n) / (p.rows / d) : 0));
  }

  // ── 7. 마디선 : 단에 속한 모든 오선이 같은 자리에서 "그렇다"고 할 때만 인정한다
  function barlines(im, sys, th) {
    const d = sys.d, all = []; sys.st.forEach((s, i) => s.v.forEach(v => all.push({ ...v, i }))); all.sort((p, q) => p.x - q.x);
    const grp = []; for (const v of all) { const g = grp.at(-1); if (g && v.x - g.x < .45 * d) { g.v.push(v); g.x = med(g.v.map(q => q.x)); } else grp.push({ x: v.x, v: [v] }); }
    const n = sys.st.length, whole = (g, k) => sys.gap[k].some(x => x[0] - .4 * d < g.x && x[1] + .4 * d > g.x), thru = (g, k) => whole(g, k) || severed(im, sys, g, k, th);
    const join = thru => sys.gap.map((_, k) => { const c = grp.filter(g => g.x > sys.x0 + 1.6 * d && g.v.some(v => v.i == k) && g.v.some(v => v.i == k + 1)); const t = c.filter(g => thru(g, k)); return t.length > 1 || t.length > 0 && (t.length >= c.length * .34 || t[0].x > sys.x1 - 2 * d); }); sys.link = join(whole); sys.link = join(thru);
    // 두 오선이 모두 음자리표에 가렸어도 그 사이를 곧게 지나는 선이 있으면 후보로 올린다
    sys.gap.forEach((G, k) => { if (sys.link[k]) for (const [a, z] of G) { const x = (a + z) / 2; if (z - a < .5 * d && !grp.some(g => Math.abs(g.x - x) < .6 * d)) grp.push({ x, gap: 1, v: [{ a, z: z + 1, w: z - a + 1, x, i: -1 }] }); } }); grp.sort((p, q) => p.x - q.x);
    let ok = grp.filter(g => {
      const has = i => g.v.find(v => v.i == i);
      if (n == 1) { const v = has(0); return v && !v.up && !v.dn && !v.L && !v.R; }
      let blocks = [], cur = [0]; for (let k = 0; k < n - 1; k++) if (sys.link[k]) cur.push(k + 1); else { blocks.push(cur); cur = [k + 1]; } blocks.push(cur);
      let good = 0, solid = 0, linked = 0, sure = 0, patch = 0, some = 0, doubt = 0;
      for (const c of blocks) {
        const every = c.every(has), joined = c.slice(1).every(i => thru(g, i - 1));
        if (c.length > 1) {
          linked++; const a = has(c[0]), z = has(c.at(-1)), pure = every && c.slice(1).every(i => whole(g, i - 1)) && !a.up && !z.dn && c.some(i => !has(i).L && !has(i).R), part = !pure && c.slice(1).every(i => has(i - 1) && has(i) && thru(g, i - 1) || mended(im, sys, g, i - 1, th, i - 1 == c[0], i == c.at(-1)));
          if (pure || part || every && joined) { const S = c.slice(1).map(i => stem(im, sys, g, i - 1, th)); if (S.some(q => q.yes) || c.slice(1).some(i => waves(im, sys, g.x, i - 1, i, th) > .9)) continue; if (S.some(q => q.doubt)) doubt++; }
          if (every && joined) { solid++; good += c.length; }
          // sure : 묶음의 맨 위에서 맨 아래까지 흠 없이 이어지고 양 끝에서 딱 멈춘 선 / patch : 군데군데 가렸지만 마디선인 것 / some : 흔적이라도 있는 묶음
          if (pure) sure++; else if (part) patch++;
          else if (c.some(has) || trail(im, sys, c[0], Math.round(g.x), th).c > 0) some++;
        }
        else if (every) { const v = has(c[0]); if (!v.up && !v.dn) good += v.L || v.R ? .5 : 1; }
      }
      g.doubt = linked > 0 && doubt == linked;
      // 악기가 여럿이면 다른 악기의 마디선이 온전할 때 글자에 많이 가린 것도 믿는다
      if (linked > 1 && solid && solid < linked && g.x > sys.x0 + 1.6 * d && sys.st.every((_, i) => { const v = has(i); return v && !v.L && !v.R; })) return true;
      // 악기 하나의 선만 확실해도 마디선이다. 악기마다 흠이 따로 있는 옛 인쇄본에서 모두 온전하기를 바라면 두 마디가 하나로 묶인다
      if (g.x > sys.x0 + 1.6 * d && (sure || patch && sure + patch + some == linked)) return true;
      return linked ? solid == linked && good >= n * .5 : good >= n * .75;
    });
    // 양 끝까지 온전하지만 끝에 음표 머리가 붙은 선 : 확실한 마디선 바로 옆이거나 같은 단의 마디선보다 뚜렷이 가늘면 기둥이다
    if (ok.some(g => g.doubt)) {
      const firm = ok.filter(g => !g.doubt), k = sys.link.indexOf(true), G = firm.map(g => girth(im, sys, g.x, k, th)).filter(v => v), m = med(G);
      ok = ok.filter(g => { if (!g.doubt) return true; if (firm.some(q => Math.abs(q.x - g.x) > 1.2 * d && Math.abs(q.x - g.x) < 4.5 * d)) return false; const v = girth(im, sys, g.x, k, th); return !(G.length > 1 && v && v < m * .75 && m - v > .6); });
    }
    // 겹세로줄·도돌이표처럼 붙어 있는 선은 하나로
    const bars = []; for (const g of ok) {
      const a = med(g.v.map(v => v.a)), z = med(g.v.map(v => v.z)), wd = med(g.v.map(v => v.w)), p = bars.at(-1);
      if (p && a - p.z < 1.05 * d && !p.v.some(v => g.v.some(q => q.i == v.i))) { p.v = p.v.concat(g.v); p.a = Math.min(p.a, a); p.z = Math.max(p.z, z); continue; } // 악기마다 조금 어긋나 찍힌 같은 마디선
      if (p && a - p.z < 1.05 * d) { p.z = z; p.n++; p.v = g.v; p.thick = p.thick || wd > .45 * d; } else bars.push({ a, z, n: 1, thick: wd > .45 * d, v: g.v });
    }
    bars.forEach(q => delete q.v);
    for (const q of bars) { if (q.thick || q.n > 1) { const L = dots(im, sys, q, -1, th), R = dots(im, sys, q, 1, th); if (L) q.end = 1; if (R) q.start = 1; } }
    return bars;
  }
  // 도돌이표 점 두 개 : 가운데 두 칸에만 동그란 점이 있고 위아래 칸은 비어 있다
  function dots({ w, h, b }, sys, q, dir, th) {
    let yes = 0; const px = (x, y) => b[Math.round(y) * w + Math.round(x)];
    for (const s of sys.st) {
      const d = s.d; let hit = 0;
      for (let o = d * .25; o < d * 2.3 && !hit; o++) {
        const x = dir < 0 ? q.a - o : q.z + o, t = s.at(x), fill = (k, r, o = 0) => { let c = 0, n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1) { n++; c += px(x + i, t + (k + .5) * d + j + o); } return c / n; };
        const r = Math.max(1, Math.round(d * .14)), side = (k, e) => { let c = 0; for (let j = -1; j <= 1; j++) c += px(x + e * d * .5, t + (k + .5) * d + j * d * .15); return c; };
        const white = k => { for (let i = 1; i < d * .8; i++) if (!px(x - dir * i, t + (k + .5) * d)) return 1; return 0; }; // 점과 마디선 사이에 틈이 있다
        const dot = k => [0, -1, 1, -2, 2].some(o => fill(k, r, o) > .85);
        if (dot(1) && dot(2) && fill(0, r) < .3 && fill(3, r) < .3 && side(1, dir) + side(2, dir) <= 1 && white(1) && white(2)) hit = 1;
      }
      yes += hit;
    }
    return yes >= Math.max(1, sys.st.length * .5);
  }

  // ── 8. 단 머리(음자리표·조표)가 끝나는 자리 : 오선 말고는 아무것도 없는 첫 넓은 틈
  function ink(im, st, x, th, up = 1.6, dn = 1.6) {
    const { w, h, b } = im, d = st.d, t = st.at(x); let c = 0;
    for (let y = Math.max(0, Math.round(t - up * d)), e = Math.min(h - 1, t + (4 + dn) * d); y <= e; y++) if (b[y * w + x]) { const k = Math.round((y - t) / d), off = Math.abs(y - t - k * d); if (k >= 0 && k <= 4 && off <= th * .5 + 1.2) continue; c++; }
    return c;
  }
  function header(im, sys, th) {
    const d = sys.d, x0 = Math.round(sys.x0 + .35 * d), e = Math.min(sys.x1, sys.x0 + 16 * d); let gap = 0, seen = 0;
    for (let x = x0; x < e; x++) {
      const v = sys.st.some(s => ink(im, s, x, th, .5, .5) > 1);
      if (v) { gap = 0; seen++; } else { gap++; if (seen > 1.6 * d && x - x0 > 2.4 * d && gap >= .75 * d) return x - gap + 1; }
    }
    return 0;
  }

  // 음자리표와 조표만 있고 그 뒤에 아무것도 없는 좁은 첫 마디는 없다 : 그 끝의 선은 무엇이든 마디선이 아니다(도돌이 시작줄은 남긴다)
  function hollow(im, sys, th) {
    const b = sys.bars[0], d = sys.d; if (!b || b.start || b.end || b.thick || !sys.head || b.a - sys.head > 4.5 * d || sys.bars.length < 2) return false;
    let n = 0; for (let x = Math.round(sys.head + .2 * d); x < b.a - .35 * d; x++) if (sys.st.some(s => ink(im, s, x, th, 3, 3) > .3 * d)) n++; return n < .3 * d;
  }

  // ── 9. 1번·2번 괄호 : 맨 윗오선 위의 긴 가로줄 + 왼쪽 끝에서 아래로 꺾인 짧은 줄
  function voltas(im, sys, th, limit) {
    const { w, h, b } = im, s = sys.st[0], d = s.d, out = [];
    const xs = [sys.head, ...sys.bars.map(q => q.a)];
    for (const x of xs) {
      let best = null;
      for (let X = Math.max(1, Math.round(x - 1.2 * d)); X < Math.min(w - 2, x + (x == sys.head ? 3 : 1.6) * sys.d); X++) {
        const top = s.at(X); let run = 0;
        for (let y = Math.round(top - .7 * d); y > Math.max(limit, top - 9 * d); y--) {
          if (b[y * w + X] | b[y * w + X + 1]) run++; else {
            if (run >= 1.1 * d && run < 4 * d) { // 꺾인 줄의 위 끝에서 오른쪽으로 곧은 줄이 이어지는가
              const y0 = y + 1; let r = X, miss = 0, yy = y0; for (; r < w - 1 && miss < 4; r++) { let f = 0; for (const j of [0, 1, -1, 2]) if (b[(yy + j) * w + r]) { f = 1; if (Math.abs(yy + Math.sign(j) - y0) <= 2) yy += Math.sign(j); break; } miss = f ? 0 : miss + 1; }
              let thin = 0, m = 0; for (let q = X + Math.min(3 * d, (r - X) * .5); q < r - d; q += 2) { m++; let k = 0; for (let y = yy - Math.round(.6 * d); y < yy + .6 * d; y++) k += b[y * w + Math.round(q)]; if (k <= th * 2 + 3) thin++; }
              const left = b[(y0 + 1) * w + X - Math.round(d * .6)] | b[y0 * w + X - Math.round(d * .6)];
              const reach = r > sys.x1 - 2 * d || sys.bars.some(q => Math.abs(q.a - r) < 1.8 * d || Math.abs(q.z - r) < 1.8 * d);
              if (r - X > 3.5 * d && reach && thin >= m * .85 && !left && (!best || r - X > best.z - best.a)) best = { a: X, z: r };
            }
            run = 0;
          }
        }
      }
      if (best && !out.some(o => Math.abs(o.a - best.a) < 2 * d)) out.push(best);
    }
    return out.sort((p, q) => p.a - q.a);
  }

  // ── 10. 오선과 오선 사이를 음표를 덜 자르며 지나가는 길
  const STEP = 4;
  function seam(im, fa, fb, x0, x1) {
    const { w, h, b } = im, n = Math.ceil((x1 - x0) / STEP) + 1, mid = (fa((x0 + x1) / 2) + fb((x0 + x1) / 2)) / 2;
    let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { const x = x0 + i * STEP; lo = Math.min(lo, fa(x)); hi = Math.max(hi, fb(x)); }
    lo = Math.max(0, Math.floor(lo)); hi = Math.min(h - 1, Math.ceil(hi)); const R = Math.max(1, Math.ceil((hi - lo) / 2)), half = (hi - lo) / 2 || 1;
    let cost = new Float32Array(R), next = new Float32Array(R); const from = new Int8Array(n * R);
    for (let i = 0; i < n; i++) {
      const x = Math.min(w - STEP, x0 + i * STEP), a = fa(x), z = fb(x);
      for (let r = 0; r < R; r++) {
        const y = lo + r * 2; let c = 0; for (let j = 0; j < 2; j++) if (y + j < h) for (let q = 0; q < STEP; q++) c += b[(y + j) * w + x + q];
        let k = c * 3 + Math.abs(y - mid) / half * .12; if (y < a || y > z) k += 400;
        let bp = cost[r], f = 0; for (const j of [-1, 1, -2, 2]) { const v = r + j; if (v >= 0 && v < R && cost[v] + Math.abs(j) * .25 < bp) { bp = cost[v] + Math.abs(j) * .25; f = j; } }
        next[r] = k + (i ? bp : 0); from[i * R + r] = f;
      }
      [cost, next] = [next, cost];
    }
    let r = 0; for (let k = 1; k < R; k++) if (cost[k] < cost[r]) r = k;
    const ys = new Array(n); for (let i = n - 1; i >= 0; i--) { ys[i] = lo + r * 2 + 1; r += from[i * R + r]; }
    return ys;
  }
  // 넓게 비어 있는 띠를 만날 때까지 위나 아래로 넓힌다(맨 윗단의 제목, 맨 아랫단의 쪽 아래 글을 떼어 낸다)
  function edge({ w, h, b }, y, dir, d, x0, x1, limit) {
    let blank = 0, last = y;
    for (y = Math.round(y); dir < 0 ? y > limit : y < limit; y += dir) { let c = 0; for (let x = x0; x < x1; x += 2) c += b[y * w + x]; if (c > 0) { blank = 0; last = y; } else if (++blank > 2.4 * d) break; }
    return Math.max(0, Math.min(h - 1, last + dir * .5 * d));
  }

  // 오선마다 가로 BLK점 단위로 실제 잉크가 있는 위아래 끝을 적어 둔다(화면에 보일 때 빈 곳을 잘라 내는 데 쓴다)
  const BLK = 32;
  function spans({ w, h, b }, s) {
    const n = Math.ceil((s.xz - s.xa) / BLK), cutAt = (c, x) => c.length == 1 ? c[0] : c[Math.max(0, Math.min(c.length - 1, Math.round((x - s.xa) / STEP)))];
    s.lo = []; s.hi = [];
    s.st.forEach((q, k) => {
      const lo = [], hi = []; for (let j = 0; j < n; j++) {
        const x0 = s.xa + j * BLK, x1 = Math.min(s.xz, x0 + BLK), t = q.at(x0); let a = Math.round(t - .4 * q.d), z = Math.round(t + 4.4 * q.d);
        for (let x = x0; x < x1; x += 2) { const u = Math.round(cutAt(s.cut[k], x)), v = Math.round(cutAt(s.cut[k + 1], x)); for (let y = u + 1; y < a; y++) if (b[y * w + x]) { a = y; break; } for (let y = v - 1; y > z; y--) if (b[y * w + x]) { z = y; break; } }
        lo.push(a); hi.push(z);
      } s.lo.push(lo); s.hi.push(hi);
    });
  }

  function analyze(im) {
    const sp = spacing(im); if (!sp) return { sys: [], d: 0 };
    let sts = staves(im, sp.d, sp.th), th = sp.th;
    const sys = systems(im, sts, th), { w, h } = im;
    for (const s of sys) { s.head = 0; s.bars = barlines(im, s, th); s.head = header(im, s, th); if (hollow(im, s, th)) s.bars.shift(); }
    const hw = med(sys.filter(s => s.head).map(s => s.head - s.x0)) || 5 * sp.d; sys.forEach((s, i) => { if (!s.head || i && sys.length > 2 && s.head - s.x0 > hw * 1.3) s.head = s.x0 + hw; });
    sys.sort((p, q) => { const a = p.st[0].at(p.x0), b = q.st[0].at(q.x0); return Math.abs(a - b) < 3 * p.d ? p.x0 - q.x0 : a - b; });
    // 단마다 위아래 경계
    sys.forEach((s, i) => {
      const f = s.st[0], l = s.st.at(-1), xa = Math.max(0, Math.round(s.x0 - 2 * s.d)), xz = Math.min(w - 1, Math.round(s.x1 + s.d));
      const prev = sys.filter(q => q != s && q.x1 > xa && q.x0 < xz && q.st[0].at(q.x0) < f.at(s.x0)).at(-1);
      s.xa = xa; s.xz = xz; s.cut = [];
      const top = x => f.at(x) - .5 * f.d;
      if (prev) { const pl = prev.st.at(-1); const c = seam(im, x => pl.at(x) + 4.5 * pl.d, top, xa, xz); s.cut.push(c); prev.low = { x: xa, c }; }
      else s.cut.push([edge(im, f.at(s.x0) - .5 * f.d, -1, f.d, xa, xz, Math.max(0, f.at(s.x0) - 12 * f.d))]);
      for (let k = 1; k < s.st.length; k++) { const a = s.st[k - 1], z = s.st[k]; s.cut.push(seam(im, x => a.at(x) + 4.4 * a.d, x => z.at(x) - .4 * z.d, xa, xz)); }
    });
    for (const s of sys) {
      const l = s.st.at(-1), y = l.at(s.x0) + 4.5 * l.d; let c;
      if (s.low) { const n = Math.ceil((s.xz - s.xa) / STEP) + 1; c = Array.from({ length: n }, (_, i) => { const x = s.xa + i * STEP, k = Math.round((x - s.low.x) / STEP); return s.low.c[Math.max(0, Math.min(s.low.c.length - 1, k))]; }); }
      else c = [edge(im, y, 1, l.d, s.xa, s.xz, Math.min(h - 1, y + 11 * l.d))];
      s.cut.push(c); delete s.low;
      s.volta = voltas(im, s, th, Math.min(...s.cut[0]));
      spans(im, s); delete s.gap;
    }
    return { sys, d: sp.d, th };
  }
  // 저장할 수 있게 군더더기를 덜고 소수점을 줄인다
  function slim(sys) {
    const n = v => Math.round(v * 10) / 10;
    return sys.map(s => ({ ...s, x0: Math.round(s.x0), x1: Math.round(s.x1), head: Math.round(s.head), d: n(s.d), cut: s.cut.map(c => c.map(Math.round)), st: s.st.map(q => ({ d: n(q.d), x0: Math.round(q.x0), x1: Math.round(q.x1), xs: q.xs.map(Math.round), ys: q.ys.map(n) })) }));
  }
  return { slim, spans, BLK, _: { staves, systems, verticals, cover, barlines, header, voltas, trail, stops, mended, stem, severed, waves, hollow }, W, STEP, binarize, skew, spacing, analyze, ink, revive, topAt, med };
})();

// 쪽마다 찾은 단들을 곡(악장)·성부·마디로 엮고, 연주 순서와 길이를 계산한다. 화면은 모른다.
'use strict';
const SCORE = (() => {
  const med = OMR.med;

  // 단의 마디선 → 마디 칸. a·z는 칸의 왼쪽·오른쪽, c는 음표가 시작하는 자리
  function boxes(s) {
    const d = s.d, out = []; let a = s.x0, c = s.head, start = 0;
    s.bars.forEach((b, i) => {
      if (i == 0 && b.a - s.head < 1.4 * d) { a = s.x0; c = b.z; start = b.start ? 1 : 0; return; } // 단 머리 바로 뒤의 도돌이 시작줄
      out.push({ a, z: b.z, c, start, end: b.end ? 1 : 0 }); a = c = b.z; start = b.start ? 1 : 0;
    });
    const rest = s.x1 - a; if (!s.bars.length || rest > 6.5 * d) out.push({ a, z: s.x1, c, start, end: 0, open: 1 });
    for (const v of s.volta) for (const m of out) { const ov = Math.min(m.z, v.z) - Math.max(m.c, v.a); if (ov > .5 * (m.z - m.c) || ov > 3 * d && v.a < m.c + 2 * d && v.a > m.a - 2 * d) m.v = v.a; }
    return out;
  }

  function assemble(pages, name) {
    const sys = []; pages.forEach((p, i) => p.sys.forEach((s, k) => { const q = { ...s, p: i, first: k == 0 }; q.ms = s.ms || boxes(s); delete q.bars; delete q.volta; sys.push(q); }));
    sys.forEach((s, i) => s.id = i);
    const doc = { v: 1, name, sys, pages: pages.map(({ sys, ...p }) => p) };
    cutPieces(doc); even(doc); regroup(doc); return doc;
  }

  // 여러 곡(악장)이 한 PDF에 있을 때 새 곡이 시작하는 단을 짐작한다
  function cutPieces(doc) {
    const { sys, pages } = doc, left = p => med(sys.filter(s => s.p == p).map(s => s.x0));
    sys.forEach((s, i) => {
      if (!i) { s.cutb = 1; return; }
      const q = sys[i - 1], ind = s.x0 - Math.min(left(s.p), q.x0) > 2 * s.d ? 1 : 0; let k = 0;
      if (ind) k += 1; if (s.time) k += .7; if (s.first) k += .3; if (s.first && pages[s.p].title) k += 1;
      if (q.fin) k += .6; if (s.st.length != q.st.length && s.first) k += .2;
      if (s.no != null && q.no != null) k += s.no > q.no ? -2.5 : s.no <= 2 ? 1.5 : 0; else if (s.no == null && q.no != null) k += .7;
      if (s.tempo?.length || s.term) k += .4;
      s.cutb = k >= 1.9 ? 1 : 0;
    });
  }

  // 마디선이 아예 없는 단은, 줄머리 번호로 마디 수를 알 수 있으면 고르게 나눈다
  function even({ sys }) {
    sys.forEach((s, i) => {
      if (s.ms.length != 1 || !s.ms[0].open || s.nobar === 0) return; const n = sys[i + 1], q = sys[i - 1]; let c = 0;
      if (n && !n.cutb && n.no != null) c = n.no - (s.no ?? 1); else if (q && !s.cutb && q.guess) c = Math.round((s.x1 - s.head) / ((q.x1 - q.head) / q.guess));
      if (c < 2 || c > 16) return; const w = (s.x1 - s.head) / c; s.guess = c; s.ms = Array.from({ length: c }, (_, k) => ({ a: Math.round(k ? s.head + k * w : s.x0), z: Math.round(s.head + (k + 1) * w), c: Math.round(s.head + k * w), start: 0, end: 0 }));
    });
  }

  const blocks = s => { const b = [[0]]; s.link.forEach((l, i) => l ? b.at(-1).push(i + 1) : b.push([i + 1])); return b; };

  // 곡마다 성부·박자·빠르기·마디 번호를 정한다. 사용자가 고친 값(piece.user)은 그대로 지킨다
  function regroup(doc) {
    const old = doc.pieces || [], { sys } = doc, P = []; let cur = null, before = null;
    sys.forEach(s => { if (s.cutb && (!cur || cur.sys.length) || !cur) P.push(cur = { sys: [] }); if (!s.skip) cur.sys.push(s.id); });
    doc.pieces = P.filter(p => p.sys.length).map((p, i) => {
      const was = old.find(o => o.sys[0] == p.sys[0]); p.user = was?.user || {}; const S = p.sys.map(k => sys[k]), f = S[0];
      p.title = (f.first && doc.pages[f.p].title) || '';
      const prev = before; before = p; lanes(p, S); if (prev && prev.groups.map(g => g.n).join() == p.groups.map(g => g.n).join() && p.groups.some(g => /^악기 \d/.test(g.name))) { p.groups.forEach((g, k) => g.name = prev.groups[k].name); p.lanes.forEach((l, k) => l.name = prev.lanes[k].name); } // 둘째 악장부터는 악기 이름을 다시 적지 않는 악보가 많다
      // 박자표 : 첫 단에서 읽은 것 → 없으면 4/4(확인 필요)
      p.time = p.user.time || (f.time ? { num: f.time.num, den: f.time.den, sure: 1 } : { num: prev?.time.num || 4, den: prev?.time.den || 4, sure: 0 });
      const t = f.tempo?.[0], w = f.term, comp = p.time.den == 8 && p.time.num % 3 == 0 && p.time.num > 3;
      p.mark = t ? { unit: t.unit * (t.dot ? 1.5 : 1), bpm: t.bpm, word: t.word || w?.word || '', sure: t.sure ? 2 : 1, box: t.box, p: f.p } : w ? { unit: comp ? 3 / 8 : p.time.den == 8 ? 1 / 8 : p.time.den == 2 ? 1 / 2 : 1 / 4, bpm: w.bpm, word: w.word, sure: 0, box: w.box, p: f.p } : null;
      if (p.mark && !t && p.time.den == 8 && !comp) p.mark.bpm = Math.min(200, Math.round(p.mark.bpm * 1.5 / 2) * 2);
      if (p.mark && !t && p.time.den == 2) p.mark.bpm = Math.round(p.mark.bpm * .6);
      if (p.mark && p.user.unit) p.mark.unit = p.user.unit;
      number(p, S); return p;
    });
    return doc;
  }

  // 성부 : 오선이 가장 많은 단을 본으로 삼고, 오선 수가 다른 단은 묶음 모양과 이름으로 짝을 짓는다
  function lanes(p, S) {
    // 세로선이 두 오선을 잇는지는 단마다 다르게 보일 수 있으니, 같은 모양의 단끼리 많은 쪽을 따른다
    for (const n of new Set(S.map(s => s.st.length))) { const G = S.filter(s => s.st.length == n), V = G.filter(s => !s.guess && !(s.ms.length == 1 && s.ms[0].open)); for (let k = 0; k < n - 1; k++) { const y = V.filter(s => s.link[k]).length, on = V.length ? y * 2 >= V.length : k == n - 2; G.forEach(s => s.link[k] = on); } }
    const big = S.reduce((m, s) => s.st.length > m.st.length ? s : m, S[0]), B = blocks(big), names = B.map(b => { for (const s of S) if (s.st.length == big.st.length) { const n = b.map(k => s.names?.[k]).filter(Boolean).join(' '); if (n) return MARKS.nameOf(n); } return ''; });
    p.groups = B.map((b, g) => ({ name: names[g] || (b.length == 2 ? '피아노' : B.length == 1 && b.length == 1 ? '악보' : ''), n: b.length })); let c = 0; p.groups.forEach(g => { if (!g.name) g.name = '악기 ' + ++c; });
    p.lanes = []; B.forEach((b, g) => b.forEach((k, i) => p.lanes.push({ g, name: b.length == 2 ? i ? '왼손' : '오른손' : b.length > 2 ? `${p.groups[g].name} ${i + 1}` : p.groups[g].name })));
    if (p.user.names) p.user.names.forEach((n, i) => { if (n && p.lanes[i]) p.lanes[i].name = n; });
    p.sample = big.id; p.map = {};
    for (const s of S) {
      const n = s.st.length; if (n == big.st.length) { p.map[s.id] = s.st.map((_, i) => i); continue; }
      const A = blocks(s), I = A.length, J = B.length, C = Array.from({ length: I + 1 }, () => new Float32Array(J + 1).fill(1e6)), F = {}; C[0].fill(0);
      const cost = (a, b) => (a.length == b.length ? 0 : 4) + Math.abs(s.st[a[0]].d / s.d - big.st[b[0]].d / big.d) * 6 + (s.names?.[a[0]] && MARKS.nameOf(s.names[a[0]]) != p.groups[big.link.slice(0, b[0]).filter(l => !l).length].name ? 1 : 0);
      for (let i = 1; i <= I; i++) for (let j = i; j <= J; j++) { const x = C[i - 1][j - 1] + cost(A[i - 1], B[j - 1]), y = C[i][j - 1] + .01; C[i][j] = Math.min(x, y); F[i + ',' + j] = x <= y; }
      const m = Array(n).fill(0); for (let i = I, j = J; i > 0 && j > 0; j--) if (F[i + ',' + j]) { A[i - 1].forEach((k, q) => m[k] = B[j - 1][Math.min(q, B[j - 1].length - 1)]); i--; }
      p.map[s.id] = m;
    }
  }

  // 마디 번호와 길이. 악보에 찍힌 줄머리 번호가 있으면 거기에 맞춘다
  // 줄 머리의 번호들이 서로 앞뒤가 맞으면 믿을 만하다
  const runs = S => { let y = 0, n = 0; for (let i = 1; i < S.length; i++) if (S[i].no != null && S[i - 1].no != null) { n++; if (Math.abs(S[i].no - S[i - 1].no - S[i - 1].ms.length) < 2) y++; } return n > 0 && y >= n * .6; };
  function number(p, S) {
    const M = []; let T = p.time; S.forEach(s => s.ms.forEach((m, k) => { if (M.length && m.time) T = m.time; M.push({ s: s.id, k, m, T }); })); const n = p.time.num, full = M.length > 2 ? med(M.slice(1).map(q => q.m.z - q.m.c)) : 0;
    const f = M[0], tx = S[0].time && S[0].time.z > f.m.c ? S[0].time.z + S[0].d : f.m.c, w0 = f.m.z - tx; // 첫 마디는 박자표 뒤부터
    let first = 1, C = 0; for (let i = 0; i < S.length; i++) { if (i && S[i].no != null && S[i].no - C >= -3) { first = S[i].no - C; break; } C += S[i].ms.length; }
    if (first > 1 || first < 0) first = first < 0 ? 0 : S[0].no > 1 && S[0].no - 1 < first + 2 ? S[0].no : runs(S) ? first : 1; // 앞 악장에서 번호가 이어지는 곡
    // 여린내기는 곡 전체뿐 아니라 같은 줄의 다른 마디보다도 뚜렷이 좁다(시험 악보에서 0.4배 이하, 온전한 첫 마디는 0.84배 이상). 온음표로 시작해 뒤가 빽빽한 곡을 여린내기로 잘못 보지 않게 한다
    const row = S[0].ms.slice(1).map(q => q.z - q.c), slim = w0 < .45 * full && (row.length < 2 || w0 < .6 * med(row));
    if (S.every((s, i) => !i || s.no == null)) first = M.length > 3 && slim ? 0 : 1;
    if (p.user.pickup != null) first = p.user.pickup > 0 ? 0 : 1;
    p.pickup = first == 0 ? p.user.pickup || Math.max(1, Math.min(n - 1, Math.round(w0 / (full || w0) * n))) : 0;
    let no = first, i = 0;
    S.forEach((s, si) => {
      if (si && s.no != null && Math.abs(s.no - no) < 9) no = s.no; const next = S[si + 1]?.no, c = s.ms.length, extra = next == null ? 0 : c - (next - no); s.doubt = next != null && extra < 0 ? -extra : 0;
      // 번호가 늘지 않는 칸(도돌이표 때문에 둘로 나뉜 마디)은 도돌이줄 바로 뒤의 좁은 칸에서 고른다
      const half = new Set(); if (extra > 0 && extra < 4) s.ms.map((m, k) => k && !(si == 0 && k == 1 && first == 0) ? { k, q: (s.ms[k - 1].end || m.start ? 0 : 1e5) + Math.min(m.z - m.c, s.ms[k - 1].z - s.ms[k - 1].c) } : null).filter(Boolean).sort((a, b) => a.q - b.q).slice(0, extra).forEach(q => half.add(q.k));
      s.ms.forEach((m, k) => { const q = M[i++]; if (k && half.has(k)) no--; q.no = Math.max(0, no); q.half = half.has(k) ? 2 : half.has(k + 1) ? 1 : 0; no++; });
    });
    M.forEach((q, i) => {
      const m = q.m, n = q.T.num; let b = n;
      if (i == 0 && first == 0) b = p.pickup;
      else if (q.half == 1 && m.end) b = p.pickup ? n - p.pickup : split(m, M[i + 1]?.m, n);
      else if (q.half == 2 && !m.v) { const b0 = M[i - 1].b; b = b0 < n ? n - b0 : n; }
      else if (q.half == 1) b = split(m, M[i + 1]?.m, n);
      q.b = m.beats || b; q.auto = b; q.i = i; q.full = m.z - m.c;
    });
    voltas(M); p.M = M; p.count = M.length;
  }
  const split = (m, o, n) => { if (!o) return n; const a = m.z - m.c, b = o.z - o.c; return Math.max(1, Math.min(n - 1, Math.round(n * a / (a + b)))); };

  // 1번·2번 괄호에 번호를 붙인다. 괄호가 다음 줄로 이어지면 도돌이줄까지가 1번이다
  function voltas(M) {
    let last = 0; M.forEach(q => q.v = q.m.volta ?? 0);
    for (let i = 0; i < M.length; i++) {
      const m = M[i].m; if (m.volta != null || !m.v || M[i].v) { if (!M[i].v) last = 0; continue; }
      const n = last && M[i - 1]?.m.end ? last + 1 : 1; let j = i;
      while (j < M.length && M[j].m.v == m.v && M[j].s == M[i].s) j++; let e = j - 1;
      if (n == 1 && !M.slice(i, j).some(q => q.m.end)) { let k = j; while (k < M.length && k < i + 9 && !M[k - 1].m.end && !(M[k].m.v && M[k].m.v != m.v)) k++; if (M[k - 1]?.m.end) e = k - 1; else { M.slice(i, j).forEach(q => q.v = 0); i = j - 1; last = 0; continue; } }
      for (let k = i; k <= e; k++) M[k].v = n; last = n; i = e;
    }
  }

  // 연주 순서 : 도돌이표와 괄호를 풀어 마디 번호(차례)의 줄로 만든다
  function order(p, from, to, repeats = true, text = []) {
    const M = p.M, out = []; if (!repeats) { for (let i = from; i <= to; i++) if (M[i].v < 2 || !M.slice(from, i).some(q => q.v == 1)) out.push({ i, pass: 1 }); return out.length ? noFirst(M, out) : out; }
    let i = from, rs = from, pass = 1, guard = 0;
    while (i <= to && guard++ < 5000) {
      const q = M[i]; if (q.m.start && rs != i) { rs = i; pass = 1; }
      if (q.v && q.v != pass) { if (q.v < pass || M.slice(i, to + 1).some(r => r.v == pass)) { i++; continue; } }
      if (!q.v && pass > 1 && out.at(-1)?.i == i - 1 && M[i - 1]?.v >= pass) { pass = 1; rs = i; }
      out.push({ i, pass });
      if (q.m.end) { const more = q.v ? M.slice(i + 1, to + 1).some((r, k) => r.v == pass + 1 && k < 12) || q.v >= pass && pass < 2 : pass < 2; if (more) { pass++; i = rs; continue; } pass = 1; rs = i + 1; }
      i++;
    }
    return out;
  }
  // 도돌이표를 무시할 때는 1번 괄호를 건너뛰고 마지막 괄호로 간다
  const noFirst = (M, out) => { const hasTwo = i => { let j = i; while (j < M.length && M[j].v == 1) j++; return M[j]?.v == 2; }; return out.filter(o => !(M[o.i].v == 1 && hasTwo(o.i))).concat().sort((a, b) => a.i - b.i); };

  // D.C.(처음으로)와 Fine(끝)가 글자로 적혀 있으면 순서에 더한다
  function dacapo(doc, p, seq, from, to) {
    const M = p.M, at = (k, x) => { let r = -1; M.forEach((q, i) => { if (q.s == k && q.m.a < x) r = i; }); return r; }; let dc = -1, fine = -1;
    for (const k of p.sys) for (const t of doc.sys[k].text || []) { if (t.k == 'DC') dc = at(k, t.x); if (t.k == 'FINE') fine = at(k, t.x); }
    if (dc < 0 || dc > to || from > 0 || fine < 0) return seq;
    const cut = seq.findLastIndex(o => o.i == dc); if (cut < 0) return seq;
    return seq.slice(0, cut + 1).concat(order(p, from, fine, false).map(o => ({ ...o, pass: 2 })));
  }

  // 순서 → 시간표. 길이는 온음표를 1로 센다
  function timeline(p, seq, mark) {
    let t = 0; const base = mark.unit * mark.bpm; let rate = 1; // rate : 곡 중간에 빠르기가 바뀌면 처음 빠르기에 견준 비율
    const first = p.mark ? p.mark.unit * p.mark.bpm : base;
    return seq.map(o => {
      const q = p.M[o.i]; rate = 1; for (let j = 0; j <= o.i; j++) { const c = p.M[j].m.tempo; if (c) rate = c.unit * c.bpm / first; }
      const r = { ...o, t, len: q.b / q.T.den, rate }; t += r.len; return r;
    });
  }
  const seconds = (tl, mark) => tl.reduce((s, q) => s + q.len / (mark.unit * mark.bpm * q.rate) * 60, 0);
  return { assemble, regroup, order, dacapo, timeline, seconds, boxes, blocks };
})();

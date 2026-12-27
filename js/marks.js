// 악보에 적힌 글자에서 빠르기 표시, 악기 이름, 마디 번호, 제목, 되돌이 지시(D.C.·Fine)를 찾아 각 단에 붙인다.
'use strict';
const MARKS = (() => {
  // 빠르기말 → 대략의 빠르기(♩ 기준). 숫자가 없는 악보에서 처음 값을 정할 때만 쓴다
  const TERMS = [
    [/prestissimo/i, 200], [/presto/i, 176], [/vivacissimo/i, 172], [/vivace|\bvivo\b|lebhaft/i, 152], [/allegretto/i, 112], [/allegro\s+(ma\s+)?non\s+t(roppo|anto)|allegro\s+moderato|m[aä](ß|ss)ig\s+schnell/i, 116], [/allegro|spiritoso|con\s+brio|\bschnell|\bvif\b|anim[eé]/i, 132],
    [/tempo\s+di\s+(valse|walzer|waltz)|\bvalse|\bwaltz/i, 160], [/tempo\s+di\s+(marcia|menuetto|minuetto)|menuet|minuet/i, 116], [/poco\s+moto|con\s+moto/i, 100], [/moderato|mod[eé]r[eé]|m[aä](ß|ss)ig|moderately/i, 104], [/andantino/i, 84], [/andante|gehend|walking/i, 76],
    [/larghetto/i, 63], [/adagietto/i, 70], [/sehr\s+langsam|tr[eè]s\s+lent|grave/i, 44], [/adagio|langsam|slowly/i, 60], [/lento|\blent\b/i, 54], [/largo/i, 48], [/sostenuto|cantabile/i, 72], [/\bfast\b/i, 140], [/\bslow\b/i, 60],
    [/매우\s*빠르게/, 176], [/조금\s*빠르게/, 112], [/보통\s*빠르게/, 104], [/조금\s*느리게/, 76], [/매우\s*느리게|아주\s*느리게/, 48], [/빠르고\s*경쾌/, 132], [/빠르게/, 132], [/느리게/, 60]];
  const NAMES = [[/piano|klavier|clavier|pianoforte|\bpf\b|\bpno\b|피아노/i, '피아노'], [/organ|orgel|오르간/i, '오르간'], [/harp|harfe|arpa/i, '하프'], [/guitar|chitarra|기타/i, '기타'], [/viola\b|bratsche|비올라/i, '비올라'], [/violon?cell|\bcello|\bvc\b|\bvlc|첼로/i, '첼로'], [/contrab|double\s*bass|kontrab/i, '콘트라베이스'], [/violin|violon\b|geige|\bvln?\b|바이올린/i, '바이올린'], [/flute|flauto|fl[oö]te|\bfl\b|플루트|플룻/i, '플루트'], [/clarin|klarin|\bcl\b|클라리넷/i, '클라리넷'], [/oboe|hautbois|\bob\b/i, '오보에'], [/bassoon|fagott|\bfg\b/i, '바순'], [/horn|corno|\bcor\b/i, '호른'], [/trumpet|tromba|trompete/i, '트럼펫'], [/trombone|posaune/i, '트롬본'], [/sax/i, '색소폰'], [/recorder|리코더/i, '리코더'], [/soprano|sopran\b/i, '소프라노'], [/\balto?\b/i, '알토'], [/tenor/i, '테너'], [/\bbass\b|\bbasso\b/i, '베이스'], [/voice|vocal|gesang|singstimme|canto|chant|노래|성악/i, '노래']];
  const MUSIC = /emmentaler|feta|aybabtu|bravura|leland|petaluma|maestro|opus|gonville|gootville|sonata|engraver|musical|mscore|musejazz|leipzig|sebastian|helsinki|inkpen|reprise|chopin|finale|parmesan|november|haydn|profondo|lilyjazz|fughetta|toccata|anastasia/i;
  // 글자로 들어 있는 음표
  const NOTE = { '\u2669': [1 / 4], '\u266a': [1 / 8], '\u{1d15d}': [1], '\u{1d15e}': [1 / 2], '\u{1d15f}': [1 / 4], '\u{1d160}': [1 / 8], '\u{1d161}': [1 / 16], '\ueca2': [1], '\ueca3': [1 / 2], '\ueca5': [1 / 4], '\ueca7': [1 / 8], '\ueca9': [1 / 16], '\ue1d2': [1], '\ue1d3': [1 / 2], '\ue1d5': [1 / 4], '\ue1d7': [1 / 8], '\ue1d9': [1 / 16] };
  const DOTS = /[\uecb7\ue1e7\u{1d16d}]/u;

  // 같은 줄에 나란히 놓인 조각을 한 줄로
  function lines(ws) {
    const out = [], rows = []; for (const w of [...ws].sort((p, q) => p.y - q.y)) { const r = rows.find(r => Math.abs(r[0].y - w.y) < .4 * Math.max(10, Math.min(r[0].h, w.h))); r ? r.push(w) : rows.push([w]); }
    for (const w of rows.flatMap(r => r.sort((p, q) => p.x - q.x))) { const l = out.find(l => Math.abs(l.y - w.y) < .45 * Math.max(10, Math.min(l.h, w.h)) && w.x > l.x1 - 30 && w.x - l.x1 < 2.2 * Math.max(l.h, w.h)); if (l) { l.w.push(w); l.x1 = Math.max(l.x1, w.x + w.w); l.h = Math.max(l.h, w.h); } else out.push({ y: w.y, h: w.h, x: w.x, x1: w.x + w.w, w: [w] }); }
    for (const l of out) { l.w.sort((p, q) => p.x - q.x); let s = '', x = null; for (const w of l.w) { if (x != null && w.x - x > .18 * w.h && !s.endsWith(' ')) s += ' '; s += w.s; x = w.x + w.w; } l.s = s; }
    return out;
  }

  // "=" 왼쪽에 그려진 음표의 종류를 그림으로 알아본다 : 머리가 비었는지, 꼬리가 있는지, 점이 있는지
  function noteAt({ w, h, b }, xe, y, H) {
    const x0 = Math.max(1, Math.round(xe - 2.1 * H)), x1 = Math.round(xe - .08 * H), y0 = Math.max(1, Math.round(y - 1.5 * H)), y1 = Math.min(h - 2, Math.round(y + .5 * H)), px = (x, y) => b[y * w + x];
    let sx = -1, best = 0, sa = 0, sz = 0;
    for (let x = x1; x >= x0; x--) { let run = 0; for (let yy = y0; yy <= y1; yy++) { if (px(x, yy)) { run++; if (run > best + 1) { best = run; sx = x; sz = yy; sa = yy - run + 1; } } else run = 0; } }
    if (sx < 0 || best < .55 * H) return null;
    const hw = Math.round(.42 * H), hy = sz - Math.round(.08 * H); let c = 0, n = 0;
    for (let yy = hy - Math.round(.07 * H); yy <= hy + Math.round(.03 * H); yy++) for (let x = sx - Math.round(.24 * H); x <= sx - Math.round(.12 * H); x++) { n++; c += px(x, yy); }
    let flag = 0; for (let yy = sa; yy < sa + best * .62; yy++) { let q = 0; for (let x = sx + 4; x < Math.min(x1, sx + .5 * H); x++) q += px(x, yy); if (q) flag++; }
    // 점은 머리 높이에 홀로 떨어져 있다(꼬리의 끝과 헷갈리지 않게 위아래가 비었는지 본다)
    let dot = 0; for (let x = sx + Math.round(.1 * H); x < Math.min(x1, sx + .75 * H); x++) { let a = Math.round(hy - .1 * H), z = Math.round(hy + .06 * H), q = 0; for (let yy = a; yy <= z; yy++) q += px(x, yy); let o = 0; for (let yy = Math.round(hy - .55 * H); yy < hy - .18 * H; yy++) o += px(x, yy); if (q >= 2 && !o) dot++; }
    const left = (() => { let q = 0; for (let x = sx - hw; x < sx - 3; x++) for (let yy = hy - 4; yy < hy + 3; yy++) q += px(x, yy); return q; })(); if (left < 8) return null;
    const half = c / n < .5; return { unit: half ? 1 / 2 : flag > best * .3 ? 1 / 8 : 1 / 4, dot: dot >= .06 * H && dot < .3 * H ? 1 : 0 };
  }

  // sys에 { no, names, tempo:[{x,unit,dot,bpm,word,box}], term, text:[…] } 를 붙인다
  function attach(words, sys, im) {
    const plain = words.filter(w => !MUSIC.test(w.font)), ls = lines(plain);
    sys.forEach((s, i) => {
      const f = s.st[0], l = s.st.at(-1), top = f.at(s.x0), bot = l.at(s.x0) + 4 * l.d, d = s.d, prev = sys[i - 1], roof = prev && prev.st.at(-1).at(prev.x0) < top - 4 * d ? prev.st.at(-1).at(prev.x0) + 4.5 * d : Math.max(0, top - 16 * d);
      s.no = null; const nums = plain.filter(w => /^[(\[]?\d{1,3}[)\]]?$/.test(w.s.trim()) && w.x > s.x0 - 4 * d && w.x < s.head - .4 * d && w.y < top + .6 * d && w.y > Math.max(roof, top - 6 * d) && w.h < 3 * d).sort((p, q) => q.y - p.y); if (nums.length) { const w = nums[0]; s.no = +w.s.replace(/\D/g, ''); s.nobox = [w.x - 4, w.y - 1.25 * w.h, w.x + w.w + 5, w.y + .4 * w.h].map(Math.round); }
      s.names = s.st.map(() => ''); for (const q of lines(plain.filter(w => w.x + w.w < s.x0 + .4 * d && w.y > top - d && w.y < bot + d && !/^\d+$/.test(w.s.trim())))) { let k = 0, e = 1e9; s.st.forEach((t, j) => { const g = Math.abs(q.y - .3 * q.h - t.at(s.x0) - 2 * t.d); if (g < e) { e = g; k = j; } }); s.names[k] = (s.names[k] + ' ' + q.s).trim(); }
      s.wipe = plain.filter(w => w.x < s.x0 && w.x + w.w > s.xa && w.x + w.w < s.x0 + .8 * d && w.y > top - d && w.y < bot + d && /\p{L}/u.test(w.s)).map(w => [w.x - 2, w.y - 1.1 * w.h, Math.min(s.x0 - 1.5, w.x + w.w + 3), w.y + .4 * w.h].map(Math.round));
      s.tempo = []; s.term = null; s.text = [];
      for (const q of ls) {
        if (q.y < roof || q.y > top + .5 * d || q.x > s.x1) continue;
        const m = /=\s*(?:ca?\.?|circa|약)?\s*(\d{2,3})(?!\d)/i.exec(q.s);
        if (m && +m[1] >= 20 && +m[1] <= 400) {
          const e = q.w.find(w => w.s.includes('=')), xe = e.x + e.w * e.s.indexOf('=') / e.s.length, pre = words.filter(w => Math.abs(w.y - q.y) < q.h && w.x < xe + 2 && w.x > xe - 4 * q.h).map(w => w.s).join('') + e.s.split('=')[0];
          let u = null; for (const c of pre) if (NOTE[c]) u = { unit: NOTE[c][0], dot: 0 }; if (u && DOTS.test(pre)) u.dot = 1;
          if (!u && im) u = noteAt(im, xe, q.y, q.h);
          s.tempo.push({ x: Math.round(q.x), unit: u ? u.unit : 1 / 4, dot: u ? u.dot : 0, sure: !!u, bpm: +m[1], word: clean(q.s.split('=')[0]), box: [q.x - 6, q.y - 1.6 * q.h, q.x1 + 6, q.y + .6 * q.h].map(Math.round) });
        } else for (const [re, bpm] of TERMS) if (re.test(q.s) && q.s.length < 60 && q.h < 4.2 * d) { if (!s.term || q.x < s.term.x) s.term = { x: Math.round(q.x), word: clean(q.s), bpm, box: [q.x - 6, q.y - 1.2 * q.h, q.x1 + 6, q.y + .5 * q.h].map(Math.round) }; break; }
      }
      if (im) trim(im, s, i, ls.filter(q => q.y < top - 2.5 * d && q.y > (prev ? roof : 0) && /[\p{L}]{2}/u.test(q.s)), top);
      const under = sys[i + 1] ? sys[i + 1].st[0].at(sys[i + 1].x0) - 1 * d : bot + 10 * d;
      for (const q of ls) if (q.y > roof && q.y < under && q.x > s.x0 - d) { const t = q.s; if (/D\.?\s*C\.?\b|da\s*capo/i.test(t)) s.text.push({ k: 'DC', fine: /fine/i.test(t), coda: /coda/i.test(t), x: q.x1 }); else if (/D\.?\s*S\.?\b|dal\s*segno/i.test(t) && /D\.?\s*S\.|segno/i.test(t)) s.text.push({ k: 'DS', fine: /fine/i.test(t), x: q.x1 }); else if (/^\W*fine\W*$/i.test(t)) s.text.push({ k: 'FINE', x: q.x1 }); }
    });
    // 제목 : 첫 단 위의 가장 큰 글씨
    const s0 = sys[0]; let title = ''; if (s0) { const up = ls.filter(q => q.y < s0.st[0].at(s0.x0) - 2 * s0.d && /[\p{L}]{2}/u.test(q.s)).sort((p, q) => q.h - p.h || p.y - q.y); if (up[0] && up[0].h > 2.4 * s0.d) title = up[0].s.trim().replace(/\s+/g, ' ').slice(0, 60); }
    return { title };
  }
  // 첫 단 위의 제목과 작곡가 이름은 연주할 때 필요 없으므로 단의 위쪽 경계를 그 아래로 내린다
  function trim(im, s, i, up, top) {
    const d = s.d, box = [...s.tempo, ...(s.term ? [s.term] : [])].map(t => t.box), mine = q => box.some(b => q.x + 6 > b[0] - 1 && q.x < b[2] && q.y > b[1] && q.y < b[3] + 1), big = up.some(q => q.h > 2.6 * d && !mine(q)); if (i && !big) return;
    const roof = box.length ? Math.min(...box.map(b => b[1])) : top - 5 * d, off = up.filter(q => !mine(q) && (q.h > 2.6 * d || q.y < roof + .3 * d || q.x1 > s.x1 - 3 * d && q.y < top - 3 * d)); if (!off.length) return;
    const n = Math.ceil((s.xz - s.xa) / OMR.STEP) + 1, c = s.cut[0], line = c.length == 1 ? Array(n).fill(c[0]) : c.slice(); for (const q of off) for (let k = Math.max(0, Math.floor((q.x - d - s.xa) / OMR.STEP)); k < line.length && s.xa + k * OMR.STEP < q.x1 + d; k++) line[k] = Math.max(line[k], Math.min(top - .6 * d, q.y + .4 * q.h)); s.cut[0] = line; OMR.spans(im, s);
  }
  const clean = s => s.replace(/[^\p{L}\p{N}\s.,'’-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  const nameOf = raw => { if (!raw) return ''; const n = NAMES.find(([re]) => re.test(raw)); if (!n) return raw.slice(0, 20); const num = /(?:^|\s)(I{1,3}|[1-4])\.?$/.exec(raw.trim()); return n[1] + (num ? ' ' + ({ I: 1, II: 2, III: 3 }[num[1]] || num[1]) : ''); };
  // 음표 글꼴의 숫자로 적힌 박자표(글자 정보가 있는 PDF)
  function timeText(words, s, xa, xz) {
    const f = s.st[0], d = f.d, t = f.at(s.x0), dig = w => { let r = ''; for (const c of w.s.trim()) { const k = c.codePointAt(0); if (k >= 0xe080 && k <= 0xe089) r += k - 0xe080; else if (/\d/.test(c)) r += c; else return null; } return r || null; };
    const near = words.filter(w => (MUSIC.test(w.font) || /[\ue080-\ue089]/.test(w.s)) && w.x > xa && w.x < xz && w.y > t - .5 * d && w.y < t + 4.8 * d && dig(w)).map(w => ({ x: w.x, y: w.y, n: dig(w) }));
    const row = []; for (const w of near.sort((p, q) => p.x - q.x)) { const r = row.find(r => Math.abs(r.y - w.y) < .3 * d && w.x - r.z < 2.2 * d); if (r) { r.n += w.n; r.z = w.x; } else row.push({ ...w, z: w.x }); }
    for (const a of row) for (const b of row) if (Math.abs(b.y - a.y - 2 * d) < .5 * d && Math.abs((a.x + a.z - b.x - b.z) / 2) < 1.3 * d && +a.n > 0 && +a.n < 25 && [1, 2, 4, 8, 16, 32].includes(+b.n)) return { num: +a.n, den: +b.n, s: 1, sym: '' };
    return null;
  }
  return { attach, nameOf, timeText, noteAt, lines, TERMS };
})();

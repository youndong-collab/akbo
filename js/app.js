// 처음 화면, 파일 읽기, 화면 사이의 이동
'use strict';
const APP = (() => {
  let pdf = null, pdfId = '', urls = [], stopped = false, busy = false;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || navigator.platform == 'MacIntel' && navigator.maxTouchPoints > 1, android = /Android/.test(navigator.userAgent);
  // 저장해 둔 쪽 그림. 손잡이가 끊겨 안 열리면 저장소에서 새로 꺼낸다
  const picture = u => new Promise((ok, no) => { const im = new Image(), t = setTimeout(() => no(Error('쪽 그림이 열리지 않습니다')), 4000); im.onload = () => { clearTimeout(t); ok(im); }; im.onerror = () => { clearTimeout(t); no(Error('쪽 그림이 열리지 않습니다')); }; im.src = u; });
  let asking = null; const again = () => asking ||= (async () => { const b = SETUP.book, n = await STORE.book(b.id); if (n?.shots && SETUP.book == b) { const old = urls; b.shots = n.shots; urls = n.shots.map(s => URL.createObjectURL(s)); SETUP.pictures(urls); setTimeout(() => old.forEach(u => URL.revokeObjectURL(u)), 5000); } return urls; })().finally(() => setTimeout(() => asking = null, 3000));
  const shot = async p => { try { return await picture(urls[p]); } catch { return picture((await again())[p]); } };
  // 파일의 처음과 끝이 정말 읽히는가
  const reads = async f => { try { await Promise.race([Promise.all([f.slice(0, 16).arrayBuffer(), f.slice(-16).arrayBuffer()]), new Promise((_, no) => setTimeout(() => no(Error('늦음')), 4000))]); return true; } catch { return false; } };
  const drop = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };

  async function shelf() {
    let L = []; try { L = await STORE.list(); } catch { } $('shelf').hidden = !L.length;
    $('books').replaceChildren(...L.map(b => el('li', {}, (() => { const o = el('button', { className: 'open', onclick: () => reopen(b.id) }, el('img', { src: b.thumb || '', alt: '' }), el('span', {}, el('b', { textContent: b.name }), el('small', { textContent: `${b.pages}쪽 · ${b.measures}마디` }))); return o; })(), el('button', { className: 'del', textContent: '지우기', ariaLabel: b.name + ' 지우기', onclick: async () => { const y = await UI.ask({ title: '이 악보를 지울까요?', text: `「${b.name}」을 최근 악보에서 지웁니다. 원래 PDF 파일은 그대로 남습니다.`, acts: [[null, '그대로 두기', 'ghost'], [1, '지우기', 'red']] }); if (y) { await STORE.remove(b.id); shelf(); } } }))));
  }

  const askPw = again => UI.ask({ title: '비밀번호가 걸린 PDF입니다', text: again ? '비밀번호가 맞지 않습니다. 다시 넣어 주세요.' : '파일을 열 비밀번호를 넣어 주세요.', body: el('input', { type: 'password', id: 'pw', autocomplete: 'off' }), acts: [[null, '그만두기', 'ghost'], [() => $('pw').value, '열기']] });

  // again : 전에 읽은 책을 새 방법으로 다시 읽을 때 그 책
  async function pick(file, again) {
    if (!file || busy) return; busy = true; stopped = false; const name = again ? again.name : file.name.replace(/\.pdf$/i, '').normalize('NFC');
    try {
      if (!again && file.size > 1e9) throw Error('파일이 너무 큽니다(1GB 넘음). PDF를 몇 개로 나누어 불러와 주세요.'); file = await solid(file); const id = again ? again.id : await STORE.key(file), was = again ? null : await STORE.book(id).catch(() => null); if (was) { busy = false; return reopen(id); }
      $('rdname').textContent = name; $('rdmsg').textContent = '악보를 여는 중입니다'; $('rdpage').replaceChildren(); $('rdbar').style.width = '0'; UI.show('reading'); WAKE.on(); let sys = 0, bars = 0; const cv = el('canvas');
      const r = await READ.run(file, name, {
        ask: askPw, stop: () => stopped, onPage: async ({ n, of, canvas, page }) => {
          sys += page.sys.length; bars += page.sys.reduce((s, q) => s + q.ms.length, 0); cv.width = canvas.width; cv.height = canvas.height; cv.getContext('2d').drawImage(canvas, 0, 0); const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', `0 0 ${page.w} ${page.h}`);
          svg.innerHTML = page.sys.map(s => s.ms.map((m, k) => `<rect x="${m.a}" y="${OMR.topAt(s.st[0], m.a)}" width="${m.z - m.a - 5}" height="${OMR.topAt(s.st.at(-1), m.a) + 4 * s.d - OMR.topAt(s.st[0], m.a)}" fill="#ffe03d" fill-opacity="${k % 2 ? .3 : .6}"/>`).join('')).join(''); svg.style.mixBlendMode = 'multiply'; if (cv.isConnected) cv.nextSibling.replaceWith(svg); else $('rdpage').replaceChildren(cv, svg); $('rdbar').style.width = n / of * 100 + '%'; $('rdmsg').textContent = `${of}쪽 가운데 ${n}쪽 · 마디 ${bars}개를 찾았습니다`; await new Promise(r => setTimeout(r, of > 6 ? 30 : 160));
        }
      });
      if (stopped) throw new DOMException('멈춤', 'AbortError');
      if (!r.doc.sys.length) { await UI.ask({ title: '오선을 찾지 못했습니다', text: '이 PDF에서는 다섯 줄로 된 오선이 보이지 않습니다. 사진이 너무 흐리거나, 가사·코드만 있는 악보일 수 있습니다. 더 또렷한 PDF로 다시 해 보세요.', acts: [[1, '알겠습니다']] }); r.pdf.destroy(); return home(); }
      const book = { id, name, rv: READ.VER, doc: r.doc, set: again ? carry(again, r.doc) : {}, last: again?.last || 0, shots: r.shots, at: Date.now(), pages: r.doc.pages.length, measures: r.doc.pieces.reduce((s, p) => s + p.M.length, 0), thumb: await thumb(r.shots[r.doc.sys[0].p]) };
      try { await STORE.add(book, again ? null : file); navigator.storage?.persist?.(); const kept = await STORE.file(id); if (kept?.size == file.size && await reads(kept)) { r.pdf.swap(kept); r.pdf.source = () => STORE.file(id); } } catch { UI.toast('저장 공간이 모자라 최근 악보에 남기지 못했습니다. 연주는 할 수 있습니다.', 4000); }
      if (pdf) pdf.destroy(); pdf = r.pdf; pdfId = id; enter(book); if (r.lost.length) UI.ask({ title: '읽지 못한 쪽이 있습니다', text: `${r.lost.join(', ')}쪽은 그림이 너무 크거나 상해서 건너뛰었습니다. 나머지는 그대로 쓸 수 있습니다.`, acts: [[1, '알겠습니다']] });
    } catch (e) { if (e.name == 'AbortError' || /destroy|Worker was/i.test(e.message || '')) return home(); console.error(e); await UI.ask({ title: '악보를 열지 못했습니다', text: plain(e), acts: [[1, '알겠습니다']] }); home(); } finally { busy = false; WAKE.off(); $('rdpage').querySelectorAll('canvas').forEach(c => c.width = c.height = 0); $('file').value = ''; }
  }
  // 오류를 읽을 수 있는 말로 바꾼다
  function plain(e) {
    const t = e?.message || String(e); if (e?.name == 'InvalidPDFException') return 'PDF 파일이 아니거나 파일이 상했습니다.'; if (/[가-힣]/.test(t)) return t;
    if (/NotReadable|NotFound/.test(e?.name)) return '파일을 끝까지 읽지 못했습니다. 아이클라우드나 드라이브에서 기기로 내려받은 뒤 다시 골라 주세요.';
    if (e?.name == 'RangeError' || /memory|alloc|null|canvas/i.test(t)) return `이 기기의 메모리가 모자랍니다. 다른 앱과 탭을 닫고 다시 해 보거나, PDF를 나누어 불러와 주세요. (${t})`; return `알 수 없는 문제가 생겼습니다. (${t})`;
  }
  // 드라이브 앱이 건네준 파일 가운데 중간부터 읽지 못하는 것은 통째로 받아 둔다
  const solid = async f => { try { for (const a of [f.size >> 1, Math.max(0, f.size - 16)]) await f.slice(a, a + 16).arrayBuffer(); return f; } catch { return new Blob([await f.arrayBuffer()]); } };
  const thumb = b => new Promise(r => { const im = new Image(), u = URL.createObjectURL(b); im.onload = () => { const c = el('canvas', { width: 156, height: 204 }); c.getContext('2d').drawImage(im, 0, 0, im.width, im.width * 204 / 156, 0, 0, 156, 204); URL.revokeObjectURL(u); r(c.toDataURL('image/jpeg', .7)); }; im.onerror = () => r(''); im.src = u; });
  // 다시 읽을 때 이어 쓸 설정 : 성부와 내가 정한 빠르기. 마디 자리는 달라졌을 수 있어 버린다
  const carry = (old, doc) => Object.fromEntries(doc.pieces.map((p, i) => { const c = old.set?.[i], q = old.doc.pieces[i]; if (!c || q?.lanes.length != p.lanes.length) return [i, {}]; const mine = q.mark || c.bpm != 80; return [i, { sel: c.sel, ...(mine ? { unit: c.unit, bpm: c.bpm, mode: c.mode } : {}) }]; }));
  async function reopen(id) {
    const b = await STORE.book(id); if (!b) return shelf();
    if ((b.rv || 1) < READ.VER) {
      const y = await UI.ask({ title: '이 악보를 다시 읽을까요?', text: '마디선과 박자표를 더 정확하게 찾도록 고쳤습니다. 다시 읽으면 보여 줄 부분과 빠르기는 그대로이고, 골라 둔 마디와 직접 고친 마디는 처음으로 돌아갑니다.', acts: [[2, '그대로 열기', 'ghost'], [1, '다시 읽기']] }); if (!y) return;
      if (y == 1) { const f = await STORE.file(id).catch(() => null); if (f) return pick(f, b); UI.toast('저장해 둔 PDF가 없어 전에 읽은 대로 엽니다.'); } b.rv = READ.VER;
    }
    b.at = Date.now(); STORE.save(b).catch(() => { }); enter(b);
  }
  function enter(book) { drop(); urls = book.shots.map(s => URL.createObjectURL(s)); SETUP.open(book, urls); push('setup'); }

  async function start() {
    Engine.wake(); WAKE.on(); const b = SETUP.book; $('start').disabled = true; try { if (!pdf || pdfId != b.id) { if (pdf) pdf.destroy(); pdf = null; 
        // 저장해 둔 PDF가 안 읽혀도 쪽 그림은 있으므로 연주는 할 수 있게 한다
        try { let f = await STORE.file(b.id); if (f && !await reads(f)) f = await STORE.file(b.id); if (!f) throw Error('저장해 둔 PDF가 없습니다'); pdf = await PDF.open(f, askPw); pdf.source = () => STORE.file(b.id); pdfId = b.id; }
        catch (e) { if (!b.shots?.length || /destroy|abort|password|Worker was/i.test((e.name || '') + e.message)) throw e; console.warn(e); pdf = null; UI.toast('저장해 둔 PDF가 읽히지 않아 조금 흐린 그림으로 보여 드립니다. 악보를 지우고 다시 불러오면 선명해집니다.', 6000); }
      } push('play'); await PLAY.open(pdf, shot); } catch (e) { console.error(e); if (PLAY.live || document.body.dataset.view == 'play') { PLAY.close(); UI.show('setup'); } WAKE.off(); UI.toast(plain(e), 4000); } finally { $('start').disabled = false; }
  }
  function home() { UI.show('home'); shelf(); if (history.state?.v) history.replaceState({ v: 'home' }, ''); }
  // 휴대폰의 뒤로 가기로도 한 화면씩 돌아온다
  const push = v => { if (history.state?.v != v) history.pushState({ v }, ''); };
  function back() { const v = document.body.dataset.view; if ($('dlg').open) { $('dlg').close(); push(v); return; } if (v == 'play') { PLAY.close(); UI.show('setup'); SETUP.redo(); SETUP.seek(); } else if (v == 'setup') { if (document.body.classList.contains('fixing')) { $('fix').click(); push('setup'); return; } SETUP.save(); drop(); home(); } }

  function init() {
    SETUP.init(); PLAY.init(); history.replaceState({ v: 'home' }, ''); addEventListener('popstate', back); $('back').onclick = () => history.back(); $('quit').onclick = () => history.back(); $('start').onclick = start; $('rdstop').onclick = () => { stopped = true; $('rdmsg').textContent = '그만두는 중입니다'; };
    $('file').onchange = e => pick(e.target.files[0]); addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); }); addEventListener('dragleave', () => document.body.classList.remove('drop')); addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); if (document.body.dataset.view == 'home') pick(e.dataTransfer.files[0]); });
    $('pickhint').textContent = ios ? '‘파일’ 앱이 열립니다. iCloud Drive나 ‘나의 iPhone’에 있는 악보를 고르세요.' : android ? '휴대폰의 다운로드 폴더나 구글 드라이브에 있는 악보를 고를 수 있습니다.' : '파일을 이 창으로 끌어다 놓아도 됩니다.';
    const alone = matchMedia('(display-mode:standalone)').matches || navigator.standalone; let prompt = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; }); $('install').hidden = alone || !(ios || android);
    $('install').onclick = async () => { if (prompt) { prompt.prompt(); prompt = null; return; } const li = t => el('li', { textContent: t }); UI.ask({ title: '홈 화면에 추가하기', body: el('ol', {}, ...(ios ? ['사파리에서 이 화면을 엽니다.', '아래(아이패드는 위)의 공유 단추를 누릅니다.', '‘홈 화면에 추가’를 고릅니다.'] : ['크롬 오른쪽 위의 점 세 개를 누릅니다.', '‘홈 화면에 추가’ 또는 ‘앱 설치’를 고릅니다.']).map(li)), acts: [[1, '알겠습니다']] }); };
    shelf(); if ('serviceWorker' in navigator && document.body.dataset.ver) navigator.serviceWorker.register('sw.js').catch(() => { });
  }
  init(); return { pick, home, again };
})();

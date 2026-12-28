// 불러온 악보를 이 기기 안(IndexedDB)에 간직한다. 밖으로 보내지 않는다. 저장 이름은 모두 akbo- 로 시작한다.
'use strict';
const STORE = (() => {
  let db = null;
  const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('akbo-db', 1); r.onupgradeneeded = () => { r.result.createObjectStore('book', { keyPath: 'id' }); r.result.createObjectStore('file', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; });
  const run = async (names, mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(names, mode); let out; const q = fn(t); if (q) q.onsuccess = () => out = q.result; t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error); }); };
  return {
    list: async () => (await run(['book'], 'readonly', t => t.objectStore('book').getAll())).map(({ doc, shots, ...b }) => b).sort((a, b) => b.at - a.at),
    // 쪽 그림(shots)은 따로 두어, 설정만 바뀔 때 수백 쪽 그림을 다시 쓰지 않게 한다. 예전에 함께 저장한 책은 다음 저장 때 나뉜다
    book: async id => { const b = await run(['book'], 'readonly', t => t.objectStore('book').get(id)); if (b && !b.shots) b.shots = (await run(['file'], 'readonly', t => t.objectStore('file').get(id + ':shots')))?.shots; else if (b) b.joined = true; return b?.shots ? b : undefined; },
    file: async id => { const f = await run(['file'], 'readonly', t => t.objectStore('file').get(id)), b = f?.blob || f?.bytes; return b && (b instanceof Blob ? b : new Blob([b])); },
    // blob이 없으면(이미 저장해 둔 PDF를 다시 읽었을 때) PDF는 건드리지 않는다
    add: async (book, blob) => { const put = f => run(['book', 'file'], 'readwrite', t => { const { shots, ...b } = book; t.objectStore('book').put(b); t.objectStore('file').put({ id: book.id + ':shots', shots }); if (f) t.objectStore('file').put({ id: book.id, ...f }); }); if (!blob) return put(); try { await put({ blob }); } catch (e) { if (blob.size > 6e7) throw e; await put({ bytes: await blob.arrayBuffer() }); } },
    save: book => run(['book', 'file'], 'readwrite', t => { const { shots, joined, ...b } = book; t.objectStore('book').put(b); if (joined) { t.objectStore('file').put({ id: book.id + ':shots', shots }); delete book.joined; } }),
    remove: id => run(['book', 'file'], 'readwrite', t => { t.objectStore('book').delete(id); t.objectStore('file').delete(id); t.objectStore('file').delete(id + ':shots'); }),
    // 같은 파일을 다시 고르면 새로 읽지 않도록 내용으로 이름을 짓는다
    // 큰 파일은 처음·끝과 고르게 뽑은 조각으로만 짓는다(통째로 올리면 메모리가 모자란다)
    key: async file => { let bytes; const N = file.size; if (N <= 3e7) bytes = await file.arrayBuffer(); else { const at = Array.from({ length: 64 }, (_, i) => Math.round((N - 65536) * i / 63)); bytes = await new Blob([...at.map(a => file.slice(a, a + 65536)), 'akbo' + N]).arrayBuffer(); }
      if (crypto.subtle) { const h = await crypto.subtle.digest('SHA-256', bytes); return [...new Uint8Array(h)].slice(0, 12).map(v => v.toString(16).padStart(2, '0')).join(''); } let a = 5381, b = 52711; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i++) { a = a * 33 ^ u[i]; b = b * 31 + u[i] | 0; } return (a >>> 0).toString(16) + (b >>> 0).toString(16) + u.length; },
    prefs: () => { try { return JSON.parse(localStorage.getItem('akbo-prefs')) || {}; } catch { return {}; } },
    setPrefs: p => { try { localStorage.setItem('akbo-prefs', JSON.stringify(p)); } catch { } }
  };
})();

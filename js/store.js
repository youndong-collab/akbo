// 불러온 악보를 이 기기 안(IndexedDB)에 간직한다. 밖으로 보내지 않는다. 저장 이름은 모두 akbo- 로 시작한다.
'use strict';
const STORE = (() => {
  let db = null;
  const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('akbo-db', 1); r.onupgradeneeded = () => { r.result.createObjectStore('book', { keyPath: 'id' }); r.result.createObjectStore('file', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; });
  const run = async (names, mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(names, mode); let out; const q = fn(t); if (q) q.onsuccess = () => out = q.result; t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error); }); };
  return {
    list: async () => (await run(['book'], 'readonly', t => t.objectStore('book').getAll())).map(({ doc, shots, ...b }) => b).sort((a, b) => b.at - a.at),
    book: id => run(['book'], 'readonly', t => t.objectStore('book').get(id)),
    file: async id => (await run(['file'], 'readonly', t => t.objectStore('file').get(id)))?.bytes,
    add: (book, bytes) => run(['book', 'file'], 'readwrite', t => { t.objectStore('book').put(book); t.objectStore('file').put({ id: book.id, bytes }); }),
    save: book => run(['book'], 'readwrite', t => { t.objectStore('book').put(book); }),
    remove: id => run(['book', 'file'], 'readwrite', t => { t.objectStore('book').delete(id); t.objectStore('file').delete(id); }),
    // 같은 파일을 다시 고르면 새로 읽지 않도록 내용으로 이름을 짓는다
    key: async bytes => { if (crypto.subtle) { const h = await crypto.subtle.digest('SHA-256', bytes); return [...new Uint8Array(h)].slice(0, 12).map(v => v.toString(16).padStart(2, '0')).join(''); } let a = 5381, b = 52711; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i++) { a = a * 33 ^ u[i]; b = b * 31 + u[i] | 0; } return (a >>> 0).toString(16) + (b >>> 0).toString(16) + u.length; },
    prefs: () => { try { return JSON.parse(localStorage.getItem('akbo-prefs')) || {}; } catch { return {}; } },
    setPrefs: p => { try { localStorage.setItem('akbo-prefs', JSON.stringify(p)); } catch { } }
  };
})();

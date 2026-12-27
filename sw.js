// 인터넷이 없어도 열리도록 앱 파일을 기기에 담아 둔다. VER 와 CORE 는 배포할 때 자동으로 채운다
'use strict';
const VER = 'akbo-0bb8a4ac08', CORE = ['./', 'style.css?v=d2dfcd67da', 'js/omr.js?v=ee27171b8a', 'js/pdf.js?v=46a6583241', 'js/sign.js?v=dae2fa9f07', 'js/digits.js?v=025c0dc672', 'js/marks.js?v=eceac10dcb', 'js/score.js?v=4da114a25d', 'js/read.js?v=42c4f261a0', 'js/store.js?v=a53ebd975c', 'js/view.js?v=04fab57392', 'js/engine.js?v=e27984f7a2', 'js/ui.js?v=02aaac624d', 'js/silence.js?v=60788daa9c', 'js/wake.js?v=796232ce22', 'js/setup.js?v=f04ac1e5b1', 'js/fix.js?v=644b458758', 'js/play.js?v=a810f51ed8', 'js/app.js?v=0f06f5340d', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-mask.png', 'lib/pdfjs/pdf.min.js?v=246b088f41', 'lib/pdfjs/pdf.worker.min.js?v=00b807c4e4', 'lib/pdfjs/iccs/CGATS001Compat-v2-micro.icc', 'lib/pdfjs/standard_fonts/FoxitDingbats.pfb', 'lib/pdfjs/standard_fonts/FoxitFixed.pfb', 'lib/pdfjs/standard_fonts/FoxitFixedBold.pfb', 'lib/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb', 'lib/pdfjs/standard_fonts/FoxitFixedItalic.pfb', 'lib/pdfjs/standard_fonts/FoxitSerif.pfb', 'lib/pdfjs/standard_fonts/FoxitSerifBold.pfb', 'lib/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb', 'lib/pdfjs/standard_fonts/FoxitSerifItalic.pfb', 'lib/pdfjs/standard_fonts/FoxitSymbol.pfb', 'lib/pdfjs/standard_fonts/LiberationSans-Bold.ttf', 'lib/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf', 'lib/pdfjs/standard_fonts/LiberationSans-Italic.ttf', 'lib/pdfjs/standard_fonts/LiberationSans-Regular.ttf', 'lib/pdfjs/wasm/jbig2.wasm', 'lib/pdfjs/wasm/openjpeg.wasm', 'lib/pdfjs/wasm/openjpeg_nowasm_fallback.js', 'lib/pdfjs/wasm/qcms_bg.wasm'];
self.addEventListener('install', e => e.waitUntil((async () => { 
  const c = await caches.open(VER), todo = [...CORE];
  const take = async () => { for (let u; (u = todo.shift());) { const old = u.startsWith('lib/') && await caches.match(u); if (old) await c.put(u, old); else await c.add(new Request(u, { cache: 'reload' })); } }; // 글꼴 같은 부품은 바뀌지 않으므로 전에 받아 둔 것을 옮겨 쓴다(고칠 수 있는 부품에는 ?v= 가 붙어 있어 바뀌면 새로 받는다)
  await Promise.all([take(), take(), take(), take()]); await self.skipWaiting();
})()));
// 같은 주소를 쓰는 다른 앱의 저장소는 건드리지 않는다
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('akbo-') && k != VER) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method != 'GET' || u.origin != location.origin || !u.pathname.startsWith(new URL('./', location.href).pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(VER), hit = await c.match(r.mode == 'navigate' ? './' : r, { ignoreSearch: r.mode == 'navigate' }); if (hit) return hit;
    const g = await fetch(r); if (g.ok && g.status == 200) c.put(r, g.clone()).catch(() => { }); return g;
  })());
});

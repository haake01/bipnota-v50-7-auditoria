const CACHE = 'bipnota-v50.7-SC'; // release de auditoria publicado; nao comercial
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'app.js','build-config.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png', 'qrcode.min.js', 'jsQR.min.js', 'LICENSE-jsQR.txt'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ARQUIVOS.map((u)=>fetch(u,{cache:'reload'}).then((r)=>{ if(r&&r.ok) return c.put(u,r); }).catch(()=>{})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Apaga SO caches antigos de arquivos; localStorage/IndexedDB
  // (compras, pendentes, fotos) nunca sao tocados aqui.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('bipnota-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// v37 Web Share Target: recebe Compartilhar -> BipNota vindo da
// pagina da DANFE na Secretaria da Fazenda (texto e/ou print),
// guarda em IndexedDB e volta para o app totalizar. Sem servidor.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/compartilhar')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData();
        const dados = { title: fd.get('title') || '', text: fd.get('text') || '',
          url: fd.get('url') || '', file: fd.get('file') || null, em: Date.now() };
        const db = await new Promise((res, rej) => {
          const r = indexedDB.open('bipnota-share', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('inbox');
          r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
        });
        await new Promise((res, rej) => {
          const tx = db.transaction('inbox', 'readwrite');
          tx.objectStore('inbox').put(dados, 'ultimo');
          tx.oncomplete = res; tx.onerror = () => rej(tx.error);
        });
      } catch (err) {}
      return Response.redirect(new URL('./index.html?compartilhado=1', self.location.href).href, 303);
    })());
  }
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // OCR/licença: rede direta
  // Abertura rápida: entrega do cache na hora e atualiza em segundo plano
  // (stale-while-revalidate). A versão nova entra na abertura seguinte;
  // troca de versão do SW continua forçando atualização imediata.
  // v38: rede primeiro para HTML/JS/CSS (atualização entra na hora,
  // sem prender o aparelho na versão velha); cache só de reserva.
  const critico = e.request.mode === 'navigate' || /\.(?:html|js|css|webmanifest)(?:\?|$)/.test(url.pathname + url.search);
  e.respondWith(
    // v50.7-SC AUDITORIA: app.js?v=42 nao casa com precache app.js; sem
    // ignoreSearch o offline devolvia index.html no lugar do JS.
    caches.match(e.request,{ignoreSearch:true}).then((hit) => {
      // ATLAS: critico = network-first com cache:'reload' (nao mistura
      // versao velha); offline cai para o cache desta versao.
      const pedidoRede = critico
        ? (e.request.mode==='navigate' ? fetch(e.request.url,{cache:'reload',credentials:'same-origin'}) : fetch(e.request,{cache:'reload'}))
        : fetch(e.request);
      const rede = pedidoRede.then((resp) => {
        if (resp && resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copia));
        }
        return resp;
      }).catch(() => hit || (e.request.mode === 'navigate' ? caches.match('index.html') : new Response('offline', {status: 504})));
      return critico ? rede : (hit || rede);
    })
  );
});

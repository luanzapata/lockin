// Service worker do lockin (decisão 105): deixa o app instalável e abre as telas mesmo sem internet.
// Estratégia "rede primeiro": quando há conexão, sempre pega a versão nova (as atualizações aparecem ao reabrir);
// sem conexão, usa a última cópia guardada. As operações /api nunca são guardadas (os números vêm sempre na hora).
// No celular (decisão 106), as fotos ficam no próprio aparelho: o pedido "api/fotos/123" é atendido daqui.
const CACHE = "lockin-telas-v4";
// Na versão do celular, scripts/celular.mjs acrescenta o motor, o SQLite e as tabelas de alimentos (decisão 130).
const TELAS = [
  "./", "index.html", "estilo.css", "app.js", "ui.js", "dia.js", "cadastro.js", "resumos.js", "perfil.js",
  "alimentos.js", "pixel.js", "icone.svg", "marca.svg", "manifest.webmanifest", "icone-192.png", "icone-512.png",
];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(TELAS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()),
  );
});

/** Foto guardada no aparelho (IndexedDB "lockin", loja "fotos"), ou null se não houver (no PC, vem do servidor). */
function fotoDoAparelho(id) {
  return new Promise((ok) => {
    const r = indexedDB.open("lockin", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("dados");
      r.result.createObjectStore("fotos");
    };
    r.onerror = () => ok(null);
    r.onsuccess = () => {
      const banco = r.result;
      try {
        const pedido = banco.transaction("fotos", "readonly").objectStore("fotos").get(id);
        pedido.onsuccess = () => {
          ok(pedido.result ?? null);
          banco.close();
        };
        pedido.onerror = () => {
          ok(null);
          banco.close();
        };
      } catch {
        ok(null);
        banco.close();
      }
    };
  });
}

self.addEventListener("fetch", (ev) => {
  const url = new URL(ev.request.url);
  if (ev.request.method !== "GET" || url.origin !== self.location.origin) return;
  const foto = /\/api\/fotos\/(\d+)$/.exec(url.pathname);
  if (foto) {
    ev.respondWith(
      fotoDoAparelho(Number(foto[1])).then((blob) =>
        blob ? new Response(blob, { headers: { "Content-Type": "image/jpeg" } }) : fetch(ev.request),
      ),
    );
    return;
  }
  if (url.pathname.includes("/api/")) return;
  ev.respondWith(
    fetch(ev.request)
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put(ev.request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(ev.request).then((r) => r ?? caches.match("index.html"))),
  );
});

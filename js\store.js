// Persistence: the working draft, the saved works ("我的角色"), small settings.
// Backends, in order of preference:
//   1. Xiaohongshu mini-tool Storage API (client 9.46+) — JSON strings, 1 MB per key, 10 MB total
//   2. IndexedDB (the neta web page, older mini-tool clients)
//   3. localStorage, 4. memory for this visit only
// Values may contain Blobs; on string-only backends they are stored as data URLs and come back as Blobs.
const DB = 'oc-candy-gift-bag-2', VER = 1;
const STORAGE_MIN_CLIENT_VERSION = 9460;
const MAX_KEY_BYTES = 1000 * 1000;

const miniTool = () => (window.xhs && window.xhs.miniTool) || null;
function timed(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(promise).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
function readBuildVersion(o) { const env = o && o.miniToolEnv; return Number(env && env.buildVersion) || 0; }
async function buildVersion() {
  const sync = readBuildVersion(window.xhs && window.xhs.launchOptions);
  if (sync) return sync;
  const mt = miniTool();
  if (!mt || typeof mt.getLaunchOptions !== 'function') return 0;
  try { return readBuildVersion(await timed(mt.getLaunchOptions(), 1500)); } catch (e) { return 0; }
}

/* ---------- blob <-> data URL for string backends ---------- */
const blobToDataURL = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
function dataURLToBlob(u) {
  const i = u.indexOf(','), meta = u.slice(5, i), bin = atob(u.slice(i + 1));
  const arr = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
  return new Blob([arr], { type: meta.split(';')[0] });
}
async function encode(v) {
  if (typeof Blob !== 'undefined' && v instanceof Blob) return { __blob: await blobToDataURL(v) };
  if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await encode(x)); return o; }
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = await encode(v[k]); return o; }
  return v;
}
function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    if (typeof v.__blob === 'string') return dataURLToBlob(v.__blob);
    const o = {}; for (const k of Object.keys(v)) o[k] = decode(v[k]); return o;
  }
  return v;
}

/* ---------- backends ---------- */
function xhsBackend(mt) {
  return {
    kind: 'xhs',
    async get(k) {
      try { const r = await timed(mt.getStorage({ key: k }), 4000); return r && r.data != null ? decode(JSON.parse(r.data)) : undefined; } catch (e) { return undefined; }
    },
    async set(k, v) {
      const s = JSON.stringify(await encode(v));
      if (s.length > MAX_KEY_BYTES) throw new Error('too big');
      await timed(mt.setStorage({ key: k, data: s }), 6000);
    },
    async del(k) { try { await timed(mt.removeStorage({ key: k }), 4000); } catch (e) { /* already gone */ } },
  };
}
function idbBackend() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('no indexedDB')); return; }
    let req;
    try { req = indexedDB.open(DB, VER); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
    req.onsuccess = () => {
      const d = req.result;
      const tx = (mode, fn) => new Promise((res, rej) => {
        const t = d.transaction('kv', mode), out = fn(t.objectStore('kv'));
        t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
        t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
      });
      resolve({
        kind: 'idb',
        get: (k) => tx('readonly', (s) => s.get(k)),
        set: (k, v) => tx('readwrite', (s) => s.put(v, k)),
        del: (k) => tx('readwrite', (s) => s.delete(k)),
      });
    };
  });
}
function localBackend() {
  localStorage.setItem('__oc_probe', '1'); localStorage.removeItem('__oc_probe');
  const P = 'oc-candy:';
  return {
    kind: 'local',
    async get(k) { try { const s = localStorage.getItem(P + k); return s == null ? undefined : decode(JSON.parse(s)); } catch (e) { return undefined; } },
    async set(k, v) { localStorage.setItem(P + k, JSON.stringify(await encode(v))); },
    async del(k) { localStorage.removeItem(P + k); },
  };
}
function memoryBackend() {
  const m = new Map();
  return { kind: 'memory', get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); } };
}

let bp = null;
function backend() {
  return (bp || (bp = (async () => {
    const mt = miniTool();
    if (mt && ['setStorage', 'getStorage', 'removeStorage'].every((n) => typeof mt[n] === 'function')) {
      const bv = await buildVersion();
      if (bv && Math.floor(bv / 1000) >= STORAGE_MIN_CLIENT_VERSION) {
        try { await timed(mt.getStorage({ key: 'works-index' }), 4000); return xhsBackend(mt); } catch (e) { /* fall through */ }
      }
    }
    try { return await idbBackend(); } catch (e) { /* fall through */ }
    try { return localBackend(); } catch (e) { /* fall through */ }
    return memoryBackend();
  })()));
}

export const store = {
  get: async (k) => (await backend()).get(k),
  set: async (k, v) => (await backend()).set(k, v),
  del: async (k) => (await backend()).del(k),
  kind: async () => (await backend()).kind,
};

/* ---------- saved works ("我的角色") ---------- */
// index: [{ id, name, thumb, savedAt }] (small, drawn in the list); record: { id, name, state, charImg?, thumb, savedAt }
export const MAX_WORKS = 12;
export const works = {
  async list() { const ix = await store.get('works-index'); return Array.isArray(ix) ? ix : []; },
  async get(id) { return store.get('work-' + id); },
  async put(rec) {
    await store.set('work-' + rec.id, rec);
    const ix = (await works.list()).filter((w) => w.id !== rec.id);
    ix.unshift({ id: rec.id, name: rec.name, thumb: rec.thumb, savedAt: rec.savedAt });
    await store.set('works-index', ix);
    return ix;
  },
  async del(id) {
    await store.del('work-' + id);
    await store.del('work-' + id + '-char');
    await store.del('work-' + id + '-bg');
    const ix = (await works.list()).filter((w) => w.id !== id);
    await store.set('works-index', ix);
    return ix;
  },
};

export const toBlob = (canvas, type = 'image/png', q) => new Promise((r) => canvas.toBlob(r, type, q));
export function blobToImage(blob) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(blob), im = new Image();
    im.onload = () => { res(im); };
    im.onerror = rej;
    im.src = u;
  });
}

// Xiaohongshu mini-tool platform bridge (window.xhs.miniTool), per the online container doc (2026-10-30).
// Every call checks that the SDK and method exist, never waits forever, and degrades quietly when
// the page runs outside the container (the neta web page) or on an older client.

const mt = () => (window.xhs && window.xhs.miniTool) || null;
// every platform call settles: a call that never answers resolves to `fallback` after `ms`
function settle(promise, ms, fallback) {
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve(fallback); } }, ms);
    Promise.resolve(promise).then((v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } },
      (e) => { if (!done) { done = true; clearTimeout(t); resolve({ __error: e || {} }); } });
  });
}
const has = (name) => { const m = mt(); return !!m && typeof m[name] === 'function'; };

function readBuildVersion(launchOptions) {
  const env = launchOptions && launchOptions.miniToolEnv;
  return Number(env && env.buildVersion) || 0;
}
let buildVersionPromise = null;
export function getBuildVersion() {
  if (buildVersionPromise) return buildVersionPromise;
  buildVersionPromise = (async () => {
    const xhs = window.xhs;
    const sync = readBuildVersion(xhs && xhs.launchOptions);
    if (sync) return sync;
    if (!has('getLaunchOptions')) return 0;
    try { const r = await settle(mt().getLaunchOptions(), 1500, null); return r && !r.__error ? readBuildVersion(r) : 0; } catch (e) { return 0; }
  })();
  return buildVersionPromise;
}
// 9462004 → 9462 (last three digits are the build serial)
const clientVersion = (bv) => Math.floor(bv / 1000);
async function atLeast(min) {
  const bv = await getBuildVersion();
  return bv > 0 && clientVersion(bv) >= min;
}

export const inXhs = () => !!mt();

/* ---------------- follow author (client 9.51+) ---------------- */
// follow_status: -1 failed, 0 not following, 1 following, 2 is the author
export async function followSupported() {
  if (!has('followAuthor') || !has('getFollowStatus')) return false;
  const bv = await getBuildVersion();
  // unknown version but methods present → let the call decide; known old version → unsupported
  return bv === 0 || clientVersion(bv) >= 9510;
}

export async function getFollowStatus() {
  if (!(await followSupported())) return { supported: false, status: -1 };
  try {
    const r = await settle(mt().getFollowStatus(), 3000, null);
    if (!r || r.__error) return { supported: true, status: -1 };
    return { supported: true, status: typeof r.follow_status === 'number' ? r.follow_status : -1 };
  } catch (e) {
    return { supported: true, status: -1 };
  }
}

// resolves { status, code } — code: 'cancel' (20002), 'limit' (15404), 'busy' (10003), 'error'
export async function followAuthor() {
  if (!(await followSupported())) return { status: -1, code: 'unsupported' };
  const r = await settle(mt().followAuthor(), 60000, { __pending: true });
  if (r && r.__pending) return { status: -1, code: 'timeout' };
  if (r && r.__error) {
    const c = r.__error.errCode;
    return { status: -1, code: c === 20002 ? 'cancel' : c === 15404 ? 'limit' : c === 10003 ? 'busy' : 'error' };
  }
  return { status: typeof r.follow_status === 'number' ? r.follow_status : -1, code: '' };
}

/* ---------------- images: temp file, album, note ---------------- */
async function toFilePath(dataUrl) {
  if (!has('writeTempFile')) return dataUrl;
  try {
    const r = await settle(mt().writeTempFile({ data: dataUrl }), 8000, null);
    return (r && !r.__error && r.filePath) || dataUrl;
  } catch (e) {
    return dataUrl;
  }
}

// resolves 'ok' | 'unsupported' | 'denied' | 'error'
export async function saveToAlbum(dataUrl) {
  if (!has('saveImageToPhotosAlbum')) return 'unsupported';
  // online doc (2026-10-19): saveImageToPhotosAlbum needs client 9.42+
  const bv = await getBuildVersion();
  if (bv > 0 && clientVersion(bv) < 9420) return 'unsupported';
  try {
    const filePath = await toFilePath(dataUrl);
    // a permission sheet may be open: give it time, then just release the button quietly
    const r = await settle(mt().saveImageToPhotosAlbum({ filePath }), 20000, { __pending: true });
    if (r && r.__pending) return 'pending';
    if (r && r.__error) {
      const msg = String((r.__error && r.__error.errMsg) || '');
      return /auth|deny|denied|permission/i.test(msg) ? 'denied' : 'error';
    }
    return 'ok';
  } catch (e) {
    return 'error';
  }
}

// opens the note editor with the photo; resolves 'ok' | 'unsupported' | 'cancel' | 'error'
// share image → local temp file, done ahead of the tap (bridge messages stay small, the tap stays instant)
export async function prepareShareFile(dataUrl) {
  if (!has('writeTempFile')) return null;
  try {
    const r = await settle(mt().writeTempFile({ data: dataUrl }), 6000, null);
    return (r && !r.__error && r.filePath) || null;
  } catch (e) {
    return null;
  }
}

// `media` is a prepared temp-file path, or (fallback) a compact JPEG data URI
export async function shareToNote(media, title, content) {
  if (!has('postNote')) return 'unsupported';
  try {
    const url = media;
    // the note editor is a native page; when it doesn't report back, just release the button
    const r = await settle(mt().postNote({
      title, content, pageType: 'photo_publish',
      mediaInfo: { image_resources: [{ url }] },
    }), 20000, { __pending: true });
    if (r && r.__pending) return 'pending';
    if (r && r.__error) {
      const msg = String((r.__error && r.__error.errMsg) || '');
      return /cancel/i.test(msg) ? 'cancel' : 'error';
    }
    return 'ok';
  } catch (e) {
    return 'error';
  }
}

/* ---------------- haptics (client 9.50+) ---------------- */
let lastBuzz = 0;
export async function buzz(type = 'light') {
  const now = Date.now();
  if (now - lastBuzz < 120 || !has('vibrateShort')) return;
  lastBuzz = now;
  if (!(await atLeast(9500))) return;
  try { await settle(mt().vibrateShort({ type }), 1000, null); } catch (e) { /* no motor / disabled — fine */ }
}

/* ---------------- window info (client 9.49+): keep clear of the native top buttons ---------------- */
// resolves { top, bottom } in CSS px: the band at the top that native buttons / status bar cover,
// and the bottom safe inset. null outside the container.
export async function windowInsets() {
  if (!inXhs()) return null;
  let top = 0, bottom = 0;
  if (has('getWindowInfo') && (await atLeast(9490))) {
    try {
      const r = await settle(mt().getWindowInfo(), 1500, null);
      if (r && !r.__error) {
        const sa = r.safeArea || {};
        top = Math.max(top, Number(sa.top) || 0, Number(r.statusBarHeight) || 0);
        const mb = r.menuButtons || {};
        ['back', 'me', 'share'].forEach((k) => { const b = mb[k]; if (b && b.bottom) top = Math.max(top, Number(b.bottom) + 6); });
        if (sa.bottom && r.windowHeight) bottom = Math.max(0, Number(r.windowHeight) - Number(sa.bottom));
        return { top, bottom, known: true };
      }
    } catch (e) { /* fall through */ }
  }
  return { top: 0, bottom: 0, known: false };   // caller falls back to env(safe-area) + native button height
}

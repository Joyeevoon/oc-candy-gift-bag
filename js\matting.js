// "AI 智能抠图" — web build only (downloads a matting model).
// The mini-tool build swaps this file for matting-mt.js (no network / WASM in that container).
export const aiMattingSupported = true;
export async function removeBackground(blob, onProgress) {
  const mod = await import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm');
  return mod.removeBackground(blob, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
    progress: (k, cur, tot) => { if (tot) onProgress(cur / tot); },
  });
}

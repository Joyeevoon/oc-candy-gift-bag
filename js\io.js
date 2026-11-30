// Saving / sharing the photo — neta web page version.
// The Xiaohongshu mini-tool build swaps this file for io-mt.js (album + note editor; no downloads there).
export const io = {
  kind: 'web',
  saveLabel: '保存图片',
  shareLabel: '分享',
  // nothing to prepare on the web
  prepare() {},
  async save(dataUrl, name) {
    const a = document.createElement('a');
    a.href = dataUrl; a.download = `${name}-糖果袋.png`; a.click();
    return '图片已保存 ✦';
  },
  async share(canvas, name) {
    try {
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      const file = new File([blob], `${name}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return ''; }
      return '这个浏览器不支持直接分享，先保存图片再发出去吧';
    } catch (e) { return ''; }
  },
};

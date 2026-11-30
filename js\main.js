import { Stage, makeThumbs } from './scene.js';
import { BAG_SOLID, BAG_GRAD, BOW, CANDY, CANDY_BY_ID, CARD_COLORS, CARD_FONTS, BG, CHARS, CHAR_BY_ID, FREE_CHARS, bgFor } from './data.js';
import { Cutout, paletteOf, pastel, hexHsl, hslHex, hexA } from './cutout.js';
import { drawBg, drawCard, composePhoto, isDarkBg } from './paint.js';
import { store, works, MAX_WORKS, toBlob, blobToImage } from './store.js';
import { sfx } from './sfx.js';
import { bgm } from './bgm.js';
import { follow } from './follow.js';
import { io } from './io.js';
import { inXhs, windowInsets } from './platform.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const STEPS = ['char', 'bag', 'candy', 'card', 'seal', 'final'];

const DEFAULT = () => ({
  char: 'columbina', autoMatch: true,
  bag: { mode: 'match', id: 'm0', a: '#EBDDFF', b: '#EBDDFF' },
  bow: { id: 'custom', c: '#C3A6F0' },
  items: [], glitter: {},
  card: { on: false, color: 'yellow', text: '', author: '', font: 'Ma Shan Zheng', side: 'right' },
  sealed: false, name: '', bg: { type: 'dots', id: 'dot-columbina' },
});
let S = DEFAULT();
let customChar = null;   // canvas / image of the uploaded OC cut-out
let bgPhoto = null;      // image
let bgBlob = null;       // the same photo, compressed, for saving
const setBgBlob = (b) => { bgBlob = b; };
let editingId = null;    // id of the saved work ("我的角色") being edited, or null
let defaultChar = null;
const presetImgs = {};   // id -> canvas of a preset character, loaded on first use
async function presetImg(id) {
  if (!presetImgs[id]) presetImgs[id] = toCanvas(await loadImg(CHAR_BY_ID[id].src));
  return presetImgs[id];
}
let thumbs = {};
let step = 'char', curCat = 'straw';
let restoring = false;

const stage = new Stage($('#stage'));
// WebGL budget: inside the mini-tool container stay within ~2 MP at DPR ≤ 1.5 (the stage steps down further on its own when frames run slow)
// (DPR up to 2 for sharp character art — the user's feedback on real phones; the pixel cap stays at 2 MP and slow frames step down 2 → 1.5 → 1)
if (inXhs()) { stage.maxDpr = 2; stage.maxPx = 2e6; stage._resize(); }
const cut = new Cutout($('#cutout'));
window.__app = { stage, cut, upload: (f) => uploadChar(f) };

/* ------------------------------------------------------------------ helpers */
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 1900); }
let saveT;
let workT;
function dirty() {
  if (restoring) return;
  clearTimeout(saveT); saveT = setTimeout(saveDraft, 900);
  if (editingId) { clearTimeout(workT); workT = setTimeout(() => saveWork(false, true, true), 2500); }
}
async function saveDraft() {
  S.items = stage.serializeItems();
  S.glitter = { ...stage.glitterKinds };
  S.sealed = stage.sealed;
  const d = JSON.parse(JSON.stringify(S));
  d._work = editingId || null;   // which saved work this bag belongs to
  try { await store.set('draft', d); } catch (e) { console.warn(e); }
}
const loadImg = (src) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = src; });
function swatch(label, bg, on, cls = '') {
  const b = document.createElement('button');
  b.className = 'sw ' + cls + (on ? ' on' : '');
  b.innerHTML = `<i style="background:${bg}"></i><span>${label}</span>`;
  return b;
}
function mark(container, btn) { container.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === btn)); }

/* ------------------------------------------------------------------ motes (floating gold sparkles, like the ref's drifting light) */
(() => {
  const m = $('.motes');
  for (let i = 0; i < 18; i++) {
    const s = document.createElement('i');
    s.style.left = Math.random() * 100 + '%'; s.style.top = 40 + Math.random() * 60 + '%';
    s.style.animationDelay = -Math.random() * 9 + 's'; s.style.animationDuration = 7 + Math.random() * 6 + 's';
    const z = 0.5 + Math.random(); s.style.width = s.style.height = 4 * z + 'px';
    m.appendChild(s);
  }
})();

/* ------------------------------------------------------------------ steps */
function candyTotal() { const c = stage.counts(); return Object.values(c).reduce((a, b) => a + b, 0); }
function goStep(s, quiet) {
  if (s === 'seal' && candyTotal() === 0) { toast('先往袋子里装点糖果，再来系蝴蝶结哦～'); s = 'candy'; }
  if (s === 'final' && !stage.sealed) {
    if (candyTotal() === 0) { toast('先装糖果、系好蝴蝶结，就是成品啦'); s = 'candy'; }
    else { toast('先系上蝴蝶结封口吧'); s = 'seal'; }
  }
  if ((s === 'candy' || s === 'card' || s === 'char') && stage.sealed) { stage.seal(false); toast('蝴蝶结已解开，可以继续装啦'); updateSealBtn(); dirty(); }
  step = s;
  $$('#steps button').forEach((b) => b.classList.toggle('on', b.dataset.step === s));
  $$('.pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === s));
  $('#prevStep').disabled = s === STEPS[0];
  const i = STEPS.indexOf(s);
  const nextLabel = { char: '下一步 · 选袋子 ›', bag: '下一步 · 装糖果 ›', candy: '装好啦 · 写卡片 ›', card: '去系蝴蝶结 ›', seal: stage.sealed ? '完成 · 看成品 ›' : '系好蝴蝶结后继续', final: '' }[s];
  $('#nextStep').textContent = nextLabel;
  $('#nextStep').disabled = s === 'final';
  $('.panel').scrollTop = 0;
  updateLocks();
  if (!quiet) sfx.tap();
}
function updateLocks() {
  const n = candyTotal();
  $('[data-step="seal"]').classList.toggle('locked', n === 0);
  $('[data-step="final"]').classList.toggle('locked', !stage.sealed);
}
$$('#steps button').forEach((b) => (b.onclick = () => goStep(b.dataset.step)));
$('#prevStep').onclick = () => goStep(STEPS[Math.max(0, STEPS.indexOf(step) - 1)]);
$('#nextStep').onclick = () => {
  if (step === 'seal' && !stage.sealed) { doSeal(true); return; }
  goStep(STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(step) + 1)]);
};

/* ------------------------------------------------------------------ 1 character */
const LOCK_SVG = '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
const LKB = `<b class="lkb">${LOCK_SVG}</b>`;
function ocCard(L, key, src, label, extra) {
  const d = document.createElement('button');
  d.className = 'oc' + (S.char === key && !extra ? ' on' : '') + (extra || '');
  const th = CHAR_BY_ID[key] && CHAR_BY_ID[key].theme;
  if (th) d.style.setProperty('--oc', th);
  d.innerHTML = `<div class="pic">${src ? `<img src="${src}" alt="">` : '＋'}</div><span>${label}</span>`;
  L.appendChild(d); return d;
}
function centreOn(L) {
  const on = L.querySelector('.oc.on');
  if (on) requestAnimationFrame(() => {
    const lr = L.getBoundingClientRect(), r = on.getBoundingClientRect();
    L.scrollLeft += r.left + r.width / 2 - (lr.left + lr.width / 2);
  });
}
function renderChars() {
  const L = $('#charList'); L.innerHTML = '';
  for (const c of CHARS) {
    const locked = follow.isCharLocked(c.id);
    const d = ocCard(L, c.id, c.src, c.name, locked ? ' lock' : '');
    if (S.char === c.id) d.classList.add('on');
    if (locked) { d.insertAdjacentHTML('beforeend', LKB + '<i class="tag">关注解锁</i>'); d.onclick = () => openGift(`关注作者，解锁「${c.name}」和全部角色`); }
    else d.onclick = () => { if (S.char !== c.id) useChar(c.id); };
  }
  centreOn(L);
  renderMine();
}
// "我的角色": upload, the uploaded character, and every saved work
let workIndex = [];
function renderMine() {
  const L = $('#myList'); L.innerHTML = '';
  ocCard(L, 'up', null, '上传相册图片', ' up').onclick = () => $('#fileChar').click();
  if (customChar) {
    const d = ocCard(L, 'custom', customChar.toDataURL ? customChar.toDataURL('image/png') : customChar.src, '我的角色');
    d.insertAdjacentHTML('beforeend', '<i class="edit">修图</i><i class="del" title="删除这个角色">×</i>');
    d.onclick = (e) => {
      if (e.target.classList.contains('del')) removeCustom();
      else if (e.target.classList.contains('edit')) reEdit();
      else if (S.char !== 'custom') useChar('custom');
    };
  }
  for (const w of workIndex) {
    const d = ocCard(L, 'work', w.thumb, w.name, ' work' + (w.id === editingId ? ' on' : ''));
    d.insertAdjacentHTML('beforeend', `<i class="tag work">${w.id === editingId ? '编辑中' : '作品'}</i><i class="del" title="删除这个作品">×</i>`);
    d.onclick = (e) => {
      if (e.target.classList.contains('del')) deleteWork(w);
      else if (w.id === editingId) toast('正在编辑这一袋，改动会自动保存');
      else openWork(w.id);
    };
  }
  if (!workIndex.length) L.insertAdjacentHTML('beforeend', '<p class="empty">做好的糖果袋点「保存当前作品」就会存在这里，下次打开还在，点一下就能继续编辑～</p>');
  const cur = workIndex.find((w) => w.id === editingId);
  $('#editingBar').hidden = !cur;
  if (cur) $('#editingText').textContent = `正在编辑「${cur.name}」· 改动自动保存`;
  $('#btnSaveWork').textContent = cur ? '✓ 保存修改' : '＋ 保存当前作品';
  $('#btnSaveWork2').textContent = cur ? '保存修改' : '保存到我的角色';
  centreOn(L);
}
// the speech bubble and the whole UI accent take their colours from the character's own main colour
function themeOf(img) {
  const pre = CHAR_BY_ID[S.char];
  if (pre) return pre.theme;
  let p = [];
  try { p = paletteOf(img); } catch {}
  return p[0] || '#E0A43C';
}
function applyBubbleColor(img) {
  const base = themeOf(img);
  const [h, s] = hexHsl(base);
  const sat = Math.min(0.72, Math.max(0.35, s));
  const el = $('#bubble');
  el.style.setProperty('--bub-bg', hslHex(h, sat * 0.85, 0.93));
  el.style.setProperty('--bub-edge', hslHex(h, sat, 0.6));
  el.style.setProperty('--bub-ink', hslHex(h, 0.5, 0.24));
  el.style.setProperty('--bub-glow', hslHex(h, sat, 0.82));
  // UI accent follows the character: same lightness rhythm as the gold theme, re-hued
  const R = document.documentElement.style, sa = Math.min(0.62, Math.max(0.3, s));
  const c1 = hslHex(h, sa, 0.42), c2 = hslHex(h, sa * 0.9, 0.62), c3 = hslHex(h, sa * 0.85, 0.86), c4 = hslHex(h, sa * 0.6, 0.95);
  R.setProperty('--gold', hslHex(h, sa, 0.6));
  R.setProperty('--gold2', hslHex(h, sa * 0.9, 0.78));
  R.setProperty('--gold-grad', `linear-gradient(100deg, ${c1} 0%, ${c3} 38%, ${c4} 50%, ${c2} 64%, ${c1} 100%)`);
  R.setProperty('--line', hexA(hslHex(h, sa * 0.8, 0.66), 0.55));
  R.setProperty('--caramel', hslHex(h, Math.min(0.55, sa), 0.34));
  R.setProperty('--ink', hslHex(h, Math.min(0.5, sa), 0.26));
  R.setProperty('--cocoa', hslHex(h, Math.min(0.45, sa), 0.2));
  R.setProperty('--custard', c3);
  R.setProperty('--cream', c4);
  R.setProperty('--title-a', hslHex(h, Math.min(0.6, sa + 0.05), 0.36));
  R.setProperty('--title-b', hslHex(h, Math.min(0.65, sa + 0.1), 0.52));
}
async function useChar(k, keepColors) {
  if (k !== 'custom' && !CHAR_BY_ID[k]) k = 'columbina';
  if (follow.isCharLocked(k)) k = 'columbina';   // a locked character never ends up in the bag
  let img;
  if (k === 'custom' && customChar) img = customChar;
  else {
    if (!presetImgs[k]) document.body.classList.add('busy');
    try { img = await presetImg(k); } catch { k = 'columbina'; img = defaultChar; }
    document.body.classList.remove('busy');
  }
  S.char = k;
  stage.setCharacter(img);
  renderChars();
  computeMatch(img);
  applyBubbleColor(img);
  if (!keepColors && S.autoMatch) applyMatch(firstOpenMatch(), true);
  // the backdrop follows the character too (same kind of pattern), unless it is your own photo
  if (!keepColors && S.bg.type !== 'photo') { const m = bgFor(S.bg.type, CHAR_BY_ID[k]?.bgAs || k); if (m) { bgTab = S.bg.type; setBg({ type: S.bg.type, id: m.id }); } }
  dirty();
  if (!restoring && !keepColors) setTimeout(() => stage.onCharTap && stage.onCharTap(0, true), 650);
}
$('#autoMatch').onchange = (e) => { S.autoMatch = e.target.checked; dirty(); };
async function uploadChar(f) {
  const out = await cut.open(f);
  if (out) await setCustom(out);
}
$('#fileChar').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadChar(f); };
// delete the uploaded character: it leaves the bag, its saved copy is dropped, and the bag goes back to 哥伦比娅
async function removeCustom() {
  if (!confirm('删除这个「我的角色」？删除后要重新上传才能再用哦')) return;
  customChar = null;
  store.del('draftChar').catch(() => {});
  if (S.char === 'custom') useChar('columbina'); else renderMine();
  dirty();
  toast('已删除「我的角色」');
}
async function reEdit() {
  const blob = await toBlob(customChar);
  const out = await cut.open(blob);
  if (out) await setCustom(out);
}
async function setCustom(canvas) {
  customChar = canvas;
  await useChar('custom');
  store.set('draftChar', await charBlob(canvas)).catch(() => {});
  toast(S.autoMatch ? '已装进袋子，并按角色颜色配好了袋子 ✦' : '已装进袋子 ✦');
}

/* ------------------------------------------------------------------ 2 bag */
let matches = [];
function computeMatch(img) {
  let p = [];
  try { p = paletteOf(img); } catch {}
  if (!p.length) p = ['#FFE38A'];
  const pre = CHAR_BY_ID[S.char];
  if (pre) p = [pre.theme, ...p.filter((c) => hexHsl(c)[1] > 0.18).slice(0, 2)];
  const a = pastel(p[0], 0.87), b = p[1] ? pastel(p[1], 0.86) : pastel(p[0], 0.8), c = p[2] ? pastel(p[2], 0.88) : pastel(p[0], 0.93);
  const [h, s] = hexHsl(p[0]);
  const bowC = hslHex(h, Math.min(0.75, Math.max(0.5, s)), 0.68);
  const bowC2 = p[1] ? hslHex(hexHsl(p[1])[0], 0.6, 0.66) : hslHex((h + 30) % 360, 0.6, 0.62);
  matches = [
    ...(pre ? [{ name: '角色专属', a: pre.bag[0], b: pre.bag[1], bow: pre.bow }] : []),
    { name: '主色', a, b: a, bow: bowC },
    { name: '双色渐变', a, b, bow: bowC2 },
    { name: '点缀色', a: b, b, bow: bowC },
    { name: '柔光', a: c, b: a, bow: bowC2 },
  ];
  const R = $('#bagMatch'); R.innerHTML = '';
  matches.forEach((m, i) => {
    const bg = m.a === m.b ? m.a : `linear-gradient(0deg, ${m.a}, ${m.b})`;
    const el = swatch(m.name, bg, S.bag.mode === 'match' && S.bag.id === 'm' + i, 'bagsw');
    el.dataset.grad = m.a !== m.b ? '1' : '';
    el.insertAdjacentHTML('beforeend', LKB);
    el.onclick = () => applyMatch(i);
    R.appendChild(el);
  });
  renderBagLocks();
}
const isGradMatch = (m) => m && m.a !== m.b;
function firstOpenMatch() {
  if (!follow.isGradLocked()) return 0;
  const i = matches.findIndex((m) => !isGradMatch(m));
  return i < 0 ? 0 : i;
}
function renderBagLocks() {
  const L = follow.isGradLocked();
  $$('#bagMatch .sw').forEach((el) => el.classList.toggle('lock', L && el.dataset.grad === '1'));
  $$('#bagGrad .sw').forEach((el) => el.classList.toggle('lock', L));
  $('#bagMode [data-m="grad"]').classList.toggle('lock', L);
}
function applyMatch(i, quiet) {
  const m = matches[i]; if (!m) return;
  if (isGradMatch(m) && follow.isGradLocked()) {
    if (quiet) return;
    openGift('关注作者，解锁全部双色渐变糖果袋'); return;
  }
  S.bag = { mode: 'match', id: 'm' + i, a: m.a, b: m.b };
  S.bow = { id: 'custom', c: m.bow };
  stage.setBagColor(m.a, m.b); stage.setBowColor(m.bow);
  syncBagUI(); syncBowUI(); dirty();
  if (!quiet) sfx.tap();
}
function syncBagUI() {
  $$('#bagMatch .sw').forEach((el, i) => el.classList.toggle('on', S.bag.mode === 'match' && S.bag.id === 'm' + i));
  $$('#bagSolid .sw').forEach((el) => el.classList.toggle('on', S.bag.mode === 'solid' && el.dataset.id === S.bag.id));
  $$('#bagGrad .sw').forEach((el) => el.classList.toggle('on', S.bag.mode === 'grad' && el.dataset.id === S.bag.id));
  $('#bagC1').value = S.bag.a; $('#bagC2').value = S.bag.b;
}
BAG_SOLID.forEach((c) => {
  const el = swatch(c.name, c.c, false, 'bagsw'); el.dataset.id = c.id;
  el.onclick = () => { S.bag = { mode: 'solid', id: c.id, a: c.c, b: c.c }; stage.setBagColor(c.c); syncBagUI(); dirty(); sfx.tap(); };
  $('#bagSolid').appendChild(el);
});
BAG_GRAD.forEach((c) => {
  const el = swatch(c.name, `linear-gradient(0deg, ${c.a}, ${c.b})`, false, 'bagsw'); el.dataset.id = c.id;
  el.insertAdjacentHTML('beforeend', LKB);
  el.onclick = () => {
    if (follow.isGradLocked()) { openGift(`关注作者，解锁「${c.name}」和全部渐变糖果袋`); return; }
    S.bag = { mode: 'grad', id: c.id, a: c.a, b: c.b }; stage.setBagColor(c.a, c.b); syncBagUI(); dirty(); sfx.tap();
  };
  $('#bagGrad').appendChild(el);
});
let customMode = 'solid';
$$('#bagMode button').forEach((b) => (b.onclick = () => {
  if (b.dataset.m === 'grad' && follow.isGradLocked()) { openGift('关注作者，解锁自定义双色渐变'); return; }
  customMode = b.dataset.m; $$('#bagMode button').forEach((x) => x.classList.toggle('on', x === b));
  $('#bagC2wrap').classList.toggle('hide', customMode === 'solid'); applyCustomBag();
}));
$('#bagC2wrap').classList.add('hide');
function applyCustomBag() {
  const a = $('#bagC1').value, b = customMode === 'solid' ? a : $('#bagC2').value;
  S.bag = { mode: 'custom', id: 'custom', a, b }; stage.setBagColor(a, b); syncBagUI(); dirty();
}
$('#bagC1').oninput = applyCustomBag; $('#bagC2').oninput = applyCustomBag;

/* ------------------------------------------------------------------ 3 candy */
function renderCats() {
  const C = $('#cats'); C.innerHTML = '';
  const counts = stage.counts();
  for (const g of CANDY) {
    const b = document.createElement('button');
    const n = g.items.reduce((s, it) => s + (counts[it.id] || 0), 0);
    const locked = follow.isGroupLocked(g.id);
    b.className = (g.id === curCat ? 'on' : '') + (locked ? ' lock' : '');
    b.innerHTML = (locked ? `<svg class="lki" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>` : '') + g.name + (n ? `<sup>${n}</sup>` : '');
    b.onclick = () => { curCat = g.id; renderCats(); renderCandy(); sfx.tap(); };
    C.appendChild(b);
  }
}
function glitterThumb(def) {
  const c = document.createElement('canvas'); c.width = c.height = 116;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(58, 62, 6, 58, 62, 54); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.beginPath(); x.arc(58, 62, 54, 0, 7); x.fill();
  // a little heap of sparkly sugar
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI, r = Math.sqrt(Math.random());
    const px = 58 + Math.cos(a) * 44 * r * (Math.random() < 0.5 ? -1 : 1), py = 86 - Math.sin(a) * 34 * r * Math.random();
    x.fillStyle = def.colors[i % def.colors.length]; x.globalAlpha = 0.85;
    x.beginPath(); x.arc(px, py, 1.4 + Math.random() * 2, 0, 7); x.fill();
  }
  x.globalAlpha = 1;
  for (let i = 0; i < 7; i++) {
    const px = 22 + Math.random() * 72, py = 20 + Math.random() * 60, s = 4 + Math.random() * 6;
    x.fillStyle = '#fff'; x.beginPath(); x.moveTo(px, py - s); x.lineTo(px + s * 0.25, py); x.lineTo(px, py + s); x.lineTo(px - s * 0.25, py); x.fill();
    x.beginPath(); x.moveTo(px - s, py); x.lineTo(px, py + s * 0.25); x.lineTo(px + s, py); x.lineTo(px, py - s * 0.25); x.fill();
  }
  return c.toDataURL();
}
function renderCandy() {
  const g = CANDY.find((x) => x.id === curCat);
  $('#catName').textContent = g.name; $('#catEn').textContent = g.en;
  const G = $('#candyGrid'); G.innerHTML = '';
  const counts = stage.counts();
  const locked = follow.isGroupLocked(g.id);
  for (const it of g.items) {
    const b = document.createElement('div');
    b.className = 'cd' + (counts[it.id] ? ' has' : '') + (locked ? ' lock' : '');
    b.dataset.id = it.id;
    const src = it.glitter ? (thumbs[it.id] ||= glitterThumb(it)) : thumbs[it.id];
    b.innerHTML = `${src ? `<img src="${src}" alt="">` : `<div class="gl" style="background:radial-gradient(circle at 35% 30%,#fff,${it.color || '#f5d77a'})"></div>`}<span>${it.name}</span><b class="n">${counts[it.id] || 0}</b><button class="minus">−</button>`;
    if (locked) b.insertAdjacentHTML('beforeend', LKB);
    b.onclick = (e) => {
      if (e.target.classList.contains('minus')) { pushUndo(); it.glitter ? stage.removeGlitter(it.id) : stage.removeLast(it.id); sfx.tap(); return; }
      if (follow.isGroupLocked(g.id)) { openGift(`关注作者，解锁「${g.name}」`); return; }
      if (stage.sealed) { stage.seal(false); updateSealBtn(); }
      pushUndo();
      if (it.glitter) stage.addGlitter(it.id);
      else if (!stage.addCandy(it.id)) { undoStack.pop(); syncUndo(); toast('袋子装满啦～ 先拿出几颗吧'); }
    };
    G.appendChild(b);
  }
  $('#candyCount').textContent = `已装 ${stage.items.length} 颗`;
}
stage.onChange = () => { renderCats(); refreshCounts(); updateLocks(); dirty(); };
function refreshCounts() {
  const counts = stage.counts();
  $$('#candyGrid .cd').forEach((el) => { const n = counts[el.dataset.id] || 0; el.classList.toggle('has', !!n); el.querySelector('.n').textContent = n; });
  $('#candyCount').textContent = `已装 ${stage.items.length} 颗`;
}
$('#btnRandom').onclick = () => {
  const pool = [];
  CANDY.forEach((g) => { if (g.id !== 'glitter' && !follow.isGroupLocked(g.id)) pool.push(...g.items); });
  if (stage.sealed) { stage.seal(false); updateSealBtn(); }
  pushUndo();
  let k = 0;
  const iv = setInterval(() => { stage.addCandy(pool[(Math.random() * pool.length) | 0].id); if (++k >= 10) clearInterval(iv); }, 90);
};
$('#btnClear').onclick = () => { if (!candyTotal()) return; pushUndo(); stage.clearCandy(); renderCandy(); toast('已清空，可以点「撤回上一步」找回来'); };

/* ---- 撤回上一步: every tap on the candy panel (and each popped boba) is one step */
const undoStack = [];
function snapCandy() { return { items: stage.serializeItems(), glitter: Object.assign({}, stage.glitterKinds) }; }
function pushUndo() { undoStack.push(snapCandy()); if (undoStack.length > 30) undoStack.shift(); syncUndo(); }
function syncUndo() { $('#btnUndo').disabled = !undoStack.length; }
function clearUndo() { undoStack.length = 0; syncUndo(); }
$('#btnUndo').onclick = () => {
  const snap = undoStack.pop(); if (!snap) return;
  stage.clearCandy();
  for (const it of snap.items) stage.addCandy(it.id, it);
  for (const k in snap.glitter) stage.addGlitter(k, true, snap.glitter[k]);
  syncUndo(); renderCandy(); sfx.tap();
  toast('已撤回上一步');
};
stage.onBeforePop = () => pushUndo();

/* ------------------------------------------------------------------ 4 card */
CARD_COLORS.forEach((c) => {
  const el = swatch(c.name, c.c, c.id === S.card.color, 'card-sw'); el.dataset.id = c.id;
  el.onclick = () => { S.card.color = c.id; mark($('#cardColors'), el); updateCard(); };
  $('#cardColors').appendChild(el);
});
CARD_FONTS.forEach((f) => {
  const b = document.createElement('button'); b.dataset.id = f.id;
  b.innerHTML = `<span style="font-family:'${f.id}',cursive">${/Script|Vibes/.test(f.id) ? 'Sweet' : '甜甜的'}</span><small>${f.name}</small>`;
  b.onclick = () => { S.card.font = f.id; syncCardUI(); updateCard(); };
  $('#cardFonts').appendChild(b);
});
$$('#cardOn button').forEach((b) => (b.onclick = () => { S.card.on = b.dataset.v === '1'; syncCardUI(); updateCard(); sfx.tap(); }));
$$('#cardSide button').forEach((b) => (b.onclick = () => { S.card.side = b.dataset.v; syncCardUI(); updateCard(); }));
let cardT;
$('#cardText').oninput = (e) => { S.card.text = e.target.value; clearTimeout(cardT); cardT = setTimeout(updateCard, 250); };
$('#cardAuthor').oninput = (e) => { S.card.author = e.target.value; clearTimeout(cardT); cardT = setTimeout(updateCard, 250); };
function syncCardUI() {
  $$('#cardOn button').forEach((b) => b.classList.toggle('on', (b.dataset.v === '1') === S.card.on));
  $$('#cardSide button').forEach((b) => b.classList.toggle('on', b.dataset.v === S.card.side));
  $$('#cardFonts button').forEach((b) => b.classList.toggle('on', b.dataset.id === S.card.font));
  $$('#cardColors .sw').forEach((b) => b.classList.toggle('on', b.dataset.id === S.card.color));
  $('#cardForm').classList.toggle('dim', !S.card.on);
  $('#cardText').value = S.card.text; $('#cardAuthor').value = S.card.author;
}
let cardSeq = 0;
async function updateCard(fromUser = true) {
  if (!stage.lib) return;
  // editing the card means reaching into the bag: untie first (synchronously, before any font wait)
  if (fromUser && !restoring && stage.sealed) { stage.seal(false); updateSealBtn(); }
  const seq = ++cardSeq;
  if (!S.card.on) stage.setCard(null);
  else {
    const c = await drawCard(S.card);
    if (seq !== cardSeq) return;
    stage.setCard(c, S.card.side);
  }
  dirty();
}

/* ------------------------------------------------------------------ 5 seal */
BOW.forEach((c) => {
  const el = swatch(c.name, `radial-gradient(circle at 35% 30%, rgba(255,255,255,.53), rgba(255,255,255,0) 55%), ${c.c}`, c.id === S.bow.id); el.dataset.id = c.id;
  el.onclick = () => { S.bow = { id: c.id, c: c.c }; stage.setBowColor(c.c); syncBowUI(); dirty(); sfx.tap(); };
  $('#bowGrid').appendChild(el);
});
$('#bowC').oninput = (e) => { S.bow = { id: 'custom', c: e.target.value }; stage.setBowColor(S.bow.c); syncBowUI(); dirty(); };
function syncBowUI() { $$('#bowGrid .sw').forEach((b) => b.classList.toggle('on', b.dataset.id === S.bow.id)); $('#bowC').value = S.bow.c; }
function updateSealBtn() {
  $('#btnSeal span').textContent = stage.sealed ? '解开蝴蝶结 · 重新装' : '系上蝴蝶结 · 封口';
  if (step === 'seal') $('#nextStep').textContent = stage.sealed ? '完成 · 看成品 ›' : '系好蝴蝶结后继续';
  updateLocks();
}
function doSeal(on) {
  if (on && candyTotal() === 0) { toast('袋子还空着呢，先装点糖果吧'); goStep('candy'); return; }
  stage.seal(on); updateSealBtn(); dirty();
  if (on) setTimeout(() => { sfx.chime(); toast('封口完成 ✦ 可以给 TA 取名、拍照啦'); }, 1300);
}
$('#btnSeal').onclick = () => doSeal(!stage.sealed);

/* ------------------------------------------------------------------ 6 final */
$('#charName').oninput = (e) => { S.name = e.target.value.trim(); $('#nameShow').textContent = S.name; stage.refit(); dirty(); };
// the bag is framed just under the real title, so measure it instead of guessing
stage.insets = () => {
  const wrap = $('.stage-wrap').getBoundingClientRect(), t = $('.title').getBoundingClientRect();
  return { top: t.bottom - wrap.top + 12 };
};
let bgTab = 'dots';
function renderBgGrid() {
  $$('#bgTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === bgTab));
  const G = $('#bgGrid'); G.innerHTML = '';
  if (bgTab === 'photo') {
    const up = swatch('上传相册', 'repeating-linear-gradient(45deg,#fff,#fff 6px,#fff3d6 6px,#fff3d6 12px)', false);
    up.querySelector('i').textContent = '＋'; up.querySelector('i').style.cssText += ';display:grid;place-items:center;color:#d2a557;font-size:22px;font-style:normal';
    up.onclick = () => $('#fileBg').click();
    G.appendChild(up);
    if (bgPhoto) { const el = swatch('我的图片', `center/cover url(${bgPhoto.src})`, S.bg.type === 'photo'); el.onclick = () => setBg({ type: 'photo' }); G.appendChild(el); }
    return;
  }
  for (const d of BG[bgTab]) {
    const c = document.createElement('canvas'); c.width = c.height = 92;
    drawBg(c.getContext('2d'), 92, 92, { type: bgTab, id: d.id }, null, 0.55);
    const el = swatch(d.name, `url(${c.toDataURL()})`, S.bg.type === bgTab && S.bg.id === d.id);
    el.onclick = () => setBg({ type: bgTab, id: d.id });
    G.appendChild(el);
  }
}
$$('#bgTabs button').forEach((b) => (b.onclick = () => { bgTab = b.dataset.t; renderBgGrid(); sfx.tap(); }));
$('#fileBg').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const im = await blobToImage(f);
  const s = Math.min(1, 1280 / Math.max(im.width, im.height));
  const c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s;
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  const blob = await toBlob(c, 'image/jpeg', 0.82);
  bgBlob = blob;
  bgPhoto = await blobToImage(blob);
  store.set('draftBg', blob).catch(() => {});
  setBg({ type: 'photo' });
};
function setBg(cfg) {
  S.bg = cfg;
  const w = innerWidth, h = innerHeight;
  const c = document.createElement('canvas'); const k = Math.min(devicePixelRatio, 2);
  c.width = w * k; c.height = h * k;
  drawBg(c.getContext('2d'), c.width, c.height, cfg, bgPhoto, k);
  c.toBlob((b) => { const old = $('#bg').dataset.url; const u = URL.createObjectURL(b); $('#bg').style.backgroundImage = `url(${u})`; $('#bg').dataset.url = u; if (old) setTimeout(() => URL.revokeObjectURL(old), 1000); });
  document.body.classList.toggle('dark-bg', isDarkBg(cfg));
  renderBgGrid(); dirty();
}
let bgResizeT; addEventListener('resize', () => { clearTimeout(bgResizeT); bgResizeT = setTimeout(() => setBg(S.bg), 300); });

async function takePhoto(silent, small) {
  if (!silent) sfx.shutter();
  // the photo gets its own high-resolution frame (≈1080 px wide), not the live screen resolution;
  // the little thumbnails of saved works just use the live frame
  const shot = small ? { url: stage.snapshot(), width: stage.r.domElement.width, height: stage.r.domElement.height } : stage.snapshotHD(1080);
  const shiftY = (0.5 - stage.bagCentreFrac()) * shot.height;
  const c = await composePhoto({ stageCanvas: { width: shot.width, height: shot.height }, glUrl: shot.url, bg: S.bg, bgPhoto, name: S.name, sub: 'Sweet Candy Gift Bag', shiftY });
  return c;
}
let lastPhoto = null;
const charName = () => S.name || (CHAR_BY_ID[S.char] && CHAR_BY_ID[S.char].name) || '我的角色';
async function showPhoto() {
  const c = await takePhoto();
  lastPhoto = c;
  const url = c.toDataURL('image/png');
  $('#photoImg').src = url;
  io.prepare(c, url);          // the mini-tool turns it into a share file right away, so the share tap is instant
  syncFollowUI();
  $('#photo').classList.add('on');
}
$('#btnPhoto').onclick = showPhoto;
$('#rShot').onclick = showPhoto;
$('#photoSave span').textContent = io.saveLabel;
$('#photoShare span').textContent = io.shareLabel;
if (io.kind === 'xhs') { $('#photoShare').classList.add('xhs'); $('#photoNote').hidden = true; }
else $('#photoShare').classList.add('alt');
let saving = false, sharing = false;
$('#photoSave').onclick = async () => {
  if (saving) return; saving = true;
  try { const m = await io.save($('#photoImg').src, charName()); if (m) toast(m); } finally { saving = false; }
};
$('#photoShare').onclick = async () => {
  if (sharing) return; sharing = true;
  if (io.kind === 'xhs') toast('正在打开小红书发布页…');
  setTimeout(() => { sharing = false; }, 3000);
  const m = await io.share(lastPhoto, charName());
  if (m) toast(m);
};

$('#btnNew').onclick = async () => {
  if (!confirm(editingId ? '开始新做一袋？已保存的作品还在「我的角色」里' : '开始新做一袋？当前这一袋会被清空哦（想留着可以先保存到「我的角色」）')) return;
  clearTimeout(workT);
  if (editingId) await saveWork(false, true);
  await workQueue;
  editingId = null; store.del('editing').catch(() => {});
  await applyState(DEFAULT(), null, null);
  await saveDraft();
  renderMine();
  goStep('char');
};

/* ------------------------------------------------------------------ 我的角色: saved works */
// a cut-out kept small enough for one storage key (≤ ~560 KB), transparent background kept
async function charBlob(canvas) {
  let c = canvas;
  const fit = (src, h) => { const o = document.createElement('canvas'); o.height = Math.round(h); o.width = Math.round(src.width * h / src.height); o.getContext('2d').drawImage(src, 0, 0, o.width, o.height); return o; };
  if (c.height > 1000) c = fit(c, 1000);
  for (let k = 0; k < 6; k++) {
    let b = await toBlob(c, 'image/webp', 0.9);
    if (!b || b.type !== 'image/webp') b = await toBlob(c, 'image/png');
    if (b.size <= 560 * 1024 || c.height < 320) return b;
    c = fit(c, c.height * 0.8);
  }
  return toBlob(c, 'image/png');
}
async function workThumb() {
  const c = await takePhoto(true, true);
  const w = 150, h = Math.round(c.height * w / c.width);
  const t = document.createElement('canvas'); t.width = w; t.height = h;
  t.getContext('2d').drawImage(c, 0, 0, w, h);
  return t.toDataURL('image/jpeg', 0.8);
}
// saves run one after another (a save still writing can never re-attach the editor to an old work)
let workQueue = Promise.resolve();
function saveWork(asNew, quiet, auto) {
  const run = () => saveWorkNow(asNew, quiet, auto);
  workQueue = workQueue.then(run, run);
  return workQueue;
}
async function saveWorkNow(asNew, quiet, auto) {
  if (restoring || (auto && !editingId)) return;
  try {
    S.items = stage.serializeItems(); S.glitter = Object.assign({}, stage.glitterKinds); S.sealed = stage.sealed;
    const id = (!asNew && editingId) || ('w' + Date.now().toString(36));
    workIndex = await works.list();
    if (!workIndex.some((w) => w.id === id) && workIndex.length >= MAX_WORKS) { toast(`「我的角色」最多存 ${MAX_WORKS} 个作品，先删掉一个吧`); return; }
    const rec = { id, name: charName(), savedAt: Date.now(), state: JSON.parse(JSON.stringify(S)), thumb: await workThumb() };
    if (S.char === 'custom' && customChar) await store.set(`work-${id}-char`, await charBlob(customChar));
    else await store.del(`work-${id}-char`);
    if (S.bg.type === 'photo' && bgBlob) await store.set(`work-${id}-bg`, bgBlob);
    else await store.del(`work-${id}-bg`);
    workIndex = await works.put(rec);
    editingId = id; store.set('editing', id).catch(() => {});
    renderMine();
    if (!quiet) { sfx.chime(); toast(asNew ? '已另存一份到「我的角色」✦' : '已保存到「我的角色」✦ 下次打开还在'); }
  } catch (e) {
    console.warn(e);
    if (!quiet) toast('保存没有成功，可能是存储空间满了，删掉几个旧作品再试');
  }
}
async function openWork(id) {
  const rec = await works.get(id);
  if (!rec || !rec.state) { toast('这个作品打不开了'); workIndex = await works.del(id); renderMine(); return; }
  if (follow.isCharLocked(rec.state.char)) { openGift(`关注作者，解锁「${(CHAR_BY_ID[rec.state.char] || {}).name || '这位角色'}」后就能继续编辑`); return; }
  clearTimeout(workT);
  if (editingId) await saveWork(false, true);
  await workQueue;
  const cb = rec.state.char === 'custom' ? await store.get(`work-${id}-char`) : null;
  const bb = rec.state.bg && rec.state.bg.type === 'photo' ? await store.get(`work-${id}-bg`) : null;
  await applyState(rec.state, cb, bb);
  editingId = id; store.set('editing', id).catch(() => {});
  await saveDraft();
  clearUndo(); renderMine();
  goStep(stage.sealed ? 'final' : (rec.state.items && rec.state.items.length ? 'candy' : 'char'), true);
  toast(`已打开「${rec.name}」，改动会自动保存 ✦`);
}
async function deleteWork(w) {
  if (!confirm(`删除作品「${w.name}」？删除后就找不回来了`)) return;
  await workQueue;
  if (editingId === w.id) { clearTimeout(workT); editingId = null; store.del('editing').catch(() => {}); }
  workIndex = await works.del(w.id);
  renderMine(); toast('已删除');
}
$('#btnSaveWork').onclick = () => saveWork(false);
$('#btnSaveWork2').onclick = () => saveWork(false);
$('#btnSaveAs').onclick = () => saveWork(true);

/* ------------------------------------------------------------------ 关注作者领取游戏资源礼包 */
function giftItems() {
  const t = (id) => {
    if (!thumbs[id]) { if (CANDY_BY_ID[id].glitter) thumbs[id] = glitterThumb(CANDY_BY_ID[id]); else Object.assign(thumbs, makeThumbs(stage, [id])); }
    return thumbs[id];
  };
  const locked = CHARS.filter((c) => FREE_CHARS.indexOf(c.id) < 0);
  return [
    { cls: 'avs', html: locked.slice(0, 3).map((c) => `<img src="${c.src}" alt="">`).join(''), b: `${locked.length} 位角色`, em: '全部解锁' },
    { cls: 'grad', html: '', b: '渐变袋子', em: '6 款+自定义' },
    { cls: '', html: `<img src="${t('star-gold')}" alt="">`, b: '星星装饰', em: '6 种' },
    { cls: '', html: `<img src="${t('glit-rainbow')}" alt="">`, b: '闪闪糖粉', em: '6 种' },
    { cls: '', html: `<img src="${t('boba-strawberry')}" alt="">`, b: '爆爆珠', em: '8 种' },
  ];
}
function openGift(reason) {
  if (!follow.supported || follow.unlocked) return false;
  $('#giftLead').textContent = reason || '关注作者，立即领取全部角色和装饰';
  $('#giftList').innerHTML = giftItems().map((g) => `<li><span class="gi ${g.cls}">${g.html}</span><b>${g.b}</b><em>${g.em}</em></li>`).join('');
  $('#gift').classList.add('on');
  sfx.tap();
  return true;
}
const closeGift = () => $('#gift').classList.remove('on');
$('#giftClose').onclick = closeGift;
$('#giftLater').onclick = closeGift;
let followBusy = false;
async function doFollow(btn) {
  if (followBusy) return;
  followBusy = true;
  const keep = btn.innerHTML;
  btn.disabled = true;
  try {
    const m = await follow.follow();
    if (m === 'ok') { closeGift(); sfx.chime(); toast('礼包领取成功 ✦ 全部角色和装饰都解锁啦'); }
    else if (m) toast(m);
  } finally {
    followBusy = false; btn.disabled = false; btn.innerHTML = keep; syncFollowUI();
  }
}
$('#giftFollow').onclick = (e) => doFollow(e.currentTarget);
$('#photoFollowBtn').onclick = (e) => { if (!follow.following) doFollow(e.currentTarget); };
function syncFollowUI() {
  $('#photoFollow').hidden = !follow.supported;
  const b = $('#photoFollowBtn');
  b.textContent = follow.following ? '已关注' : '关注';
  b.classList.toggle('done', follow.following);
}
follow.onChange(() => {
  renderChars(); renderBagLocks(); renderCats(); renderCandy(); syncFollowUI();
  if (S.autoMatch && follow.isGradLocked() && S.bag.mode === 'match' && isGradMatch(matches[+String(S.bag.id).slice(1)])) applyMatch(firstOpenMatch(), true);
});

$$('[data-close]').forEach((b) => (b.onclick = () => b.closest('.modal').classList.remove('on')));

/* ------------------------------------------------------------------ tap the OC: speech bubble */
// lines are written for any character: no hair colour, outfit or accessory is assumed
const LINES = {
  any: [
    '你不要戳我啦！', '再戳……我的头发都要乱掉啦！', '呜…好软…是我软，还是袋子软？',
    '嘘——我在假装自己是一颗糖。', '捏扁了…啊，又弹回来啦～', '今天也要甜甜的哦 ✦',
    '被你发现我偷偷吃糖了吗？', '轻一点、轻一点，我是果冻做的！', '我会乖乖待在袋子里的～',
    '你的手指是不是刚吃过糖呀？', '戳一下要付一颗糖哦。', '再戳我就要变成扁扁的贴纸啦！',
  ],
  empty: ['袋子里空空的…可以给我放点糖吗？', '我想要小熊软糖！好多好多的那种！', '来点冻干草莓吧！'],
  candy: ['哇，好多糖！可以分我一颗吗？', '袋子里好香，是巧克力的味道～', '爆爆珠别捏太用力，会溅到我身上啦！'],
  sealed: ['蝴蝶结系好啦，要把我送给谁呀？', '有点闷…不过我很喜欢这个袋子！', '拆的时候要温柔一点哦。', '我准备好当礼物啦 ✦'],
  long: ['唔唔唔——快、快放开！被压扁啦！', '好、好扁……我要回弹了！', '捏这么久，是不是很解压呀？'],
  card: ['卡片上写的什么呀？不许偷看！…好吧我也想看。', '是谁给我写的卡片？好感动～'],
};
let lastLine = '', bubbleT;
stage.onCharTap = (held, hello) => {
  const n = candyTotal();
  const own = CHAR_BY_ID[S.char]?.lines || [];
  let pool = [...LINES.any, ...own, ...own];   // their own voice comes up more often
  if (hello && own.length) pool = own;
  else if (held > 0.6) pool = LINES.long;
  else {
    pool.push(...(stage.sealed ? LINES.sealed : n ? LINES.candy : LINES.empty));
    if (S.card.on) pool.push(...LINES.card);
    if (S.name) pool.push(`我叫${S.name}，请多多指教！`, `${S.name}今天也是最甜的！`);
  }
  let line; do { line = pool[(Math.random() * pool.length) | 0]; } while (line === lastLine && pool.length > 1);
  lastLine = line;
  const b = $('#bubble'), p = stage.headScreen();
  if (!p) return;
  b.textContent = line;
  b.style.left = Math.min(Math.max(p.x, 115), $('.stage-wrap').clientWidth - 115) + 'px';
  b.style.top = Math.max(p.y - 10, 70) + 'px';
  b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  clearTimeout(bubbleT); bubbleT = setTimeout(() => b.classList.remove('on'), 2800);
};

/* ------------------------------------------------------------------ rail */
$('#rSpin').onclick = (e) => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); stage.setAutoSpin(on); };
$('#rFront').onclick = () => stage.resetView();
// one switch for the music and the sound effects; the music can only start after a first tap (browser rule)
let soundOn = true;
function setSound(on) {
  soundOn = on; sfx.enabled = on;
  $('#rSound').classList.toggle('on', on);
  if (on) bgm.start(); else bgm.stop();
}
$('#rSound').onclick = () => { setSound(!soundOn); store.set('sound', soundOn ? 1 : 0).catch(() => {}); };
document.addEventListener('pointerdown', () => { if (soundOn && !bgm.playing) bgm.start(); }, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) bgm.pause(); else bgm.resume(); });

/* ------------------------------------------------------------------ state apply / restore */
async function applyState(st, charBlob, bgBlob) {
  restoring = true;
  S = { ...DEFAULT(), ...st, card: { ...DEFAULT().card, ...(st.card || {}) } };
  if (S.card.side !== 'left') S.card.side = 'right';
  if (charBlob) { const im = await blobToImage(charBlob); customChar = toCanvas(im); store.set('draftChar', charBlob).catch(() => {}); }
  if (bgBlob) { bgPhoto = await blobToImage(bgBlob); setBgBlob(bgBlob); store.set('draftBg', bgBlob).catch(() => {}); }
  if (S.char === 'custom' && !customChar) S.char = 'columbina';
  if (follow.isCharLocked(S.char)) S.char = 'columbina';
  if (follow.isGradLocked() && S.bag.a !== S.bag.b) S.bag = { mode: 'match', id: 'm0', a: S.bag.a, b: S.bag.a };
  clearUndo();
  stage.clearCandy();
  await useChar(S.char, true);
  stage.setBagColor(S.bag.a, S.bag.b); stage.setBowColor(S.bow.c);
  for (const it of S.items || []) stage.addCandy(it.id, it);
  for (const k in S.glitter || {}) stage.addGlitter(k, true, S.glitter[k]);
  stage.tie = stage.tieTarget = S.sealed ? 1 : 0;
  syncBagUI(); syncBowUI(); syncCardUI(); updateSealBtn();
  await updateCard(false);
  $('#autoMatch').checked = S.autoMatch;
  $('#charName').value = S.name; $('#nameShow').textContent = S.name;
  if (S.bg.type === 'photo' && !bgPhoto) S.bg = DEFAULT().bg;
  bgTab = S.bg.type; setBg(S.bg);
  renderCats(); renderCandy();
  restoring = false;
}
function toCanvas(im) { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); return c; }

/* ------------------------------------------------------------------ boot */
/* ------------------------------------------------------------------ boot with a real progress bar */
let ldCur = 0;
function ldProgress(p, text) {
  ldCur = Math.max(ldCur, Math.min(1, p));
  $('#ldFill').style.width = (ldCur * 100).toFixed(1) + '%';
  $('#ldPct').textContent = Math.round(ldCur * 100) + '%';
  if (text) $('#ldStep').textContent = text;
}
const TIPS = ['小提示：爆爆珠按久一点会爆开哦', '袋子里的糖都可以捏扁，松手会回弹', '蝴蝶结要等装好糖果才能系哦', '点一点角色，TA 会跟你说话～', '卡片永远是正面朝外的'];
let tipT = setInterval(() => { const el = $('#ldTip'); el.style.opacity = 0; setTimeout(() => { el.textContent = TIPS[(Math.random() * TIPS.length) | 0]; el.style.opacity = 1; }, 300); }, 2600);
function bootFail(e) {
  console.error(e);
  clearInterval(tipT);
  window.__ldFail && window.__ldFail(e?.message || String(e));
}

(async () => {
  setBg(S.bg);
  ldProgress(0.04, '正在请出哥伦比娅…');
  // the follow state, the saved works and the sound setting load alongside the models
  const followReady = follow.init().catch(() => {});
  const prefsReady = Promise.all([works.list(), store.get('editing'), store.get('sound')]).catch(() => [[], null, 1]);
  windowInsets().then((w) => {
    if (!w) return;
    const R = document.documentElement;
    R.classList.add('in-xhs');
    if (w.known && w.top) R.style.setProperty('--mt-top', Math.round(w.top) + 'px');
    requestAnimationFrame(() => stage.refit());
  }).catch(() => {});
  try {
    defaultChar = toCanvas(await loadImg('assets/oc-columbina.webp'));
    presetImgs.columbina = defaultChar;
    ldProgress(0.12, '正在装配糖果袋…');
    await stage.load('assets/', (f) => ldProgress(0.12 + f * 0.6, f < 1 ? '正在装配糖果袋…' : '糖果袋装好啦'));
  } catch (e) { return bootFail(new Error('3D 模型没有装载成功（' + (e?.message || '未知原因') + '）')); }
  try {
    ldProgress(0.76, '准备糖果与配色…');
    await followReady;
    const [ix, ed, snd] = await prefsReady;
    workIndex = Array.isArray(ix) ? ix : [];
    editingId = ed && workIndex.some((w) => w.id === ed) ? ed : null;
    if (snd === 0) setSound(false);
    // restore the saved bag; a draft that cannot be restored must never block the page
    let draft = null, cb = null, bb = null;
    try { [draft, cb, bb] = await Promise.all([store.get('draft'), store.get('draftChar'), store.get('draftBg')]); } catch {}
    if (bb) setBgBlob(bb);
    // the bag in progress belongs to another work (or none): open the work being edited itself
    if (editingId && (!draft || draft._work !== editingId)) {
      try {
        const rec = await works.get(editingId);
        if (rec && rec.state) {
          draft = rec.state;
          cb = rec.state.char === 'custom' ? await store.get(`work-${editingId}-char`) : cb;
          bb = rec.state.bg && rec.state.bg.type === 'photo' ? await store.get(`work-${editingId}-bg`) : bb;
        } else editingId = null;
      } catch (e) { editingId = null; }
    }
    let restored = false;
    if (draft) {
      ldProgress(0.84, '找回你的糖果袋…');
      try {
        await applyState(draft, draft.char === 'custom' ? cb : null, draft.bg?.type === 'photo' ? bb : null);
        restored = true;
      } catch (err) {
        console.warn('草稿恢复失败，已改为新的一袋', err);
        restoring = false;
        await store.del('draft').catch(() => {});
      }
    }
    if (!restored) {
      ldProgress(0.9, '小心放入角色…');
      await applyState(DEFAULT(), null, null);
    }
    if (restored && cb && !customChar) { try { customChar = toCanvas(await blobToImage(cb)); renderChars(); } catch {} }
    goStep(restored ? (stage.sealed ? 'final' : (draft.items?.length ? 'candy' : 'char')) : 'char', true);
    ldProgress(1, '准备好啦 ✦');
    setTimeout(() => { clearInterval(tipT); $('#loading').classList.add('off'); }, 550);
    renderMine(); renderBagLocks(); syncFollowUI(); syncUndo();
    // entering the game: the follow gift (closable), only where following is possible and not done yet
    if (follow.supported && !follow.unlocked) setTimeout(() => openGift(), 900);
    if (restored && (draft.items?.length || draft.name)) setTimeout(() => toast(draft.name ? `${draft.name} 一直在这里等你 ✦` : '上次的糖果袋还在哦 ✦'), 800);
    else if (draft && !restored) setTimeout(() => toast('上次的糖果袋打不开了，已为你新开一袋 ✦'), 800);
  } catch (e) { return bootFail(e); }
  // render candy thumbnails from the real Blender models, a few per frame (in the background)
  const ids = Object.keys(CANDY_BY_ID).filter((k) => !CANDY_BY_ID[k].glitter);
  const order = [...CANDY.find((g) => g.id === curCat).items.map((i) => i.id), ...ids];
  const queue = [...new Set(order)];
  const pump = () => {
    try {
      const batch = queue.splice(0, 6);
      // thumbnails done: from now on steadily slow frames may lower the resolution (start-up hiccups never do)
      if (!batch.length) { setTimeout(() => { stage.watchFps = true; }, 3000); return; }
      Object.assign(thumbs, makeThumbs(stage, batch));
      if (batch.some((id) => CANDY_BY_ID[id].group === curCat)) renderCandy();
      setTimeout(pump, 30);
    } catch (e) { console.warn('缩略图生成失败', e); }
  };
  setTimeout(pump, 200);
  stage.onLost = () => window.__ldFail && window.__ldFail('3D 画面被系统暂停了，点下面的按钮重新加载就好');
  stage.onRestored = () => { const l = $('#loading'); l.classList.remove('failed'); l.classList.add('off'); $('#ldErr').hidden = true; };
  setTimeout(() => ($('#hint').style.opacity = 0), 7000);
  addEventListener('pagehide', saveDraft);
  document.addEventListener('visibilitychange', () => document.hidden && saveDraft());
  setInterval(() => stage.items.some((i) => i.sleep < 60) || saveDraft(), 8000);
})();

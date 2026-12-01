// "关注作者领取游戏资源礼包": follow state + what it unlocks.
// Inside the Xiaohongshu container (client 9.51+, followAuthor / getFollowStatus present) most characters,
// the two-colour gradient bags and the star / glitter / popping-boba toppings wait for the follow.
// Anywhere the follow API does not exist (the neta web page, older clients) everything is simply open.
import { followSupported, getFollowStatus, followAuthor } from './platform.js';
import { store } from './store.js';
import { FREE_CHARS, LOCKED_GROUPS } from './data.js';

let supported = false;   // follow API usable here
let unlocked = true;     // gift claimed (following / is the author / no follow API)
let status = -1;
const subs = [];
const emit = () => subs.forEach((f) => { try { f(unlocked); } catch (e) { /* a listener must not break the others */ } });

async function apply(st) {
  status = st;
  const was = unlocked;
  if (st === 1 || st === 2) { unlocked = true; store.set('gift', 1).catch(() => {}); }
  else if (st === 0) { unlocked = false; store.del('gift').catch(() => {}); }
  // -1: the query failed — keep what we knew last time
  if (was !== unlocked) emit();
}

export const follow = {
  get supported() { return supported; },
  get unlocked() { return unlocked; },
  get following() { return status === 1 || status === 2; },
  onChange(f) { subs.push(f); },

  // decide the starting state; never waits more than a few seconds
  async init() {
    try { supported = await followSupported(); } catch (e) { supported = false; }
    if (!supported) { unlocked = true; return; }
    let remembered = false;
    try { remembered = !!(await store.get('gift')); } catch (e) { /* storage unavailable */ }
    unlocked = remembered;
    const r = await getFollowStatus();
    if (r.status === 1 || r.status === 2) unlocked = true, status = r.status;
    else if (r.status === 0) unlocked = false, status = 0;
    if (unlocked) store.set('gift', 1).catch(() => {});
    else store.del('gift').catch(() => {});
    // following from elsewhere (or coming back from the confirm sheet) is picked up when the page shows again
    document.addEventListener('visibilitychange', () => { if (!document.hidden) follow.refresh(); });
  },
  async refresh() {
    if (!supported) return;
    const r = await getFollowStatus();
    if (r.status !== -1) await apply(r.status);
  },
  // resolves a message for the user ('' = nothing to say)
  async follow() {
    if (!supported) return '';
    const r = await followAuthor();
    if (r.status === 1 || r.status === 2) { await apply(r.status); return 'ok'; }
    if (r.code === 'cancel' || r.code === 'busy') return '';
    if (r.code === 'limit') return '今天的关注提醒次数用完啦，明天再来领礼包吧';
    if (r.code === 'timeout') { follow.refresh(); return ''; }
    return '关注没有成功，稍后再试一次吧';
  },

  isCharLocked: (id) => !unlocked && id !== 'custom' && FREE_CHARS.indexOf(id) < 0,
  isGroupLocked: (g) => !unlocked && LOCKED_GROUPS.indexOf(g) >= 0,
  isGradLocked: () => !unlocked,
};

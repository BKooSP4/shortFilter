const assert = require('assert');
const fs = require('fs');
const { JSDOM } = require('jsdom');
const RES = process.argv[2] || (__dirname + '/../shortFilter Extension/Resources/');
const R = require(RES + 'rules.js');

// ---- rules unit tests ----
const S = R.withDefaults({ allowChannels: ['@veritasium', 'Kurzgesagt'], allowKeywords: ['piano'],
  denyChannels: ['MrBeast'], denyKeywords: ['prank'],
  learned: { '@3blue1brown': { handle: '3blue1brown', name: '3Blue1Brown' } },
  subs: { 'n:tom scott': { name: 'Tom Scott' } } });
const ctx = (o) => Object.assign({ signedIn: true, page: 'home', learnedIdx: R.buildIndex(S.learned), subsIdx: R.buildIndex(S.subs) }, o);
const t = (o) => Object.assign({ title: '', channelName: '', channelHandle: '', isShort: false, watched: false, text: '' }, o);
assert.equal(R.decide(t({ title: 'x', channelName: 'Random' }), S, ctx({ signedIn: false })).show, false);
assert.equal(R.decide(t({ channelHandle: 'veritasium' }), S, ctx({ signedIn: false })).show, false, 'signed out hides even allowed');
assert.equal(R.decide(t({ channelHandle: 'veritasium' }), S, ctx()).reason, 'allow-channel');
assert.equal(R.decide(t({ channelName: 'Veritasium' }), S, ctx()).show, true);
assert.equal(R.decide(t({ channelName: 'kurzgesagt' }), S, ctx()).show, true);
assert.equal(R.decide(t({ title: 'Learn Piano fast', channelName: 'X' }), S, ctx()).reason, 'allow-keyword');
assert.equal(R.decide(t({ title: 'Piano prank', channelName: 'X' }), S, ctx()).reason, 'deny-keyword', 'deny wins');
assert.equal(R.decide(t({ channelName: 'MrBeast', title: 'piano' }), S, ctx()).show, false);
assert.equal(R.decide(t({ channelHandle: '3blue1brown' }), S, ctx()).reason, 'history');
assert.equal(R.decide(t({ channelName: 'Tom Scott' }), S, ctx()).reason, 'subscribed');
assert.equal(R.decide(t({ channelName: 'Random' }), S, ctx()).show, false);
assert.equal(R.decide(t({ channelName: 'Random', watched: true }), S, ctx()).reason, 'watched');
assert.equal(R.decide(t({ channelName: 'Random' }), S, ctx({ page: 'search' })).show, true);
assert.equal(R.decide(t({ channelName: 'Random' }), Object.assign({}, S, { filterSearch: true }), ctx({ page: 'search' })).show, false);
assert.equal(R.decide(t({ channelName: 'Random' }), S, ctx({ page: 'subscriptions' })).show, true);
assert.equal(R.decide(t({ channelHandle: 'veritasium', isShort: true }), S, ctx()).reason, 'shorts');
assert.equal(R.decide(t({ text: 'Big video Veritasium 1M views' }), S, ctx()).show, true, 'text fallback');
assert.equal(R.decide(t({ channelName: 'Random' }), Object.assign({}, S, { enabled: false }), ctx()).show, true);
assert.equal(R.decidePlayer(t({ channelName: 'Random' }), S, { signedIn: false, page: 'watch' }).block, true);
assert.equal(R.decidePlayer(t({ channelName: 'Random' }), S, { signedIn: true, page: 'watch' }).block, false);
assert.equal(R.decidePlayer(t({ channelName: 'MrBeast' }), S, { signedIn: true, page: 'watch' }).block, true);
assert.equal(R.decidePlayer(t({}), S, { signedIn: true, page: 'shorts' }).block, true);
assert.equal(R.decidePlayer(t({ channelName: 'Random', ageRestricted: true }), S, { signedIn: true, page: 'watch' }).reason, 'age-restricted');
assert.equal(R.decidePlayer(t({ channelName: 'Random', ageRestricted: true }), Object.assign({}, S, { restrictedMode: false }), { signedIn: true, page: 'watch' }).block, false);
assert.equal(S.hideShorts, true, 'Shorts hidden by default'); assert.equal(S.restrictedMode, true, 'Restricted Mode on by default');
assert.equal(R.prefWithRestricted('', true), 'f2=8000000');
assert.equal(R.prefWithRestricted('f6=40000000&tz=Asia.Seoul', true), 'f6=40000000&tz=Asia.Seoul&f2=8000000');
assert.equal(R.prefWithRestricted('f2=100&hl=ko', true), 'f2=8000100&hl=ko');
assert.equal(R.prefWithRestricted('f2=8000100&hl=ko', false), 'f2=100&hl=ko');
assert.equal(R.prefWithRestricted('hl=ko&f2=8000000', false), 'hl=ko');
assert.ok(R.prefHasRestricted('a=1&f2=8000000')); assert.ok(!R.prefHasRestricted('f2=100'));
assert.equal(R.handleFromHref('/@Veritasium/videos'), 'Veritasium');
assert.equal(R.handleFromHref('https://www.youtube.com/channel/UC123?x'), 'UC123');
assert.equal(R.handleFromHref('/@%ED%95%9C%EA%B8%80'), '한글');
assert.equal(R.pageKind('/'), 'home'); assert.equal(R.pageKind('/@x'), 'channel'); assert.equal(R.pageKind('/feed/subscriptions'), 'subscriptions');
console.log('rules: all passed');

// ---- content script in a fake YouTube page ----
async function page({ url, cookie, body, store }) {
  const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body>${body}</body></html>`, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  if (cookie) w.document.cookie = cookie;
  const data = Object.assign({}, store);
  const listeners = [];
  w.browser = { storage: { local: {
      get: async (k) => JSON.parse(JSON.stringify(data)),
      set: async (o) => { Object.assign(data, o); listeners.forEach(l => l({}, 'local')); } },
      onChanged: { addListener: l => listeners.push(l) } },
    runtime: { onMessage: { addListener: (l) => { w.__msg = l; } } } };
  w.eval(fs.readFileSync(RES + 'rules.js', 'utf8'));
  w.eval(fs.readFileSync(RES + 'content.js', 'utf8'));
  await new Promise(r => setTimeout(r, 400));
  return { w, data };
}
const tile = (id, title, handle, name, extra = '') => `<ytd-rich-item-renderer id="${id}"><a href="/watch?v=${id}" id="video-title-link" title="${title}">${title}</a><ytd-channel-name><a href="/@${handle}">${name}</a></ytd-channel-name>${extra}</ytd-rich-item-renderer>`;
const lockup = (id, title, name) => `<ytd-rich-item-renderer id="${id}"><yt-lockup-view-model><a href="/watch?v=${id}"></a><h3 class="yt-lockup-metadata-view-model__title"><span>${title}</span></h3><div><span class="yt-content-metadata-view-model__metadata-text">${name}</span></div></yt-lockup-view-model></ytd-rich-item-renderer>`;
const feed = tile('a1', 'Why is the sky blue', 'veritasium', 'Veritasium') + tile('a2', 'Crazy stuff', 'random', 'Random Guy') +
  tile('a3', 'Piano lesson', 'other', 'Other') + tile('a4', 'Piano prank', 'other', 'Other') +
  lockup('a5', 'New lockup video', 'Kurzgesagt – In a Nutshell') + lockup('a6', 'Unknown lockup', 'Nobody') +
  tile('a7', 'Resumed', 'zzz', 'ZZZ', '<ytd-thumbnail-overlay-resume-playback-renderer></ytd-thumbnail-overlay-resume-playback-renderer>') +
  `<ytd-rich-item-renderer id="a8"><a href="/shorts/abc">Short</a><a href="/@veritasium">Veritasium</a></ytd-rich-item-renderer>`;
const store = { allowChannels: ['@veritasium', 'Kurzgesagt – In a Nutshell'], allowKeywords: ['piano'], denyKeywords: ['prank'] };
const hidden = (w) => [...w.document.querySelectorAll('ytd-rich-item-renderer')].filter(e => e.hasAttribute('data-sf-hide')).map(e => e.id);

(async () => {
  // Signed in (cookie + avatar)
  let { w } = await page({ url: 'https://www.youtube.com/', cookie: 'SAPISID=abc', store,
    body: '<ytd-masthead><button id="avatar-btn"></button></ytd-masthead>' + feed });
  assert.deepEqual(hidden(w), ['a2', 'a4', 'a6', 'a8']);
  assert.deepEqual([...w.document.querySelectorAll('[data-sf-ok]')].map(e => e.id), ['a1', 'a3', 'a5', 'a7'], 'shown tiles marked ok');
  assert.ok(!w.document.documentElement.classList.contains('sf-out'));
  const st = await w.__msg({ type: 'sf-status' });
  assert.equal(st.signedIn, true); assert.equal(st.stats.hidden, 4);
  console.log('signed-in home: hidden', hidden(w).join(','));

  // Signed out
  ({ w } = await page({ url: 'https://www.youtube.com/', store,
    body: '<ytd-masthead><ytd-button-renderer><a href="https://accounts.google.com/ServiceLogin?x">Sign in</a></ytd-button-renderer></ytd-masthead>' + feed }));
  assert.ok(w.document.documentElement.classList.contains('sf-out'));
  assert.equal(w.document.getElementById('sf-block'), null, 'signed out: no overlay (sent to You page instead)');
  assert.equal(hidden(w).length, 0, 'signed out: no filtering');
  assert.equal(w.document.getElementById('sf-pill'), null);
  console.log('signed-out home: no filtering, redirected to /feed/you');

  // Leftover sign-in cookie, but YouTube's page says LOGGED_IN:false -> treated as signed out
  ({ w } = await page({ url: 'https://m.youtube.com/', cookie: 'SAPISID=stale', store,
    body: '<script>ytcfg.set({"LOGGED_IN":false})</script>' + feed }));
  assert.equal((await w.__msg({ type: 'sf-status' })).signedIn, false, 'ytcfg LOGGED_IN wins over cookie');
  assert.equal(hidden(w).length, 0, 'signed out: no filtering');
  console.log('stale cookie + LOGGED_IN:false: signed out');

  // Signed-out watch page is blocked
  ({ w } = await page({ url: 'https://www.youtube.com/watch?v=zz', store, body: '<video></video><ytd-watch-metadata><h1>T</h1></ytd-watch-metadata>' }));
  assert.equal(w.document.getElementById('sf-block'), null, 'signed-out watch page: redirected, no overlay');
  // Signed-in watch page of denied channel is blocked, normal channel is not
  ({ w } = await page({ url: 'https://m.youtube.com/watch?v=zz', cookie: 'SAPISID=1', store: Object.assign({ denyChannels: ['@bad'] }, store),
    body: '<video></video><ytm-slim-owner-renderer><a href="/@bad">Bad</a></ytm-slim-owner-renderer>' }));
  assert.equal(w.document.getElementById('sf-block').dataset.reason, 'deny-channel');
  const st2 = await w.__msg({ type: 'sf-status' });
  assert.equal(st2.video.channelHandle, 'bad');
  ({ w } = await page({ url: 'https://m.youtube.com/watch?v=zz', cookie: 'SAPISID=1', store,
    body: '<video></video><ytm-slim-owner-renderer><a href="/@good">Good</a></ytm-slim-owner-renderer>' }));
  assert.equal(w.document.getElementById('sf-block'), null);
  // 18+ video is blocked (YouTube age gate shown)
  ({ w } = await page({ url: 'https://www.youtube.com/watch?v=zz', cookie: 'SAPISID=1', store,
    body: '<video></video><ytd-video-owner-renderer><a href="/@good">Good</a></ytd-video-owner-renderer><yt-playability-error-supported-renderers>Sign in to confirm your age</yt-playability-error-supported-renderers>' }));
  assert.equal(w.document.getElementById('sf-block').dataset.reason, 'age-restricted');
  assert.ok(/(^|;\s*)PREF=[^;]*f2=8000000/.test(w.document.cookie), 'Restricted Mode cookie set');
  console.log('watch pages: block/allow correct');

  // Subscriptions sync from /feed/channels
  let r = await page({ url: 'https://www.youtube.com/feed/channels', cookie: 'SAPISID=1', store,
    body: '<ytd-channel-renderer><a href="/@tomscott"><span id="channel-title"><span id="text">Tom Scott</span></span></a></ytd-channel-renderer>' });
  await new Promise(res => setTimeout(res, 1800));
  assert.equal(r.data.subs['@tomscott'].name, 'Tom Scott');
  console.log('subscriptions learned:', JSON.stringify(r.data.subs));

  // Settings change re-filters live
  ({ w } = await page({ url: 'https://www.youtube.com/', cookie: 'SAPISID=abc', store,
    body: '<ytd-masthead><button id="avatar-btn"></button></ytd-masthead>' + feed }));
  await w.browser.storage.local.set({ allowChannels: ['@veritasium', 'Kurzgesagt – In a Nutshell', 'Random Guy'] });
  await new Promise(res => setTimeout(res, 400));
  assert.ok(!hidden(w).includes('a2'));
  console.log('live update ok');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

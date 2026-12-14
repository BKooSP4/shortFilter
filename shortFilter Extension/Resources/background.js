// shortFilter – background: fill in default settings on install.
const api = typeof browser !== "undefined" ? browser : chrome;
const DEFAULTS = {
  enabled: true, signInMode: "auto", blockSignedOut: true, hideShorts: true, restrictedMode: true, useHistory: true,
  useSubscriptions: true, showWatched: true, filterSearch: false,
  allowChannels: [], allowKeywords: [], denyChannels: [], denyKeywords: [], learned: {}, subs: {}
};
api.runtime.onInstalled.addListener(async () => {
  const stored = await api.storage.local.get(null);
  const missing = {};
  Object.keys(DEFAULTS).forEach(k => { if (stored[k] === undefined) missing[k] = DEFAULTS[k]; });
  if (Object.keys(missing).length) await api.storage.local.set(missing);
});

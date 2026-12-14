// shortFilter – background: fill in default settings on install / update and drop settings that are no longer used.
const api = typeof browser !== "undefined" ? browser : chrome;
const DEFAULTS = {
  enabled: true, signInMode: "auto", blockSignedOut: true, hideShorts: true, restrictedMode: true,
  denyChannels: [], denyKeywords: [], allowOnly: false, allowChannels: [], allowKeywords: [],
  pinSalt: "", pinHash: ""
};
const OBSOLETE_KEYS = ["learned", "subs", "useHistory", "useSubscriptions",
                       "showWatched", "filterSearch"];
api.runtime.onInstalled.addListener(async () => {
  const stored = await api.storage.local.get(null);
  const missing = {};
  Object.keys(DEFAULTS).forEach(k => { if (stored[k] === undefined) missing[k] = DEFAULTS[k]; });
  if (Object.keys(missing).length) await api.storage.local.set(missing);
  const old = OBSOLETE_KEYS.filter(k => stored[k] !== undefined);
  if (old.length) await api.storage.local.remove(old);
});

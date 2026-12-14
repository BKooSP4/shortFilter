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

// ---------- free trial / purchase ----------
// The app keeps the purchase and trial start in an App Group; the native handler reads it.
const LICENSE_TTL = 30 * 60 * 1000;
async function refreshLicense(force) {
  const { license } = await api.storage.local.get("license");
  if (!force && license && Date.now() - (license.checked || 0) < LICENSE_TTL) return license;
  try {
    const r = await api.runtime.sendNativeMessage("application.id", { type: "license" });
    if (r && typeof r.unlocked === "boolean") {
      const fresh = { unlocked: r.unlocked, trialStart: r.trialStart, trialDays: r.trialDays, checked: Date.now() };
      await api.storage.local.set({ license: fresh });
      return fresh;
    }
  } catch (e) { /* app not reachable: keep what we had */ }
  return license || null;
}
api.runtime.onInstalled.addListener(() => { refreshLicense(true); });
if (api.runtime.onStartup) api.runtime.onStartup.addListener(() => { refreshLicense(true); });
api.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "sf-license") return refreshLicense(!!msg.force);
});

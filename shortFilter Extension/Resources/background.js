// TubeSieve – background: fill in default settings on install / update and drop settings that are no longer used.
const api = typeof browser !== "undefined" ? browser : chrome;
const DEFAULTS = {
  enabled: true, signInMode: "auto", blockSignedOut: true, hideShorts: true, restrictedMode: true,
  denyChannels: [], denyKeywords: [], allowOnly: false, allowChannels: [], allowKeywords: [],
  pinSalt: "", pinHash: ""
};
const OBSOLETE_KEYS = ["learned", "subs", "useHistory", "useSubscriptions",
                       "showWatched", "filterSearch"];

// ---------- reinstall: forget the PIN ----------
// Safari keeps storage.local when the app is deleted, so a forgotten PIN would come back with a reinstall.
// The app's install ID is deleted with the app: a different ID means a reinstall, and everything is cleared.
// Stored installId: undefined = saved by a version without install IDs; "" = PIN made while the ID was unknown.
function isReinstall(stored, now) {
  if (stored.installId === undefined) return !!stored.pinHash && !now.upgraded;
  return stored.installId !== "" && stored.installId !== now.installId;
}
async function checkInstallNow() {
  let now = null;
  try { now = await api.runtime.sendNativeMessage("application.id", { type: "install" }); } catch (e) { /* keep the PIN */ }
  if (!now || !now.installId) return;
  const stored = await api.storage.local.get(null);
  if (stored.installId === now.installId) return;
  if (isReinstall(stored, now)) {
    await api.storage.local.clear();
    await api.storage.local.set(Object.assign({}, DEFAULTS, { installId: now.installId }));
  } else {
    await api.storage.local.set({ installId: now.installId });
  }
}
// One at a time: the popup and onInstalled can ask together.
let installCheck = Promise.resolve();
function checkInstall() {
  installCheck = installCheck.then(checkInstallNow).catch(() => {});
  return installCheck;
}
if (api.runtime.onStartup) api.runtime.onStartup.addListener(() => { checkInstall(); });

api.runtime.onInstalled.addListener(async () => {
  await checkInstall();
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
  if (msg && msg.type === "sf-install") return checkInstall().then(() => true);
  if (msg && msg.type === "sf-license") return refreshLicense(!!msg.force);
});

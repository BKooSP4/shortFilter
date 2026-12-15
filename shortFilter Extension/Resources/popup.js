// TubeSieve – popup: PIN lock, block list and settings.
(function () {
  "use strict";
  const R = window.SFRules;
  const api = typeof browser !== "undefined" ? browser : chrome;
  const $ = id => document.getElementById(id);
  const TOGGLES = ["enabled", "blockSignedOut", "hideShorts", "restrictedMode"];
  const LISTS = ["denyChannels", "denyKeywords", "allowChannels", "allowKeywords"];
  const OTHER = { denyChannels: "allowChannels", allowChannels: "denyChannels" };
  const MAX_TRIES = 5, LOCKOUT_MS = 60 * 1000;
  let state = R.withDefaults({});
  let unlocked = false;
  let lockMode = "unlock";   // "unlock" | "create"
  let current = null;        // channel of the open tab: {channelHandle, channelName}
  let tabStatus = null;      // last status from the YouTube tab
  let mainChannel = null;    // channel of the open video / channel page
  let choices = [];          // channels to pick from: mainChannel first, then the page's other channels
  const same = (a, b) => (a.channelHandle && b.channelHandle) ? R.norm(a.channelHandle) === R.norm(b.channelHandle)
                                                              : R.norm(a.channelName) === R.norm(b.channelName);      // what we last put into the add boxes, so we never overwrite typing

  let license = null;         // purchase / trial state from the app (see background.js)
  async function load() {
    const stored = await api.storage.local.get(null);
    license = stored.license || null;
    state = R.withDefaults(stored);
    if (unlocked) render();
  }
  function save(patch) {
    Object.assign(state, patch);
    return api.storage.local.set(patch).then(render);
  }

  // ---------- PIN lock ----------
  async function sha256(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  }
  function newSalt() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, "0")).join("");
  }
  function showLock(mode, msg) {
    lockMode = mode;
    unlocked = false;
    $("main").hidden = true;
    $("lock").hidden = false;
    $("pin").value = ""; $("pin2").value = "";
    $("pin2").hidden = mode !== "create";
    $("lock-msg").textContent = msg || (mode === "create" ? "Create a PIN (4–8 digits)" : "Enter your PIN");
    $("lock-btn").textContent = mode === "create" ? "Set PIN" : "Unlock";
    $("lock-hint").textContent = mode === "create"
      ? "You'll need this PIN every time you open TubeSieve. If you forget it, delete and reinstall the TubeSieve app (your block list will be lost)."
      : "";
    $("lock-err").textContent = "";
    // No auto-focus: on iOS, focusing a field while the popup opens closes the popup.
  }
  function openMain() {
    unlocked = true;
    $("lock").hidden = true;
    $("main").hidden = false;
    render();
    queryTab();
    // Ask the app for the latest purchase state (e.g. just bought or restored).
    try { api.runtime.sendMessage({ type: "sf-license", force: true }).then(l => { if (l) { license = l; render(); } }, () => {}); } catch (e) {}
  }

  $("lock-form").addEventListener("submit", async e => {
    e.preventDefault();
    const err = $("lock-err");
    const pin = $("pin").value.trim();
    if (lockMode === "create") {
      if (!/^\d{4,8}$/.test(pin)) { err.textContent = "Use 4 to 8 digits."; return; }
      if (pin !== $("pin2").value.trim()) { err.textContent = "The two PINs don't match."; return; }
      const salt = newSalt();
      await api.storage.local.set({ pinSalt: salt, pinHash: await sha256(salt + ":" + pin), pinFails: 0, pinLockUntil: 0 });
      await load();
      openMain();
      return;
    }
    const st = await api.storage.local.get(["pinSalt", "pinHash", "pinFails", "pinLockUntil"]);
    const wait = (st.pinLockUntil || 0) - Date.now();
    if (wait > 0) { err.textContent = "Too many wrong PINs. Try again in " + Math.ceil(wait / 1000) + " s."; return; }
    if (await sha256((st.pinSalt || "") + ":" + pin) === st.pinHash) {
      await api.storage.local.set({ pinFails: 0, pinLockUntil: 0 });
      openMain();
      return;
    }
    const fails = (st.pinFails || 0) + 1;
    const lock = fails >= MAX_TRIES;
    await api.storage.local.set({ pinFails: lock ? 0 : fails, pinLockUntil: lock ? Date.now() + LOCKOUT_MS : 0 });
    $("pin").value = "";
    err.textContent = lock ? "Too many wrong PINs. Try again in 60 s." : "Wrong PIN.";
  });
  $("change-pin").addEventListener("click", () => showLock("create", "Choose a new PIN (4–8 digits)"));

  // ---------- block list ----------
  function listItem(label, onRemove) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = label;
    const x = document.createElement("button");
    x.textContent = "×"; x.title = "Remove";
    x.addEventListener("click", onRemove);
    li.append(span, x);
    return li;
  }
  // Search boxes above the Block and Allow lists: they narrow the shown entries of that tab only.
  const listQuery = { deny: "", allow: "" };
  function renderList(key) {
    const ul = $(key); ul.innerHTML = "";
    const arr = state[key];
    const scope = key.indexOf("deny") === 0 ? "deny" : "allow";
    const q = R.norm(listQuery[scope]);
    const shown = arr.map((v, i) => ({ v, i })).filter(x => !q || R.norm(x.v).indexOf(q) !== -1);
    if (!arr.length) {
      const li = document.createElement("li"); li.className = "empty";
      li.textContent = scope === "deny" ? "Nothing blocked yet" : "Nothing allowed yet"; ul.append(li);
      return;
    }
    if (!shown.length) {
      const li = document.createElement("li"); li.className = "empty";
      li.textContent = "No match for “" + listQuery[scope].trim() + "”"; ul.append(li);
      return;
    }
    shown.forEach(({ v, i }) => ul.append(listItem(v, () => removeAt(key, i))));
  }
  // Same path the X button uses: remove one entry and save.
  function removeAt(key, i) {
    const copy = state[key].slice(); copy.splice(i, 1);
    return save({ [key]: copy });
  }
  // Reset calls removeAt(key, 0) until the list is empty, one save per entry.
  function clearList(key) {
    if (!state[key].length) return Promise.resolve();
    return removeAt(key, 0).then(() => clearList(key));
  }
  document.querySelectorAll(".list-search").forEach(input => {
    input.addEventListener("input", () => {
      listQuery[input.dataset.scope] = input.value;
      LISTS.forEach(renderList);
    });
  });
  function render() {
    if (!unlocked) return;
    TOGGLES.forEach(k => { $(k).checked = !!state[k]; });
    $("signInMode").value = state.signInMode;
    LISTS.forEach(renderList);
    $("allowOnly").checked = !!state.allowOnly;
    $("allow-hint").textContent = state.allowOnly
      ? "On: when signed in, only these channels and keywords show. Everything else is hidden, so you may miss other good channels."
      : "Off: this list is saved but not used, and everything except blocked channels shows. Turn it on to show only these channels.";
    renderCounts();
    renderStatus();
    renderCurrent();
  }
  // "12 channels · 3 keywords" under each tab. render() runs after every save, so this also updates after Reset.
  function countText(keys) {
    const ch = state[keys[0]].length, kw = state[keys[1]].length;
    return ch + (ch === 1 ? " channel" : " channels") + " · " + kw + (kw === 1 ? " keyword" : " keywords");
  }
  function renderCounts() {
    $("deny-count").textContent = "Total: " + countText(["denyChannels", "denyKeywords"]);
    $("allow-count").textContent = "Total: " + countText(["allowChannels", "allowKeywords"]);
  }
  function addTo(key, value) {
    value = (value || "").trim();
    if (!value) return;
    if (state[key].some(v => R.norm(v) === R.norm(value))) return;
    const patch = { [key]: state[key].concat(value) };
    // A channel can't be on both lists: adding it to one removes it from the other.
    const other = OTHER[key];
    if (other) {
      const item = /^@/.test(value) ? { channelHandle: value.slice(1), channelName: "" } : { channelHandle: "", channelName: value };
      patch[other] = state[other].filter(e => !R.channelMatches(e, item) && R.norm(e) !== R.norm(value));
    }
    return save(patch);
  }

  // Channels are added from the channel card above; these boxes take keywords only.
  document.querySelectorAll("form.add").forEach(f => {
    f.addEventListener("submit", e => {
      e.preventDefault();
      addTo(f.dataset.list + "Keywords", f.value.value);
      f.value.value = "";
    });
  });

  $("allowOnly").addEventListener("change", e => {
    $("allow-err").textContent = "";
    if (e.target.checked && !state.allowChannels.length && !state.allowKeywords.length) {
      e.target.checked = false;
      $("allow-err").textContent = "Add at least one channel first, or everything will be hidden.";
      return;
    }
    if (!e.target.checked) return save({ allowOnly: false });
    // Turning it on hides everything else, recommendations included: ask first.
    e.target.checked = false;
    $("confirm-allow").hidden = false;
  });
  function closeAllowConfirm(turnOn) {
    $("confirm-allow").hidden = true;
    if (turnOn) save({ allowOnly: true });
  }
  $("ca-ok").addEventListener("click", () => closeAllowConfirm(true));
  $("ca-cancel").addEventListener("click", () => closeAllowConfirm(false));
  $("confirm-allow").addEventListener("click", e => { if (e.target === e.currentTarget) closeAllowConfirm(false); });
  TOGGLES.forEach(k => $(k).addEventListener("change", e => save({ [k]: e.target.checked })));
  $("signInMode").addEventListener("change", e => save({ signInMode: e.target.value }));

  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("active", x === b));
    document.querySelectorAll(".tab").forEach(t => { t.hidden = t.id !== "tab-" + b.dataset.tab; });
  }));

  // Export / import the block list
  // Reset buttons (lists and everything) ask first with Cancel / Reset in the confirm dialog.
  // Reset one tab's lists (channels and keywords). Asks first with Cancel / Reset; the allow-only setting is kept.
  let resetScope = null;
  $("reset-all").addEventListener("click", () => {
    resetScope = "all";
    $("cr-title").textContent = "Reset everything?";
    $("cr-text").textContent = "This resets every block and allow list, and all settings to their defaults. Your PIN stays the same.";
    $("confirm-reset").hidden = false;
  });
  // Resets all settings except the PIN. The four lists are emptied one entry at a time (same path as the X button);
  // other settings are saved in one write.
  function resetEverything() {
    const d = R.withDefaults({});
    const patch = {};
    Object.keys(d).forEach(k => { if (k !== "pinSalt" && k !== "pinHash") patch[k] = d[k]; });
    const lists = ["denyChannels", "denyKeywords", "allowChannels", "allowKeywords"];
    lists.forEach(k => delete patch[k]);
    return save(patch).then(() => lists.reduce((p, k) => p.then(() => clearList(k)), Promise.resolve()));
  }
  document.querySelectorAll(".reset-list").forEach(btn => {
    btn.addEventListener("click", () => {
      resetScope = btn.dataset.scope;
      const deny = resetScope === "deny";
      $("cr-title").textContent = deny ? "Reset block list?" : "Reset allow list?";
      let text = deny
        ? "This removes every blocked channel and keyword. Their videos will show again."
        : "This removes every channel and keyword on your Allow list.";
      if (!deny && state.allowOnly) text += " Only show channels on this list is on, so everything will be hidden until you add channels again.";
      $("cr-text").textContent = text;
      $("confirm-reset").hidden = false;
    });
  });
  function closeReset(ok) {
    $("confirm-reset").hidden = true;
    if (ok && resetScope === "all") {
      resetEverything();
    } else if (ok && resetScope) {
      const keys = resetScope === "deny" ? ["denyChannels", "denyKeywords"] : ["allowChannels", "allowKeywords"];
      keys.reduce((p, k) => p.then(() => clearList(k)), Promise.resolve());
    }
    resetScope = null;
  }
  $("cr-ok").addEventListener("click", () => closeReset(true));
  $("cr-cancel").addEventListener("click", () => closeReset(false));
  $("confirm-reset").addEventListener("click", e => { if (e.target === e.currentTarget) closeReset(false); });

  // Lists move as a .json file: Export opens the share sheet (AirDrop, Files, Mail…), Import opens a file picker.
  function ioMessage(text) {
    const m = $("io-msg"); m.textContent = text; m.hidden = !text;
  }
  $("export").addEventListener("click", async () => {
    const out = {};
    LISTS.forEach(k => { out[k] = state[k]; });
    const stamp = new Date().toISOString().slice(0, 10);
    const file = new File([JSON.stringify(out, null, 1)], "TubeSieve-lists-" + stamp + ".json", { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "TubeSieve lists" });
        ioMessage("Lists exported.");
      } catch (e) {
        if (e.name !== "AbortError") ioMessage("Could not export: " + e.message);
      }
      return;
    }
    ioMessage("Sharing files isn't available here. Update to a recent iOS version and try again.");
  });
  $("import").addEventListener("click", () => {
    $("import-file").value = "";
    $("import-file").click();
  });
  // After an import, a popup shows how many block and allow entries were new, and the totals now.
  const IMPORT_GROUPS = [
    { label: "Block", keys: ["denyChannels", "denyKeywords"] },
    { label: "Allow", keys: ["allowChannels", "allowKeywords"] }
  ];
  function showImportResult(added) {
    const box = $("id-rows");
    box.innerHTML = "";
    IMPORT_GROUPS.forEach(g => {
      const n = g.keys.reduce((s, k) => s + (added[k] || 0), 0);
      const total = g.keys.reduce((s, k) => s + state[k].length, 0);
      const row = document.createElement("div");
      row.className = "id-row";
      const text = document.createElement("div");
      const title = document.createElement("b"); title.textContent = g.label;
      const sub = document.createElement("small");
      sub.textContent = countText(g.keys) + " in total";
      text.append(title, sub);
      const num = document.createElement("span");
      num.className = "id-new" + (n ? "" : " zero");
      num.textContent = n ? "+" + n + " new" : "No new entries";
      row.append(text, num);
      box.append(row);
    });
    $("import-done").hidden = false;
  }
  $("id-ok").addEventListener("click", () => { $("import-done").hidden = true; });
  $("import-done").addEventListener("click", e => { if (e.target === e.currentTarget) $("import-done").hidden = true; });
  $("import-file").addEventListener("change", async e => {
    const f = e.target.files[0];
    if (!f) return;
    ioMessage("");
    try {
      const data = JSON.parse(await f.text()), patch = {}, added = {};
      LISTS.forEach(k => {
        if (Array.isArray(data[k])) {
          const merged = Array.from(new Set(state[k].concat(data[k].map(String))));
          added[k] = merged.length - state[k].length;
          patch[k] = merged;
        }
      });
      if (!Object.keys(patch).length) throw new Error("no lists found in this file");
      await save(patch);
      showImportResult(added);
    } catch (err) {
      ioMessage("Could not import that file: " + err.message);
    }
  });

  // ---------- current tab: status + one-tap block ----------
  let checked = new Set();   // indexes into choices that are ticked
  const itemOf = c => ({ channelHandle: c.channelHandle || "", channelName: c.channelName || "" });
  const labelOf = c => c.channelHandle ? "@" + c.channelHandle : (c.channelName || "");
  const onList = (key, c) => state[key].some(e => R.channelMatches(e, itemOf(c)));
  function chLabel(c) {
    const name = c.channelName || "", h = c.channelHandle ? "@" + c.channelHandle : "";
    if (name && /^UC[\w-]{20,}$/.test(c.channelHandle || "")) return name;   // a raw channel ID tells you nothing
    return name && h && R.norm(name) !== R.norm(c.channelHandle) ? name + "  " + h : (h || name);
  }
  function selectedChannels() {
    if (choices.length) return [...checked].sort((a, b) => a - b).map(i => choices[i]);
    return current && (current.channelHandle || current.channelName) ? [current] : [];
  }
  // One row per channel: tick as many as you like, then Allow or Block them all at once.
  function renderPicker() {
    const box = $("pick");
    box.hidden = !choices.length;
    $("pick-bulk").hidden = choices.length < 2;
    $("pick-all").disabled = checked.size === choices.length;
    $("pick-none").disabled = checked.size === 0;
    box.innerHTML = "";
    choices.forEach((c, i) => {
      const row = document.createElement("label");
      row.className = "pickrow";
      const cb = document.createElement("input");
      cb.type = "checkbox"; cb.checked = checked.has(i);
      cb.addEventListener("change", () => {
        if (cb.checked) checked.add(i); else checked.delete(i);
        current = selectedChannels()[0] || null;
        renderCurrent();
      });
      const name = document.createElement("span");
      name.className = "pickname"; name.textContent = chLabel(c);
      row.append(cb, name);
      const tag = onList("denyChannels", c) ? ["blocked", "deny"] : onList("allowChannels", c) ? ["allowed", "allow"]
        : c.collab ? ["collab", "collab"] : c.hidden ? ["hidden", "hidden"] : null;
      if (tag) { const t = document.createElement("span"); t.className = "picktag " + tag[1]; t.textContent = tag[0]; row.append(t); }
      if (c.hidden) row.classList.add("hidden-row");
      if (mainChannel && i === 0) row.classList.add("main");
      box.append(row);
    });
  }
  function renderCurrent() {
    const box = $("current");
    box.hidden = false;
    renderPicker();
    const sel = selectedChannels();
    const n = sel.length;
    $("allow-current").disabled = $("deny-current").disabled = !n;
    $("current-label").textContent = !choices.length && !n ? "Channel"
      : mainChannel ? (tabStatus && tabStatus.video ? "This video's channel" : "This channel") + (choices.length > 1 ? " + page" : "")
      : "On screen, top first";
    $("current-name").hidden = choices.length > 0;
    if (!choices.length && !n) {
      $("current-name").textContent = "Open a video or channel on YouTube, then open TubeSieve to allow or block it here.";
      $("current-name").classList.add("muted");
    }
    const what = n > 1 ? n + " channels" : "channel";
    const allBlocked = n && sel.every(c => onList("denyChannels", c));
    const allAllowed = n && sel.every(c => onList("allowChannels", c));
    $("deny-current").textContent = allBlocked ? "Unblock " + what : "Block " + what;
    $("allow-current").textContent = allAllowed ? "Remove " + what + " from Allow" : "Allow " + what;
  }
  // If every ticked channel is already on the list, take them off; otherwise put them all on (and off the other list).
  function applyTo(key) {
    const sel = selectedChannels();
    if (!sel.length) return;
    const other = OTHER[key];
    const matchesAny = e => sel.some(c => R.channelMatches(e, itemOf(c)));
    if (sel.every(c => onList(key, c))) return save({ [key]: state[key].filter(e => !matchesAny(e)) });
    const add = sel.filter(c => !onList(key, c)).map(labelOf);
    return save({ [key]: state[key].concat(add), [other]: state[other].filter(e => !matchesAny(e)) });
  }
  function setChecked(all) {
    checked = new Set(all ? choices.map((_, i) => i) : []);
    current = selectedChannels()[0] || null;
    renderCurrent();
  }
  $("pick-all").addEventListener("click", () => setChecked(true));
  $("pick-none").addEventListener("click", () => setChecked(false));
  $("allow-current").addEventListener("click", () => applyTo("allowChannels"));
  $("deny-current").addEventListener("click", () => applyTo("denyChannels"));

  function renderLicense() {
    const lic = R.licenseState(license, Date.now());
    const box = $("license");
    box.hidden = lic.state !== "trial" && lic.state !== "expired";
    box.classList.toggle("ended", lic.state === "expired");
    $("enabled").disabled = lic.state === "expired";
    if (lic.state === "trial") {
      $("license-title").textContent = "Free trial · " + lic.daysLeft + (lic.daysLeft === 1 ? " day left" : " days left");
      $("license-msg").textContent = "Unlock TubeSieve for good with a one-time purchase.";
      $("license-btn").textContent = "Unlock";
    } else if (lic.state === "expired") {
      $("license-title").textContent = "Your free trial has ended";
      $("license-msg").textContent = "Filtering is paused. Unlock TubeSieve with a one-time purchase, or restore it if you already bought it.";
      $("license-btn").textContent = "Open TubeSieve app";
    }
    return lic;
  }
  // Purchases happen in the app; Safari asks before opening it.
  $("license-btn").addEventListener("click", () => {
    const url = "shortfilter://unlock";
    if (activeTab) api.tabs.update(activeTab.id, { url }).catch(() => api.tabs.create({ url }));
    else api.tabs.create({ url });
    window.close();
  });

  function renderStatus() {
    const lic = renderLicense();
    const res = tabStatus;
    if (lic.state === "expired") {
      $("status").dataset.state = "warn";
      $("status").innerHTML = "<b>Paused</b> — the free trial has ended, so YouTube isn't being filtered.";
      return;
    }
    if (!res) return;
    const who = res.signedIn ? (state.allowOnly ? "<b>Signed in</b> — showing only your Allow list."
                                                : "<b>Signed in</b> — showing everything except Shorts and blocked channels.")
                             : "<b>Signed out</b> — " + (state.blockSignedOut ? "YouTube opens the “You” page so you can sign in." : "blocking is off.");
    $("status").dataset.state = res.signedIn && state.enabled ? "on" : "off";
    $("status").innerHTML = who + (res.signedIn && res.stats ? " " + res.stats.hidden + " hidden on this page." : "");
  }

  const YT_ORIGINS = ["*://www.youtube.com/*", "*://m.youtube.com/*", "*://youtube.com/*"];
  let activeTab = null;
  // The YouTube page didn't answer: say why, and offer what fixes it.
  async function showNoAnswer() {
    const url = activeTab && activeTab.url || "";
    const onYouTube = !url || /^https?:\/\/([a-z0-9-]+\.)?youtube\.com\//i.test(url);
    let granted = null;
    try { granted = await api.permissions.contains({ origins: YT_ORIGINS }); } catch (e) { /* not supported */ }
    $("fix").hidden = false;
    $("status").dataset.state = "warn";
    $("grant").hidden = granted !== false;
    $("reload").hidden = !onYouTube || !activeTab;
    if (url && !onYouTube) {
      $("status").textContent = "This tab isn't YouTube.";
      $("fix-msg").textContent = "Open m.youtube.com in this tab, then open TubeSieve again.";
      $("reload").hidden = true;
    } else if (granted === false) {
      $("status").textContent = "TubeSieve isn't allowed on YouTube yet, so it can't filter or read this page.";
      $("fix-msg").textContent = "Tap “Allow on YouTube” and choose Always Allow. Or go to Settings › Apps › Safari › Extensions › TubeSieve and set youtube.com to Allow.";
    } else {
      $("status").textContent = "TubeSieve isn't running on this page yet.";
      $("fix-msg").textContent = "Reload the page. If this keeps happening, check Settings › Apps › Safari › Extensions › TubeSieve: it must be on, and youtube.com set to Allow.";
    }
  }
  $("grant").addEventListener("click", async () => {
    try {
      const ok = await api.permissions.request({ origins: YT_ORIGINS });
      if (ok && activeTab) api.tabs.reload(activeTab.id);
      window.close();
    } catch (e) { $("fix-msg").textContent = "Set youtube.com to Allow in Settings › Apps › Safari › Extensions › TubeSieve."; }
  });
  $("reload").addEventListener("click", () => { if (activeTab) api.tabs.reload(activeTab.id); window.close(); });

  async function queryTab() {
    let res = null;
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      activeTab = tab || null;
      if (tab) res = await api.tabs.sendMessage(tab.id, { type: "sf-status" });
    } catch (e) { res = null; }
    if (!res) { showNoAnswer(); return; }
    $("fix").hidden = true;
    {
      tabStatus = res;
      renderStatus();
      const v = res.video || res.channel;
      mainChannel = v && (v.channelHandle || v.channelName) ? { channelHandle: v.channelHandle, channelName: v.channelName } : null;
      // Main channel, then the video's collaborators, then the other channels on the page (no repeats).
      const collabs = ((v && v.collaborators) || []).map(c => Object.assign({ collab: true }, c));
      choices = [];
      for (const c of (mainChannel ? [mainChannel] : []).concat(collabs, res.channels || [])) {
        if (choices.some(x => same(x, c))) continue;
        choices.push(c);
      }
      // The video you're watching, or else the topmost video on screen, is picked for you.
      current = mainChannel || choices[0] || null;
      checked = new Set(choices.length ? [0] : []);
      renderCurrent();
    }
  }

  load().then(() => showLock(state.pinHash ? "unlock" : "create"));
  api.storage.onChanged.addListener(() => { load(); });
})();

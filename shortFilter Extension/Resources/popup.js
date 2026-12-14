// shortFilter – popup: PIN lock, block list and settings.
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
  let lastPrefill = "";
  let tabStatus = null;      // last status from the YouTube tab      // what we last put into the add boxes, so we never overwrite typing

  async function load() {
    state = R.withDefaults(await api.storage.local.get(null));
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
      ? "You'll need this PIN every time you open shortFilter. If you forget it, delete and reinstall the shortFilter app (your block list will be lost)."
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
  function renderList(key) {
    const ul = $(key); ul.innerHTML = "";
    const arr = state[key];
    if (!arr.length) {
      const li = document.createElement("li"); li.className = "empty";
      li.textContent = key.indexOf("deny") === 0 ? "Nothing blocked yet" : "Nothing allowed yet"; ul.append(li);
      return;
    }
    arr.forEach((v, i) => ul.append(listItem(v, () => {
      const copy = state[key].slice(); copy.splice(i, 1); save({ [key]: copy });
    })));
  }
  function render() {
    if (!unlocked) return;
    TOGGLES.forEach(k => { $(k).checked = !!state[k]; });
    $("signInMode").value = state.signInMode;
    LISTS.forEach(renderList);
    $("allowOnly").checked = !!state.allowOnly;
    $("allow-hint").textContent = state.allowOnly
      ? "On: when signed in, only these channels and keywords show. Everything else is hidden, so you may miss other good channels."
      : "Off: this list is saved but not used, and everything except blocked channels shows. Turn it on to show only these channels.";
    renderStatus();
    renderCurrent();
    prefill();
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

  document.querySelectorAll("form.add").forEach(f => {
    f.addEventListener("submit", e => {
      e.preventDefault();
      addTo(f.dataset.list + f.kind.value, f.value.value);
      f.value.value = "";
      prefill();
    });
    f.kind.addEventListener("change", () => {
      if (f.kind.value !== "Channels" && f.value.value === lastPrefill) f.value.value = "";
      prefill();
    });
  });

  // The channel you're watching is filled in for you, so you only tap Add.
  function currentLabel() {
    if (!current) return "";
    return current.channelHandle ? "@" + current.channelHandle : (current.channelName || "");
  }
  function prefill() {
    const label = currentLabel();
    document.querySelectorAll("form.add").forEach(f => {
      const key = f.dataset.list + "Channels";
      const listed = label && state[key].some(v => R.norm(v) === R.norm(label));
      const want = f.kind.value === "Channels" && label && !listed ? label : "";
      if (f.value.value === "" || f.value.value === lastPrefill) f.value.value = want;
    });
    lastPrefill = label;
  }

  $("allowOnly").addEventListener("change", e => {
    $("allow-err").textContent = "";
    if (e.target.checked && !state.allowChannels.length && !state.allowKeywords.length) {
      e.target.checked = false;
      $("allow-err").textContent = "Add at least one channel first, or everything will be hidden.";
      return;
    }
    save({ allowOnly: e.target.checked });
  });
  TOGGLES.forEach(k => $(k).addEventListener("change", e => save({ [k]: e.target.checked })));
  $("signInMode").addEventListener("change", e => save({ signInMode: e.target.value }));

  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("active", x === b));
    document.querySelectorAll(".tab").forEach(t => { t.hidden = t.id !== "tab-" + b.dataset.tab; });
  }));

  // Export / import the block list
  $("export").addEventListener("click", () => {
    const io = $("io"); io.hidden = false;
    const out = {};
    LISTS.forEach(k => { out[k] = state[k]; });
    io.value = JSON.stringify(out, null, 1); io.select();
  });
  $("import").addEventListener("click", () => {
    const io = $("io");
    if (io.hidden || !io.value.trim()) { io.hidden = false; io.value = ""; io.focus(); return; }
    try {
      const data = JSON.parse(io.value), patch = {};
      LISTS.forEach(k => {
        if (Array.isArray(data[k])) patch[k] = Array.from(new Set(state[k].concat(data[k].map(String))));
      });
      save(patch); io.value = ""; io.hidden = true;
    } catch (e) { io.value = "Could not read that: " + e.message; }
  });

  // ---------- current tab: status + one-tap block ----------
  function currentItem() { return { channelHandle: current.channelHandle, channelName: current.channelName }; }
  function renderCurrent() {
    const box = $("current");
    box.hidden = false;
    const known = !!(current && (current.channelHandle || current.channelName));
    $("allow-current").disabled = $("deny-current").disabled = !known;
    if (!known) {
      $("current-label").textContent = "Channel";
      $("current-name").textContent = "Open a video or channel on YouTube, then open shortFilter to allow or block it here.";
      $("current-name").classList.add("muted");
      $("deny-current").textContent = "Block channel";
      $("allow-current").textContent = "Allow channel";
      return;
    }
    $("current-name").classList.remove("muted");
    $("current-name").textContent = (current.channelName || "") + (current.channelHandle ? "  @" + current.channelHandle : "");
    const blocked = state.denyChannels.some(e => R.channelMatches(e, currentItem()));
    const allowed = state.allowChannels.some(e => R.channelMatches(e, currentItem()));
    $("deny-current").textContent = blocked ? "Unblock channel" : "Block channel";
    $("allow-current").textContent = allowed ? "Remove from Allow" : "Allow channel";
  }
  function toggleCurrent(key) {
    const item = currentItem();
    const rest = state[key].filter(e => !R.channelMatches(e, item));
    if (rest.length !== state[key].length) return save({ [key]: rest });
    const other = OTHER[key];
    return save({ [key]: rest.concat(currentLabel()), [other]: state[other].filter(e => !R.channelMatches(e, item)) });
  }
  $("allow-current").addEventListener("click", () => toggleCurrent("allowChannels"));
  $("deny-current").addEventListener("click", () => toggleCurrent("denyChannels"));

  function renderStatus() {
    const res = tabStatus;
    if (!res) return;
    const who = res.signedIn ? (state.allowOnly ? "<b>Signed in</b> — showing only your Allow list."
                                                : "<b>Signed in</b> — showing everything except Shorts and blocked channels.")
                             : "<b>Signed out</b> — " + (state.blockSignedOut ? "YouTube opens the “You” page so you can sign in." : "blocking is off.");
    $("status").innerHTML = who + (res.signedIn && res.stats ? " " + res.stats.hidden + " hidden on this page." : "");
  }

  async function queryTab() {
    const status = $("status");
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;
      const res = await api.tabs.sendMessage(tab.id, { type: "sf-status" });
      if (!res) return;
      tabStatus = res;
      renderStatus();
      const v = res.video || res.channel;
      if (v) { current = { channelHandle: v.channelHandle, channelName: v.channelName }; $("current-label").textContent = res.video ? "Channel of this video" : "This channel"; }
      renderCurrent();
      prefill();
    } catch (e) {
      status.textContent = "Open YouTube in this tab to see its status here.";
    }
  }

  load().then(() => showLock(state.pinHash ? "unlock" : "create"));
  api.storage.onChanged.addListener(() => { load(); });
})();

// shortFilter – popup: manage allow / deny lists and settings.
(function () {
  "use strict";
  const R = window.SFRules;
  const api = typeof browser !== "undefined" ? browser : chrome;
  const $ = id => document.getElementById(id);
  const TOGGLES = ["enabled", "blockSignedOut", "hideShorts", "restrictedMode", "useSubscriptions", "useHistory", "showWatched", "filterSearch"];
  let state = R.withDefaults({});
  let current = null; // channel of the open tab: {channelHandle, channelName}

  async function load() {
    state = R.withDefaults(await api.storage.local.get(null));
    render();
  }
  function save(patch) {
    Object.assign(state, patch);
    return api.storage.local.set(patch).then(render);
  }

  function listItem(label, sub, onRemove) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = label;
    if (sub) { const em = document.createElement("em"); em.textContent = " " + sub; span.append(em); }
    const x = document.createElement("button");
    x.textContent = "×"; x.title = "Remove";
    x.addEventListener("click", onRemove);
    li.append(span, x);
    return li;
  }
  function empty(ul, msg) { const li = document.createElement("li"); li.className = "empty"; li.textContent = msg; ul.append(li); }

  function renderList(key) {
    const ul = $(key); ul.innerHTML = "";
    const arr = state[key];
    if (!arr.length) return empty(ul, "Nothing yet");
    arr.forEach((v, i) => ul.append(listItem(v, "", () => {
      const copy = state[key].slice(); copy.splice(i, 1); save({ [key]: copy });
    })));
  }
  function renderMap(key) {
    const ul = $(key); ul.innerHTML = "";
    const map = state[key];
    const keys = Object.keys(map).sort((a, b) => (map[b].count || 0) - (map[a].count || 0) || (map[b].last || 0) - (map[a].last || 0));
    if (!keys.length) return empty(ul, "Nothing yet");
    keys.forEach(k => {
      const v = map[k];
      const label = v.name || ("@" + v.handle);
      const sub = (v.handle && v.name ? "@" + v.handle : "") + (v.count ? "  · " + v.count + "×" : "");
      ul.append(listItem(label, sub, () => { const m = Object.assign({}, state[key]); delete m[k]; save({ [key]: m }); }));
    });
  }

  function render() {
    TOGGLES.forEach(k => { $(k).checked = !!state[k]; });
    $("signInMode").value = state.signInMode;
    ["allowChannels", "allowKeywords", "denyChannels", "denyKeywords"].forEach(renderList);
    renderMap("learned"); renderMap("subs");
    renderCurrent();
  }

  function addTo(key, value) {
    value = (value || "").trim();
    if (!value) return;
    const list = state[key].slice();
    if (list.some(v => R.norm(v) === R.norm(value))) return;
    list.push(value);
    // Adding to one side removes it from the opposite side.
    const other = key.indexOf("allow") === 0 ? key.replace("allow", "deny") : key.replace("deny", "allow");
    const otherList = state[other].filter(v => R.norm(v) !== R.norm(value));
    return save({ [key]: list, [other]: otherList });
  }

  document.querySelectorAll("form.add").forEach(f => f.addEventListener("submit", e => {
    e.preventDefault();
    addTo(f.dataset.list + f.kind.value, f.value.value);
    f.value.value = "";
  }));
  TOGGLES.forEach(k => $(k).addEventListener("change", e => save({ [k]: e.target.checked })));
  $("signInMode").addEventListener("change", e => save({ signInMode: e.target.value }));
  $("clear-learned").addEventListener("click", () => save({ learned: {} }));
  $("clear-subs").addEventListener("click", () => save({ subs: {} }));

  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("active", x === b));
    document.querySelectorAll(".tab").forEach(t => { t.hidden = t.id !== "tab-" + b.dataset.tab; });
  }));
  document.querySelectorAll("a[target=_blank]").forEach(a => a.addEventListener("click", e => {
    e.preventDefault(); api.tabs.create({ url: a.href }); window.close();
  }));

  // Export / import
  $("export").addEventListener("click", () => {
    const io = $("io"); io.hidden = false;
    const out = {};
    ["allowChannels", "allowKeywords", "denyChannels", "denyKeywords"].forEach(k => { out[k] = state[k]; });
    io.value = JSON.stringify(out, null, 1); io.select();
  });
  $("import").addEventListener("click", () => {
    const io = $("io");
    if (io.hidden || !io.value.trim()) { io.hidden = false; io.value = ""; io.focus(); return; }
    try {
      const data = JSON.parse(io.value), patch = {};
      ["allowChannels", "allowKeywords", "denyChannels", "denyKeywords"].forEach(k => {
        if (Array.isArray(data[k])) patch[k] = Array.from(new Set(state[k].concat(data[k].map(String))));
      });
      save(patch); io.value = ""; io.hidden = true;
    } catch (e) { io.value = "Could not read that: " + e.message; }
  });

  // Current tab: status + quick allow/deny
  function renderCurrent() {
    const box = $("current");
    if (!current || !(current.channelHandle || current.channelName)) { box.hidden = true; return; }
    box.hidden = false;
    $("current-name").textContent = (current.channelName || "") + (current.channelHandle ? "  @" + current.channelHandle : "");
    const item = { channelHandle: current.channelHandle, channelName: current.channelName };
    const allowed = state.allowChannels.some(e => R.channelMatches(e, item));
    const denied = state.denyChannels.some(e => R.channelMatches(e, item));
    $("allow-current").textContent = allowed ? "Allowed ✓" : "Allow channel";
    $("deny-current").textContent = denied ? "Blocked ✓" : "Block channel";
  }
  function currentEntry() { return current.channelHandle ? "@" + current.channelHandle : current.channelName; }
  function removeMatching(key) {
    const item = { channelHandle: current.channelHandle, channelName: current.channelName };
    return state[key].filter(e => !R.channelMatches(e, item));
  }
  $("allow-current").addEventListener("click", () =>
    save({ allowChannels: removeMatching("allowChannels").concat(currentEntry()), denyChannels: removeMatching("denyChannels") }));
  $("deny-current").addEventListener("click", () =>
    save({ denyChannels: removeMatching("denyChannels").concat(currentEntry()), allowChannels: removeMatching("allowChannels") }));

  async function queryTab() {
    const status = $("status");
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;
      const res = await api.tabs.sendMessage(tab.id, { type: "sf-status" });
      if (!res) return;
      const who = res.signedIn ? "<b>Signed in</b> — showing only allowed and related content."
                               : "<b>Signed out</b> — " + (state.blockSignedOut ? "YouTube opens the “You” page so you can sign in." : "blocking is off.");
      status.innerHTML = who + (res.stats ? " " + res.stats.hidden + " hidden, " + res.stats.shown + " shown on this page." : "");
      const v = res.video || res.channel;
      if (v) { current = { channelHandle: v.channelHandle, channelName: v.channelName }; $("current-label").textContent = res.video ? "Channel of this video" : "This channel"; }
      renderCurrent();
    } catch (e) {
      status.textContent = "Open YouTube in this tab to see its status here.";
    }
  }

  load().then(queryTab);
  api.storage.onChanged.addListener(area => { load(); });
})();

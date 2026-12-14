// shortFilter – content script for YouTube (www and m.youtube.com).
// Runs at document_start; rules.js is loaded before this file and defines SFRules.
(function () {
  "use strict";
  if (window.__shortFilterLoaded) return;
  window.__shortFilterLoaded = true;

  const R = window.SFRules;
  const api = typeof browser !== "undefined" ? browser : chrome;
  const html = document.documentElement;

  // Every element that represents one video / playlist / short.
  const TILE_SEL = [
    "ytd-rich-item-renderer", "ytd-video-renderer", "ytd-compact-video-renderer", "ytd-grid-video-renderer",
    "ytd-playlist-renderer", "ytd-compact-playlist-renderer", "ytd-radio-renderer", "ytd-compact-radio-renderer",
    "ytd-reel-item-renderer", "ytd-playlist-video-renderer", "ytd-movie-renderer", "yt-lockup-view-model",
    "ytm-rich-item-renderer", "ytm-video-with-context-renderer", "ytm-compact-video-renderer", "ytm-video-card-renderer",
    "ytm-playlist-renderer", "ytm-compact-playlist-renderer", "ytm-radio-renderer", "ytm-reel-item-renderer",
    "ytm-shorts-lockup-view-model", "ytm-shorts-lockup-view-model-v2", "ytm-playlist-video-renderer", "ytm-media-item"
  ].join(",");
  // Containers that should disappear when everything inside them is hidden.
  const SHELF_SEL = [
    "ytd-rich-section-renderer", "ytd-rich-shelf-renderer", "ytd-shelf-renderer", "ytd-reel-shelf-renderer",
    "ytd-horizontal-card-list-renderer", "ytd-item-section-renderer", "ytm-rich-section-renderer",
    "ytm-reel-shelf-renderer", "ytm-shelf-renderer", "ytm-horizontal-card-list-renderer", "grid-shelf-view-model"
  ].join(",");
  const TITLE_SEL = "#video-title, #video-title-link, a#video-title, [class*='lockup-metadata-view-model'][class*='title'], " +
    ".media-item-headline, .compact-media-item-headline, h3, h4";
  const CHANNEL_LINK_SEL = "a[href^='/@'], a[href^='/channel/'], a[href^='/c/'], a[href^='/user/'], a[href*='youtube.com/@']";
  const CHANNEL_NAME_SEL = "ytd-channel-name #text, ytd-channel-name a, .ytd-channel-name, " +
    "[class*='content-metadata-view-model'][class*='metadata-text'], .media-item-byline, .compact-media-item-byline, " +
    "ytm-badge-and-byline-renderer .ytm-badge-and-byline-item-byline";
  const WATCHED_SEL = "ytd-thumbnail-overlay-resume-playback-renderer, ytm-thumbnail-overlay-resume-playback-renderer, " +
    "[class*='WatchedProgressBar'], [class*='resume-playback-progress'], .thumbnail-overlay-resume-playback-progress";

  let settings = R.withDefaults({});
  let learnedIdx = R.buildIndex({}), subsIdx = R.buildIndex({});
  let settingsVersion = 0;
  let loaded = false;
  let stats = { shown: 0, hidden: 0 };

  // ---------- sign-in detection ----------
  function cookieSignedIn() {
    return /(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID|__Secure-1PAPISID|APISID)=/.test(document.cookie || "");
  }
  function domSignedIn() {
    if (document.querySelector("#avatar-btn, ytd-topbar-menu-button-renderer #avatar-btn, " +
        "ytm-topbar-menu-button-renderer .profile-icon-img, ytm-topbar-menu-button-renderer img.yt-core-image")) return true;
    if (document.querySelector("ytd-masthead a[href*='ServiceLogin'], ytm-topbar-menu-button-renderer a[href*='ServiceLogin'], " +
        "ytd-masthead ytd-button-renderer a[href*='accounts.google.com'], .topbar-menu-button-avatar-button a[href*='ServiceLogin']")) return false;
    return null;
  }
  // YouTube's own verdict: every page carries ytcfg "LOGGED_IN":true|false in an inline script.
  // Read once per page load (it only changes with a full reload after signing in or out).
  let ytLoggedIn = null;
  function ytcfgSignedIn() {
    if (ytLoggedIn !== null) return ytLoggedIn;
    for (const s of document.scripts) {
      if (s.src) continue;
      const m = (s.textContent || "").match(/"LOGGED_IN"\s*:\s*(true|false)/);
      if (m) { ytLoggedIn = m[1] === "true"; break; }
    }
    return ytLoggedIn;
  }
  function isSignedIn() {
    if (settings.signInMode === "in") return true;
    if (settings.signInMode === "out") return false;
    const y = ytcfgSignedIn();
    if (y !== null) return y;
    const d = domSignedIn();
    return d === null ? cookieSignedIn() : d;
  }

  // ---------- page context ----------
  function currentPage() { return R.pageKind(location.pathname); }
  function pageChannelHandle() {
    return currentPage() === "channel" ? R.handleFromHref(location.pathname) : "";
  }

  function text(el) { return el ? (el.getAttribute && el.getAttribute("title")) || (el.textContent || "").trim() : ""; }

  // ---------- read one tile ----------
  function readTile(el) {
    const link = el.querySelector("a[href*='/watch?v='], a[href^='/shorts/'], a[href*='/shorts/'], a[href*='list=']");
    const href = link ? link.getAttribute("href") : "";
    const titleEl = el.querySelector(TITLE_SEL);
    let title = text(titleEl);
    if (!title && link) title = link.getAttribute("title") || link.getAttribute("aria-label") || "";
    const chLink = el.querySelector(CHANNEL_LINK_SEL);
    let channelHandle = chLink ? R.handleFromHref(chLink.getAttribute("href")) : "";
    let channelName = chLink ? (chLink.textContent || "").trim() : "";
    if (!channelName) {
      const n = el.querySelector(CHANNEL_NAME_SEL);
      channelName = n ? (n.textContent || "").trim().split(/\s[•·]\s/)[0] : "";
    }
    if (!channelHandle && !channelName && currentPage() === "channel") channelHandle = pageChannelHandle();
    const tag = el.tagName.toLowerCase();
    return {
      href,
      title: title.replace(/\s+/g, " ").trim(),
      channelName: channelName.replace(/\s+/g, " ").trim(),
      channelHandle,
      isShort: /\/shorts\//.test(href) || /reel|shorts/.test(tag),
      watched: !!el.querySelector(WATCHED_SEL),
      text: (el.textContent || "").slice(0, 600)
    };
  }

  // Pages a signed-out user may stay on: "You" (sign-in prompt) and YouTube's own sign-in / sign-out pages.
  const SIGNED_OUT_OK = /^\/(feed\/you|signin|logout)(\/|$)/;
  let redirecting = false;

  // ---------- filtering pass ----------
  let lastSignedIn = null;
  function applyHtmlClasses(signedIn) {
    const on = settings.enabled;
    html.classList.toggle("sf-on", on);
    html.classList.toggle("sf-out", on && !signedIn && settings.blockSignedOut);
    html.classList.toggle("sf-noshorts", on && settings.hideShorts);
  }

  function filterTiles() {
    if (!loaded) return;
    const signedIn = isSignedIn();
    if (signedIn !== lastSignedIn) { lastSignedIn = signedIn; settingsVersion++; }
    applyHtmlClasses(signedIn);
    const page = currentPage();
    // Signed out: no filtering at all. Send every page to "You" (/feed/you), where YouTube offers its own Sign in.
    if (settings.enabled && !signedIn && settings.blockSignedOut) {
      stats = { shown: 0, hidden: 0 };
      const pill = document.getElementById("sf-pill"); if (pill) pill.remove();
      setBlocked(null);
      if (!SIGNED_OUT_OK.test(location.pathname) && !redirecting) {
        redirecting = true;
        pauseAll();
        location.replace("/feed/you");
      }
      return;
    }
    const ctx = { signedIn, page, learnedIdx, subsIdx };
    let shown = 0, hidden = 0;
    const tiles = document.querySelectorAll(TILE_SEL);
    for (const el of tiles) {
      // Only judge the outermost tile; inner lockups follow their parent.
      if (el.parentElement && el.parentElement.closest(TILE_SEL)) continue;
      const item = readTile(el);
      const sig = settingsVersion + "|" + page + "|" + item.href + "|" + item.title + "|" + item.channelName + "|" + item.watched;
      if (el.__sfSig !== sig) {
        el.__sfSig = sig;
        const d = R.decide(item, settings, ctx);
        // New tiles stay hidden by CSS until marked data-sf-ok, so rejected ones never flash on screen.
        if (d.show) { el.removeAttribute("data-sf-hide"); el.setAttribute("data-sf-ok", ""); }
        else { el.removeAttribute("data-sf-ok"); el.setAttribute("data-sf-hide", d.reason); }
        el.__sfItem = item;
      }
      if (el.hasAttribute("data-sf-hide")) hidden++; else shown++;
    }
    // Hide shelves whose tiles are all hidden.
    for (const shelf of document.querySelectorAll(SHELF_SEL)) {
      const inner = shelf.querySelectorAll(TILE_SEL);
      if (!inner.length) continue;
      let anyVisible = false;
      for (const t of inner) { if (!t.closest("[data-sf-hide]")) { anyVisible = true; break; } }
      if (anyVisible) shelf.removeAttribute("data-sf-hide"); else shelf.setAttribute("data-sf-hide", "empty");
    }
    stats = { shown, hidden };
    learnFromPage(signedIn, page);
    handlePlayer(signedIn, page);
    updatePill(signedIn, page, hidden, shown);
  }

  // ---------- watch / shorts page ----------
  function readCurrentVideo() {
    const page = currentPage();
    const ownerLink = document.querySelector(
      "ytd-watch-metadata #owner ytd-channel-name a, ytd-watch-metadata ytd-video-owner-renderer a[href], " +
      "#owner #channel-name a, ytm-slim-owner-renderer a[href], .slim-owner-icon-and-title a[href], " +
      "ytd-reel-video-renderer[is-active] a[href^='/@'], reel-player-header-renderer a[href^='/@'], " +
      "ytm-reel-player-overlay-renderer a[href^='/@']");
    const titleEl = document.querySelector(
      "ytd-watch-metadata h1, h1.ytd-watch-metadata, #title h1, .slim-video-metadata-title, " +
      "ytm-slim-video-metadata-section-renderer h2, .slim-video-information-title");
    let channelName = ownerLink ? (ownerLink.textContent || "").trim() : "";
    if (!channelName) {
      const n = document.querySelector("ytd-watch-metadata ytd-channel-name #text, .slim-owner-channel-name, ytm-slim-owner-renderer h3");
      channelName = n ? n.textContent.trim() : "";
    }
    let channelHandle = ownerLink ? R.handleFromHref(ownerLink.getAttribute("href")) : "";
    if (!channelHandle) {
      // Newer m.youtube.com watch page: no owner link, the handle is plain text ("@name") in the subtitle line.
      for (const s of document.querySelectorAll("ytm-slim-video-metadata-section-renderer yt-video-subtitle-view-model span, " +
          "yt-video-metadata-view-model yt-video-subtitle-view-model span")) {
        const m = (s.textContent || "").trim().match(/^@([^\s@]+)$/);
        if (m) { channelHandle = m[1]; break; }
      }
    }
    const params = new URLSearchParams(location.search);
    const id = params.get("v") || (page === "shorts" ? location.pathname.split("/")[2] : "");
    return {
      id,
      title: titleEl ? titleEl.textContent.replace(/\s+/g, " ").trim() : (document.title || "").replace(/ - YouTube$/, ""),
      channelName: channelName.replace(/\s+/g, " ").trim(),
      channelHandle,
      isShort: page === "shorts",
      ageRestricted: isAgeRestricted(id)
    };
  }

  // 18+ (age-restricted) video: YouTube's age gate / Restricted Mode error, or isFamilySafe=false metadata.
  const AGE_TEXT = /confirm your age|age-restricted|age restricted|inappropriate for some users|restricted mode|연령|성인/i;
  function isAgeRestricted(id) {
    const errs = document.querySelectorAll("yt-playability-error-supported-renderers, ytd-player-error-message-renderer, " +
      "#player-error-message-container, ytm-player-error-message-renderer, .ytp-error");
    for (const e of errs) { if (!e.closest("[hidden]") && AGE_TEXT.test(e.textContent || "")) return true; }
    const fam = document.querySelector("meta[itemprop='isFamilySafe']");
    const vid = document.querySelector("meta[itemprop='videoId'], meta[itemprop='identifier']");
    return !!(id && fam && vid && vid.getAttribute("content") === id && fam.getAttribute("content") === "false");
  }

  let blockedReason = null;
  function handlePlayer(signedIn, page) {
    if (page !== "watch" && page !== "shorts") { setBlocked(null); return; }
    const video = readCurrentVideo();
    const d = R.decidePlayer(video, settings, { signedIn, page });
    setBlocked(d.block ? d.reason : null, video);
  }

  const MESSAGES = {
    "signed-out": ["Please sign in", "shortFilter works only when you're signed in to YouTube. Sign in to continue."],
    "shorts": ["Shorts are hidden", "Turn off “Hide Shorts” in the shortFilter popup to watch Shorts."],
    "deny-channel": ["Channel blocked", "This channel is on your shortFilter block list."],
    "deny-keyword": ["Video blocked", "This video matches a keyword on your shortFilter block list."],
    "age-restricted": ["Age-restricted video", "shortFilter blocks 18+ videos. Turn off “Restricted Mode” in the shortFilter popup to change this."]
  };

  function setBlocked(reason) {
    let ov = document.getElementById("sf-block");
    blockedReason = reason;
    if (!reason) { if (ov) ov.remove(); return; }
    pauseAll();
    if (ov && ov.dataset.reason === reason) return;
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "sf-block";
      (document.body || html).appendChild(ov);
    }
    ov.dataset.reason = reason;
    const m = MESSAGES[reason] || ["Blocked", "Blocked by shortFilter."];
    ov.innerHTML = "";
    const card = document.createElement("div"); card.className = "sf-card";
    const h = document.createElement("h2"); h.textContent = m[0];
    const p = document.createElement("p"); p.textContent = m[1];
    card.append(h, p);
    if (reason !== "signed-out") {
      const back = document.createElement("button"); back.className = "sf-secondary"; back.textContent = "Go back";
      back.addEventListener("click", () => { history.length > 1 ? history.back() : (location.href = "/"); });
      card.append(back);
    } else {
      const si = document.createElement("button"); si.textContent = "Sign in";
      si.addEventListener("click", () => {
        location.href = "https://accounts.google.com/ServiceLogin?service=youtube&continue=" + encodeURIComponent(location.href);
      });
      card.append(si);
    }
    ov.append(card);
  }
  function pauseAll() { document.querySelectorAll("video").forEach(v => { try { if (!v.paused) v.pause(); } catch (e) {} }); }
  document.addEventListener("play", e => {
    if (blockedReason && e.target && e.target.tagName === "VIDEO") { e.target.pause(); }
  }, true);

  // ---------- status pill ----------
  let pillTimer = null, lastPillText = "";
  function updatePill(signedIn, page, hidden, shown) {
    let msg = "";
    if (settings.enabled && !signedIn && settings.blockSignedOut && (page === "home" || page === "search"))
      msg = "shortFilter: signed out — all content hidden";
    else if (settings.enabled && signedIn && page === "home" && hidden > 0 && shown === 0)
      msg = "shortFilter: nothing on your allow list here yet — add channels or keywords in the popup";
    let pill = document.getElementById("sf-pill");
    if (!msg) { if (pill) pill.remove(); lastPillText = ""; return; }
    if (msg === lastPillText && pill) return;
    lastPillText = msg;
    if (!pill) { pill = document.createElement("div"); pill.id = "sf-pill"; (document.body || html).appendChild(pill); }
    pill.textContent = msg;
    clearTimeout(pillTimer);
    pillTimer = setTimeout(() => { const p = document.getElementById("sf-pill"); if (p) p.style.opacity = "0.55"; }, 4000);
  }

  // ---------- learning: watch history + subscriptions ----------
  let watchTimer = null, watchTimerId = "";
  const pendingLearned = {}, pendingSubs = {};
  let saveTimer = null;

  function learnFromPage(signedIn, page) {
    if (!signedIn || !settings.enabled) return;
    // A video counts as "watched" after 20 s on its page without being blocked.
    if ((page === "watch" || page === "shorts") && !blockedReason) {
      const v = readCurrentVideo();
      if (v.id && v.id !== watchTimerId && (v.channelHandle || v.channelName)) {
        watchTimerId = v.id;
        clearTimeout(watchTimer);
        watchTimer = setTimeout(() => {
          const now = readCurrentVideo();
          if (now.id === v.id && !blockedReason && (now.channelHandle || now.channelName)) {
            addChannel(pendingLearned, now);
          }
        }, 20000);
      }
    }
    // Subscriptions: sidebar guide entries and the subscriptions / channels pages.
    if (settings.useSubscriptions) {
      document.querySelectorAll("ytd-guide-section-renderer ytd-guide-entry-renderer a[href^='/@'], " +
          "ytd-guide-section-renderer ytd-guide-entry-renderer a[href^='/channel/']").forEach(a => {
        addChannel(pendingSubs, { channelHandle: R.handleFromHref(a.getAttribute("href")), channelName: a.getAttribute("title") || a.textContent });
      });
      if (page === "subscriptions") {
        document.querySelectorAll("ytd-channel-renderer, ytm-channel-list-item-renderer, ytm-compact-channel-renderer").forEach(c => {
          const a = c.querySelector(CHANNEL_LINK_SEL);
          if (!a) return;
          const n = c.querySelector("#channel-title #text, #text, h3, h4, .channel-list-item-title");
          addChannel(pendingSubs, { channelHandle: R.handleFromHref(a.getAttribute("href")), channelName: n ? n.textContent : "" });
        });
        if (location.pathname.indexOf("/feed/subscriptions") === 0) {
          document.querySelectorAll(TILE_SEL).forEach(el => {
            const it = el.__sfItem || readTile(el);
            if (it.channelHandle || it.channelName) addChannel(pendingSubs, it);
          });
        }
      }
    }
  }

  function addChannel(bucket, ch) {
    const c = { handle: (ch.channelHandle || "").trim(), name: (ch.channelName || "").replace(/\s+/g, " ").trim() };
    const key = R.channelKey(c);
    if (!key) return;
    const existing = bucket === pendingLearned ? settings.learned[key] : settings.subs[key];
    if (bucket === pendingSubs && existing && existing.name === c.name) return; // already known
    bucket[key] = c;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushLearning, 1500);
  }

  async function flushLearning() {
    const lk = Object.keys(pendingLearned), sk = Object.keys(pendingSubs);
    if (!lk.length && !sk.length) return;
    try {
      const st = await api.storage.local.get(["learned", "subs"]);
      const learned = st.learned || {}, subs = st.subs || {};
      const now = Date.now();
      lk.forEach(k => {
        const prev = learned[k] || { count: 0 };
        learned[k] = { name: pendingLearned[k].name || prev.name || "", handle: pendingLearned[k].handle || prev.handle || "",
                       count: (prev.count || 0) + 1, last: now };
        delete pendingLearned[k];
      });
      sk.forEach(k => {
        subs[k] = { name: pendingSubs[k].name || (subs[k] && subs[k].name) || "", handle: pendingSubs[k].handle, last: now };
        delete pendingSubs[k];
      });
      trim(learned, 500); trim(subs, 3000);
      await api.storage.local.set({ learned, subs });
    } catch (e) { console.warn("shortFilter: could not save", e); }
  }
  function trim(map, max) {
    const keys = Object.keys(map);
    if (keys.length <= max) return;
    keys.sort((a, b) => (map[a].last || 0) - (map[b].last || 0)).slice(0, keys.length - max).forEach(k => delete map[k]);
  }

  // ---------- Restricted Mode (PREF cookie) ----------
  function readCookie(name) {
    const m = (document.cookie || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]*)"));
    return m ? m[1] : null;
  }
  function syncRestrictedMode() {
    const want = settings.enabled && settings.restrictedMode;
    const pref = readCookie("PREF") || "";
    if (R.prefHasRestricted(pref) === want) return;
    const next = R.prefWithRestricted(pref, want);
    const host = location.hostname.replace(/^(www|m)\./, "");
    document.cookie = "PREF=" + next + "; domain=." + host + "; path=/; max-age=" + (400 * 86400) + "; secure; samesite=lax";
    // Reload once so YouTube serves the page with the new mode (only if the cookie really changed).
    if (R.prefHasRestricted(readCookie("PREF") || "") !== want) return;
    try {
      const last = Number(sessionStorage.getItem("sf-rm-reload") || 0);
      if (Date.now() - last < 15000) return;
      sessionStorage.setItem("sf-rm-reload", String(Date.now()));
      location.reload();
    } catch (e) {}
  }

  // ---------- settings ----------
  function useSettings(stored) {
    settings = R.withDefaults(stored);
    syncRestrictedMode();
    learnedIdx = R.buildIndex(settings.learned);
    subsIdx = R.buildIndex(settings.subs);
    settingsVersion++;
    loaded = true;
    schedule();
  }
  api.storage.local.get(null).then(useSettings, () => useSettings({}));
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    api.storage.local.get(null).then(useSettings);
  });

  // Set classes immediately (before settings load) so signed-out pages never flash content.
  html.classList.add("sf-on", "sf-noshorts");
  if (!cookieSignedIn()) html.classList.add("sf-out");

  // ---------- scheduling ----------
  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; try { filterTiles(); } catch (e) { console.warn("shortFilter", e); } }, 50);
  }
  const mo = new MutationObserver(schedule);
  function startObserver() { mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "title"] }); }
  startObserver();
  ["yt-navigate-finish", "yt-page-data-updated", "state-navigateend", "popstate", "DOMContentLoaded"]
    .forEach(ev => window.addEventListener(ev, schedule, true));
  setInterval(schedule, 2000); // safety net for SPA changes the observer may miss

  // ---------- popup messages ----------
  api.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== "sf-status") return;
    const page = currentPage();
    return Promise.resolve({
      signedIn: isSignedIn(),
      page,
      video: (page === "watch" || page === "shorts") ? readCurrentVideo() : null,
      channel: page === "channel" ? { channelHandle: pageChannelHandle(), channelName: (document.querySelector(
        "ytd-c4-tabbed-header-renderer #channel-name #text, yt-page-header-view-model h1, .page-header-view-model-wiz__page-header-title, ytm-c4-tabbed-header-renderer h1") || {}).textContent || "" } : null,
      stats
    });
  });
})();

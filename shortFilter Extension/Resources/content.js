// TubeSieve – content script for YouTube (www and m.youtube.com).
// Runs at document_start; rules.js is loaded before this file and defines SFRules.
(function () {
  "use strict";
  if (window.__TubeSieveLoaded) return;
  window.__TubeSieveLoaded = true;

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
    "ytm-shorts-lockup-view-model", "ytm-shorts-lockup-view-model-v2", "ytm-playlist-video-renderer", "ytm-media-item",
    // Channel cards in search results: they are channels, so the block list applies to them too.
    "ytm-compact-channel-renderer", "ytd-channel-renderer", "ytd-compact-channel-renderer"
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

  let settings = R.withDefaults({});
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
      text: (el.textContent || "").slice(0, 600)
    };
  }

  // Channels for the popup's picker: videos on screen first, top to bottom, then the nearest ones off screen.
  const PICK_MAX = 10;
  function pageChannels() {
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const rows = [];
    let order = 0;
    for (const el of document.querySelectorAll(TILE_SEL)) {
      if (el.parentElement && el.parentElement.closest(TILE_SEL)) continue;
      const r = el.getBoundingClientRect();
      // Hidden by TubeSieve (its own tile or a shelf around it) have no size, but their channel still counts.
      const filtered = !!el.closest("[data-sf-hide]");
      if (!r.height && !filtered) continue;          // not laid out yet
      const it = el.__sfItem || readTile(el);
      if (!it.channelHandle && !it.channelName) continue;
      order++;
      if (filtered) {
        // After every visible channel, in page order.
        rows.push({ it, onScreen: false, hidden: true, top: order, dist: 1e12 });
        continue;
      }
      const onScreen = r.bottom > 0 && r.top < vh;
      // Distance from the visible area: 0 when on screen, else how far above / below it is.
      const dist = onScreen ? 0 : (r.top >= vh ? r.top - vh : -r.bottom);
      rows.push({ it, onScreen, hidden: false, top: r.top, dist });
    }
    rows.sort((a, b) => (a.dist - b.dist) || (a.top - b.top));
    const seen = new Set(), out = [];
    for (const row of rows) {
      const it = row.it;
      const key = it.channelHandle ? "@" + R.norm(it.channelHandle) : R.norm(it.channelName);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ channelHandle: it.channelHandle, channelName: it.channelName, onScreen: row.onScreen, hidden: row.hidden });
      if (out.length >= PICK_MAX) break;
    }
    return out;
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
      setBlocked(null);
      if (!SIGNED_OUT_OK.test(location.pathname) && !redirecting) {
        redirecting = true;
        pauseAll();
        location.replace("/feed/you");
      }
      return;
    }
    const ctx = { signedIn, page };
    let shown = 0, hidden = 0;
    const tiles = document.querySelectorAll(TILE_SEL);
    for (const el of tiles) {
      // Only judge the outermost tile; inner lockups follow their parent.
      if (el.parentElement && el.parentElement.closest(TILE_SEL)) continue;
      const item = readTile(el);
      const sig = settingsVersion + "|" + page + "|" + item.href + "|" + item.title + "|" + item.channelName;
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
    handlePlayer(signedIn, page);
  }

  // ---------- watch / shorts page ----------
  // Collaborators: YouTube keeps the full "Collaborators" list in the page data (the owner line only shows "X and N more").
  // Only trusted when it includes the channel we read from the page, so a stale list from an earlier video is ignored.
  // Content scripts can't see the page's own variables, so read YouTube's JSON from its <script> text instead.
  let initialCache = { key: "", data: null };
  function initialDataFromScripts() {
    if (initialCache.key === location.href && initialCache.data) return initialCache.data;
    for (const sc of document.scripts) {
      if (sc.src) continue;
      const t = sc.textContent || "";
      const i = t.indexOf("ytInitialData");
      if (i < 0) continue;
      const eq = t.indexOf("=", i);
      if (eq < 0) continue;
      // Mobile pages store it as a JS string literal: ytInitialData = '{\x22…' (decode, then parse).
      const quote = t.slice(eq + 1).match(/^\s*'/);
      if (quote) {
        let body = "";
        for (let j = t.indexOf("'", eq) + 1; j < t.length; j++) {
          const c = t[j];
          if (c === "\\") {
            const n = t[j + 1];
            if (n === "x") { body += String.fromCharCode(parseInt(t.substr(j + 2, 2), 16)); j += 3; }
            else { body += n; j += 1; }
          } else if (c === "'") break;
          else body += c;
        }
        try {
          const data = JSON.parse(body);
          initialCache = { key: location.href, data };
          return data;
        } catch (e) { return null; }
      }
      const start = t.indexOf("{", eq);
      if (start < 0 || start - eq > 5) continue;                    // expect: ytInitialData = {
      let depth = 0, inStr = false, esc = false;
      for (let k = start; k < t.length; k++) {
        const ch = t[k];
        if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
        if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}" && --depth === 0) {
          try {
            const data = JSON.parse(t.slice(start, k + 1));
            initialCache = { key: location.href, data };
            return data;
          } catch (e) { return null; }
        }
      }
    }
    return null;
  }
  function readCollaborators(mainHandle, mainName) {
    const data = initialDataFromScripts();
    if (!data) return [];
    const same = (a, b) => (a.channelHandle && b.channelHandle) ? R.norm(a.channelHandle) === R.norm(b.channelHandle)
      : R.norm(a.channelName) === R.norm(b.channelName);
    const mainItem = { channelHandle: mainHandle || "", channelName: mainName || "" };
    // Each "Collaborators" dialog in the page data is one list; keep the one that holds the channel we are on.
    // (Other lists belong to other videos, e.g. recommendations.)
    const lists = [];
    const walk = (o, depth) => {
      if (!o || typeof o !== "object" || depth > 40) return;
      // Desktop: dialogViewModel { header, customContent.listViewModel }. Mobile: a sheet { header, content.listViewModel }.
      const box = o.dialogViewModel || o.sheetViewModel;
      if (box && box.header && JSON.stringify(box.header).indexOf("Collaborators") !== -1) {
        const lv = (box.customContent && box.customContent.listViewModel) || (box.content && box.content.listViewModel);
        const items = (lv && lv.listItems) || [];
        const list = [];
        for (const it of items) {
          const v = it.listItemViewModel || {};
          const name = ((v.title && v.title.content) || "").replace(/\s+/g, " ").trim();
          const sub = ((v.subtitle && v.subtitle.content) || "").replace(/[‎⁦-⁩]/g, "");
          const m = sub.match(/@([^\s•]+)/);
          const handle = m ? m[1] : "";
          if (name || handle) list.push({ channelHandle: handle, channelName: name });
        }
        lists.push(list);
        return;
      }
      for (const k in o) walk(o[k], depth + 1);
    };
    walk(data, 0);
    const mine = lists.find(list => list.some(c => same(c, mainItem)));
    if (!mine) return [];                                      // stale or unrelated: do not guess
    const out = [];
    for (const c of mine) if (!same(c, mainItem) && !out.some(o => same(o, c))) out.push(c);
    return out.slice(0, 50);
  }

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
        // "@main" alone, or "@main and @other …" (several channels share the video): the first handle is the main channel.
        const m = (s.textContent || "").replace(/[‎⁦-⁩]/g, "").trim().match(/^@([^\s@]+)(?=\s|$)/);
        if (m) { channelHandle = m[1]; break; }
      }
    }
    if (!channelHandle && !channelName) {
      // YouTube's own video data in the page (first load only): "videoDetails":{"videoId":"…",…"author":"…"}
      const id0 = new URLSearchParams(location.search).get("v");
      if (id0) {
        for (const sc of document.scripts) {
          const t = sc.src ? "" : (sc.textContent || "");
          const i = t.indexOf('"videoDetails":{"videoId":"' + id0 + '"');
          if (i < 0) continue;
          const part = t.slice(i, i + 6000);
          const au = part.match(/"author":"((?:[^"\\]|\\.)*)"/);
          if (au) { try { channelName = JSON.parse('"' + au[1] + '"'); } catch (e) { channelName = au[1]; } }
          const ow = t.slice(i).match(/"ownerProfileUrl":"[^"]*\/(@[^"\/?]+)"/);
          if (ow) channelHandle = R.handleFromHref("/" + ow[1]);
          break;
        }
      }
    }
    if (!channelHandle && !channelName) {
      // Last resort: the first channel link on the page that isn't inside a recommended video or a comment.
      for (const a of document.querySelectorAll("a[href^='/@'], a[href^='/channel/']")) {
        if (a.closest(TILE_SEL) || a.closest("ytm-comment-thread-renderer, ytd-comment-thread-renderer, ytm-comments-entry-point-header-renderer, #comments")) continue;
        channelHandle = R.handleFromHref(a.getAttribute("href"));
        channelName = (a.textContent || "").trim();
        if (channelHandle) break;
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
      ageRestricted: isAgeRestricted(id),
      collaborators: page === "watch" ? readCollaborators(channelHandle, channelName.replace(/\s+/g, " ").trim()) : []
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
    "signed-out": ["Please sign in", "TubeSieve works only when you're signed in to YouTube. Sign in to continue."],
    "shorts": ["Shorts are hidden", "Turn off “Hide Shorts” in the TubeSieve popup to watch Shorts."],
    "deny-channel": ["Channel blocked", "This channel is on your TubeSieve block list."],
    "deny-keyword": ["Video blocked", "This video matches a keyword on your TubeSieve block list."],
    "not-allowed": ["Not on your allow list", "“Only show allowed channels” is on. Add this channel to the Allow list in the TubeSieve popup to watch it."],
    "age-restricted": ["Age-restricted video", "TubeSieve blocks 18+ videos. Turn off “Restricted Mode” in the TubeSieve popup to change this."]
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
    const m = MESSAGES[reason] || ["Blocked", "Blocked by TubeSieve."];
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
    // Free trial over and not bought: behave as if filtering were switched off.
    if (!R.licenseState(stored && stored.license, Date.now()).active) settings.enabled = false;
    syncRestrictedMode();
    settingsVersion++;
    loaded = true;
    schedule();
  }
  api.storage.local.get(null).then(useSettings, () => useSettings({}));
  try { api.runtime.sendMessage({ type: "sf-license" }).catch(() => {}); } catch (e) {}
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
    setTimeout(() => { scheduled = false; try { filterTiles(); } catch (e) { console.warn("TubeSieve", e); } }, 50);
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
      stats,
      channels: pageChannels()
    });
  });
})();

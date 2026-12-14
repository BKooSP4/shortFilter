// shortFilter – pure filtering rules (shared by content script, popup and tests).
(function (root) {
  "use strict";

  const DEFAULTS = {
    enabled: true,
    signInMode: "auto",       // "auto" | "in" | "out"
    blockSignedOut: true,     // signed out: hide every video and block the player
    hideShorts: true,         // hide Shorts everywhere
    restrictedMode: true,     // YouTube Restricted Mode (about PG-13) + block 18+ videos
    useHistory: true,         // signed in: show channels you have watched
    useSubscriptions: true,   // signed in: show channels you subscribe to
    showWatched: true,        // signed in: show videos YouTube marks as (partly) watched
    filterSearch: false,      // signed in: also filter search results and channel pages
    allowChannels: [],
    allowKeywords: [],
    denyChannels: [],
    denyKeywords: [],
    learned: {},              // channels from your watch history  { key: {name, handle, count, last} }
    subs: {}                  // channels from your subscriptions  { key: {name, handle, last} }
  };

  function norm(s) {
    return (s == null ? "" : String(s)).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  }
  function normHandle(s) {
    s = norm(s);
    return s.charAt(0) === "@" ? s.slice(1) : s;
  }
  // Key used to store a channel in learned/subs maps.
  function channelKey(ch) {
    const h = normHandle(ch && ch.handle);
    return h ? "@" + h : (norm(ch && ch.name) ? "n:" + norm(ch.name) : "");
  }

  function channelMatches(entry, item) {
    const e = normHandle(entry);
    if (!e) return false;
    const h = normHandle(item.channelHandle);
    const n = norm(item.channelName);
    if (h && h === e) return true;
    if (n && n === e) return true;
    // Channel unknown for this tile: fall back to looking for the name anywhere in the tile.
    if (!h && !n && item.text) return norm(item.text).indexOf(e) !== -1;
    return false;
  }
  function keywordMatches(entry, item) {
    const e = norm(entry);
    if (!e) return false;
    return norm((item.title || "") + " " + (item.channelName || "")).indexOf(e) !== -1;
  }
  function anyChannel(list, item) { return (list || []).some(e => channelMatches(e, item)); }
  function anyKeyword(list, item) { return (list || []).some(e => keywordMatches(e, item)); }

  // Build fast lookup sets from a learned/subs map.
  function buildIndex(map) {
    const handles = new Set(), names = new Set();
    Object.keys(map || {}).forEach(k => {
      const v = map[k] || {};
      if (normHandle(v.handle)) handles.add(normHandle(v.handle));
      if (norm(v.name)) names.add(norm(v.name));
    });
    return { handles, names };
  }
  function inIndex(idx, item) {
    if (!idx) return false;
    const h = normHandle(item.channelHandle), n = norm(item.channelName);
    return (!!h && idx.handles.has(h)) || (!!n && idx.names.has(n));
  }

  // Page kinds: home, watch, shorts, search, channel, subscriptions, history, playlist, library, other
  const TRUSTED_PAGES = { subscriptions: 1, history: 1, playlist: 1, library: 1 };

  /**
   * Decide whether a video tile should be shown.
   * item: {title, channelName, channelHandle, isShort, watched, text}
   * ctx:  {signedIn, page, learnedIdx, subsIdx}
   * returns {show: boolean, reason: string}
   */
  function decide(item, s, ctx) {
    if (!s.enabled) return { show: true, reason: "disabled" };
    if (item.isShort && s.hideShorts) return { show: false, reason: "shorts" };
    if (!ctx.signedIn) {
      if (s.blockSignedOut) return { show: false, reason: "signed-out" };
      // Signed-out but blocking off: still honour the deny list.
      if (anyChannel(s.denyChannels, item) || anyKeyword(s.denyKeywords, item)) return { show: false, reason: "deny" };
      return { show: true, reason: "signed-out-open" };
    }
    if (anyChannel(s.denyChannels, item)) return { show: false, reason: "deny-channel" };
    if (anyKeyword(s.denyKeywords, item)) return { show: false, reason: "deny-keyword" };
    if (anyChannel(s.allowChannels, item)) return { show: true, reason: "allow-channel" };
    if (anyKeyword(s.allowKeywords, item)) return { show: true, reason: "allow-keyword" };
    if (TRUSTED_PAGES[ctx.page]) return { show: true, reason: "trusted-page" };
    if ((ctx.page === "search" || ctx.page === "channel") && !s.filterSearch) return { show: true, reason: "search" };
    if (s.useSubscriptions && inIndex(ctx.subsIdx, item)) return { show: true, reason: "subscribed" };
    if (s.useHistory && inIndex(ctx.learnedIdx, item)) return { show: true, reason: "history" };
    if (s.showWatched && item.watched) return { show: true, reason: "watched" };
    return { show: false, reason: "not-allowed" };
  }

  /** Should the player on a watch / shorts page be blocked? */
  function decidePlayer(video, s, ctx) {
    if (!s.enabled) return { block: false, reason: "disabled" };
    if (ctx.page === "shorts" && s.hideShorts) return { block: true, reason: "shorts" };
    if (!ctx.signedIn && s.blockSignedOut) return { block: true, reason: "signed-out" };
    if (anyChannel(s.denyChannels, video)) return { block: true, reason: "deny-channel" };
    if (anyKeyword(s.denyKeywords, video)) return { block: true, reason: "deny-keyword" };
    if (s.restrictedMode && video.ageRestricted) return { block: true, reason: "age-restricted" };
    return { block: false, reason: "ok" };
  }

  function pageKind(pathname) {
    const p = pathname || "/";
    if (p === "/" || p === "/index") return "home";
    if (p.indexOf("/watch") === 0) return "watch";
    if (p.indexOf("/shorts") === 0) return "shorts";
    if (p.indexOf("/results") === 0) return "search";
    if (p.indexOf("/feed/subscriptions") === 0 || p.indexOf("/feed/channels") === 0) return "subscriptions";
    if (p.indexOf("/feed/history") === 0) return "history";
    if (p.indexOf("/playlist") === 0) return "playlist";
    if (p.indexOf("/feed/you") === 0 || p.indexOf("/feed/library") === 0 || p.indexOf("/feed/playlists") === 0) return "library";
    if (/^\/(@|channel\/|c\/|user\/)/.test(p)) return "channel";
    return "other";
  }

  // Parse a channel link like "/@handle/videos", "https://www.youtube.com/channel/UC…".
  function handleFromHref(href) {
    if (!href) return "";
    const m = String(href).match(/(?:^|youtube\.com)\/(?:(@[^/?#]+)|channel\/([^/?#]+)|c\/([^/?#]+)|user\/([^/?#]+))/);
    if (!m) return "";
    const raw = m[1] || m[2] || m[3] || m[4] || "";
    try { return decodeURIComponent(raw).replace(/^@/, ""); } catch (e) { return raw.replace(/^@/, ""); }
  }

  // YouTube keeps Restricted Mode in the PREF cookie as bit 0x8000000 of "f2" (hex).
  // Returns the PREF value with that bit set (on) or cleared (off); other fields are kept.
  const RESTRICTED_BIT = 0x8000000;
  function prefWithRestricted(pref, on) {
    let found = false;
    const out = String(pref || "").split("&").filter(Boolean).map(part => {
      const i = part.indexOf("=");
      if ((i < 0 ? part : part.slice(0, i)) !== "f2") return part;
      found = true;
      let v = parseInt(part.slice(i + 1), 16) || 0;
      v = on ? (v | RESTRICTED_BIT) : (v & ~RESTRICTED_BIT);
      return v ? "f2=" + v.toString(16) : null;
    }).filter(Boolean);
    if (!found && on) out.push("f2=" + RESTRICTED_BIT.toString(16));
    return out.join("&");
  }
  function prefHasRestricted(pref) {
    const m = String(pref || "").match(/(?:^|&)f2=([0-9a-fA-F]+)/);
    return !!m && (parseInt(m[1], 16) & RESTRICTED_BIT) !== 0;
  }

  function withDefaults(stored) {
    const out = {};
    Object.keys(DEFAULTS).forEach(k => {
      const d = DEFAULTS[k];
      const v = stored && stored[k] !== undefined ? stored[k] : d;
      out[k] = Array.isArray(d) ? (Array.isArray(v) ? v.slice() : []) :
               (d && typeof d === "object") ? Object.assign({}, v || {}) : v;
    });
    return out;
  }

  const api = { DEFAULTS, norm, normHandle, channelKey, channelMatches, keywordMatches, buildIndex, inIndex,
                decide, decidePlayer, pageKind, handleFromHref, prefWithRestricted, prefHasRestricted, withDefaults };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SFRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

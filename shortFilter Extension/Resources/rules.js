// shortFilter – pure filtering rules (shared by content script, popup and tests).
(function (root) {
  "use strict";

  const DEFAULTS = {
    enabled: true,
    signInMode: "auto",       // "auto" | "in" | "out"
    blockSignedOut: true,     // signed out: hide every video and block the player
    hideShorts: true,         // hide Shorts everywhere
    restrictedMode: true,     // YouTube Restricted Mode (about PG-13) + block 18+ videos
    denyChannels: [],         // block list: channels (@handle or name)
    denyKeywords: [],         // block list: words in titles
    allowOnly: false,         // signed in: show ONLY the allow list (off = allow list is kept but not used)
    allowChannels: [],        // allow list: channels (@handle or name)
    allowKeywords: [],        // allow list: words in titles
    pinSalt: "",              // popup PIN (salted SHA-256); empty until the first PIN is set
    pinHash: ""
  };
  // Settings from older versions (learned channels) that are no longer used.
  const OBSOLETE_KEYS = ["learned", "subs", "useHistory", "useSubscriptions",
                         "showWatched", "filterSearch"];

  function norm(s) {
    return (s == null ? "" : String(s)).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  }
  function normHandle(s) {
    s = norm(s);
    return s.charAt(0) === "@" ? s.slice(1) : s;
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

  /**
   * Decide whether a video tile should be shown.
   * Signed in, everything shows except Shorts and the block list (or, with allowOnly, only the allow list).
   * item: {title, channelName, channelHandle, isShort, text}
   * ctx:  {signedIn, page}
   * returns {show: boolean, reason: string}
   */
  function decide(item, s, ctx) {
    if (!s.enabled) return { show: true, reason: "disabled" };
    if (item.isShort && s.hideShorts) return { show: false, reason: "shorts" };
    if (!ctx.signedIn && s.blockSignedOut) return { show: false, reason: "signed-out" };
    if (anyChannel(s.denyChannels, item)) return { show: false, reason: "deny-channel" };
    if (anyKeyword(s.denyKeywords, item)) return { show: false, reason: "deny-keyword" };
    if (s.allowOnly && !isAllowed(item, s)) return { show: false, reason: "not-allowed" };
    return { show: true, reason: "ok" };
  }

  function isAllowed(item, s) {
    return anyChannel(s.allowChannels, item) || anyKeyword(s.allowKeywords, item);
  }

  /** Should the player on a watch / shorts page be blocked? */
  function decidePlayer(video, s, ctx) {
    if (!s.enabled) return { block: false, reason: "disabled" };
    if (ctx.page === "shorts" && s.hideShorts) return { block: true, reason: "shorts" };
    if (!ctx.signedIn && s.blockSignedOut) return { block: true, reason: "signed-out" };
    if (anyChannel(s.denyChannels, video)) return { block: true, reason: "deny-channel" };
    if (anyKeyword(s.denyKeywords, video)) return { block: true, reason: "deny-keyword" };
    if (s.restrictedMode && video.ageRestricted) return { block: true, reason: "age-restricted" };
    // Allow-only: block once the channel is known and isn't on the allow list.
    if (s.allowOnly && (video.channelHandle || video.channelName) && !isAllowed(video, s))
      return { block: true, reason: "not-allowed" };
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

  // Free trial / one-time purchase. `lic` is what the app reports through the native handler:
  // {unlocked, trialStart (ms), trialDays, checked}. No answer yet means "don't block anyone".
  const TRIAL_DAYS = 7, DAY = 86400000;
  function licenseState(lic, now) {
    if (!lic || typeof lic !== "object") return { active: true, state: "unknown", daysLeft: 0 };
    if (lic.unlocked) return { active: true, state: "unlocked", daysLeft: 0 };
    const start = +lic.trialStart || 0;
    if (!start) return { active: true, state: "unknown", daysLeft: 0 };
    const end = start + (+lic.trialDays || TRIAL_DAYS) * DAY;
    const daysLeft = Math.max(0, Math.ceil((end - now) / DAY));
    return now < end ? { active: true, state: "trial", daysLeft } : { active: false, state: "expired", daysLeft: 0 };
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

  const api = { DEFAULTS, OBSOLETE_KEYS, norm, normHandle, channelMatches, keywordMatches,
                decide, decidePlayer, licenseState, pageKind, handleFromHref, prefWithRestricted, prefHasRestricted, withDefaults };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SFRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

# shortFilter: YouTube filter for Safari

## What it does

| You are… | What YouTube shows |
|---|---|
| **Signed out** | Every YouTube page goes straight to the **You** page, where YouTube asks you to sign in. Nothing is filtered until you sign in. |
| **Signed in** | Only videos from your **Allow** channels or keywords, channels you **subscribe** to, channels you've **watched** (learned automatically after 20 s on a video), and videos you've already started. Everything else is hidden. |
| **Always** | The **Block** list wins over everything: those channels and keywords are hidden, and their video pages are blocked. Shorts are hidden by default (you can switch this off). **Restricted Mode** (about PG-13) is on by default: YouTube hides mature videos, and shortFilter blocks 18+ (age-restricted) videos. |

Your subscriptions page, history and playlists are never filtered. Search results and channel pages are filtered only if you turn on "Also filter search results and channel pages".

It works on `www.youtube.com` (Mac, iPad) and `m.youtube.com` (iPhone).

## The popup (tap the shortFilter icon in Safari)

- **On/off switch** at the top.
- **This channel:** while watching a video, one tap adds its channel to Allow or Block.
- **Allow / Block tabs:** add a channel (`@handle` or name) or a keyword. Tap × to remove it. The Block tab is your channel block list.
- **Learned tab:** channels picked up from your watch history and subscriptions. Open `youtube.com/feed/channels` once to import all subscriptions.
- **Settings tab:** the options above (Hide Shorts, Restricted Mode), plus sign-in detection (Automatic / always signed in / always signed out) and export/import of your lists.

## Install (iPhone / iPad)

1. Open `shortFilter.xcodeproj` in Xcode.
2. Select the **shortFilter** scheme and your iPhone (or a simulator).
3. Under *Signing & Capabilities*, choose your team for both the `shortFilter` and `shortFilter Extension` targets.
4. Press **Run** (⌘R). The app opens once; you can close it.
5. On the iPhone, go to **Settings › Apps › Safari › Extensions › shortFilter**, turn it on, and set **youtube.com** to **Allow**.
6. In Safari, open youtube.com, tap the **ᴀA** (or puzzle) button, and choose **shortFilter** to open the popup.

## Install on Mac Safari

This Xcode project targets iOS only. To use it on a Mac:

- Easiest: add a macOS target with **File › New › Target › macOS › Safari Extension App** and point its Resources at the same files. Or run
  `xcrun safari-web-extension-converter "shortFilter Extension/Resources" --macos-only --app-name shortFilterMac`
  and build that project.
- In Safari, enable **Settings › Advanced › Show features for web developers**, then **Develop › Allow Unsigned Extensions** (for local builds), and turn on shortFilter in **Settings › Extensions**. Allow it on youtube.com.

## Files (`shortFilter Extension/Resources`)

- `manifest.json`: permissions (storage, YouTube only) and scripts.
- `rules.js`: filtering decisions (shared by the page script, the popup and the tests).
- `content.js` / `content.css`: runs on YouTube; reads each video card, hides it or not, blocks the player, and learns channels.
- `popup.html` / `popup.js` / `popup.css`: the allow/block list manager.
- `background.js`: fills in default settings on install.

## Tests

`node tests/test.js` (needs `npm i jsdom`) runs the rule checks and a simulated YouTube page.

## Limits

YouTube has no PG-13 rating for channels. shortFilter uses YouTube's own Restricted Mode, set through the `PREF` cookie (the page reloads once when the setting changes), and also blocks videos YouTube marks as age-restricted. Restricted Mode is YouTube's automatic filter and is not perfect: add channels you don't want to the Block list. If your Google account or network forces Restricted Mode on, turning it off in shortFilter won't change that.

YouTube changes its page layout often. If cards start slipping through, the selectors at the top of `content.js` need updating. All lists stay on your device in Safari's extension storage. Nothing is sent anywhere.

# TubeSieve: Block Shorts

TubeSieve is a Safari extension for iPhone, iPad, and Mac that keeps YouTube calm and safe, for you and for your kids. It hides YouTube Shorts, blocks the channels and keywords you choose, and can show only the channels you trust.

- **No Shorts:** Shorts are hidden on the home page, in search, and in recommendations.
- **Block channels and keywords:** tick channels on the page and block them in one tap, or add keywords.
- **Allow list:** optionally show only the channels you trust. Useful for younger children.
- **Signed-out guard:** when you are signed out, YouTube visits go to the sign-in page, so no unfiltered feed appears.
- **Restricted Mode:** YouTube's own filter for mature videos, on by default.
- **PIN lock:** only you can change the lists or the filter settings.

TubeSieve works in Safari only. It cannot filter the YouTube app.

## Pricing

TubeSieve includes a **7-day free trial** with every feature. After the trial, unlock it with a **single one-time purchase**. There is no subscription and no automatic charge.

## How it works

| When you are… | What YouTube shows |
|---|---|
| **Signed out** | Every YouTube page goes to the **You** page, where YouTube asks you to sign in. Nothing is filtered until you sign in. |
| **Signed in** | Everything YouTube shows for that account, except **Shorts** and your **Block** list. Blocked channels and keywords are hidden everywhere (home, search, related videos), and their video pages are blocked. If you turn on **Only show channels on this list** in the Allow tab, only your **Allow** list shows. This is off by default, so you don't miss other good channels. |
| **Always** | **Restricted Mode** is on by default: YouTube hides mature videos, and TubeSieve blocks age-restricted (18+) videos. |

Age filtering comes from YouTube itself. For children, sign in with the child's own Google account. For supervised accounts, use **Google Family Link**, which the parent manages from their own phone. TubeSieve adds the block list, hides Shorts, and keeps the child signed in by sending signed-out visits to the **You** page.

TubeSieve runs on `www.youtube.com` (Mac and iPad) and `m.youtube.com` (iPhone).

## Setup

1. Install TubeSieve.
2. On iPhone or iPad, go to **Settings › Apps › Safari › Extensions › TubeSieve**, turn it on, and set **youtube.com** to **Allow**.
3. In Safari, open youtube.com, tap the **ᴀA** (or puzzle) button, and choose **TubeSieve** to open the popup.
4. The first time you open the popup, create a PIN (4–8 digits).

The PIN guards the popup only. Anyone with the phone can still turn the extension off in **Settings › Apps › Safari › Extensions**. Use Screen Time to limit that.

## Using the popup

- **PIN:** the popup asks for your PIN each time it opens. After 5 wrong tries it waits 60 seconds. If you forget the PIN, delete and reinstall the app. This also clears the block list.
- **On/off switch:** at the top of the popup.
- **Channel card:** lists up to 10 channels from the page, with the one you're watching (or the top video's) already ticked. Tick any channels, or use **Select all** / **None**, then allow or block them in one tap. Tap a listed channel again to remove it.
- **Block tab:** add keywords, remove entries with ×, and search the list. **Reset block list** empties it after you confirm.
- **Allow tab:** your allow list and the **Only show channels on this list** switch. Turning the switch on first shows a warning that everything else, including YouTube's recommendations, will be hidden. A channel can be on one list at a time, and the Block list always wins.
- **Settings tab:** Hide Shorts, Restricted Mode, sign-in detection (Automatic, always signed in, or always signed out), Change PIN, export and import of both lists, and **Reset everything**. Reset everything restores the defaults and empties both lists, and it keeps your PIN.

## Privacy and support

- **Privacy policy:** [PRIVACY.md](PRIVACY.md). TubeSieve keeps everything on your device. It sends no data anywhere and includes no analytics or tracking.
- **Support:** [SUPPORT.md](SUPPORT.md) has answers to common questions and how to contact the developer.

## Limits

YouTube has no PG-13 rating for channels. TubeSieve uses YouTube's own Restricted Mode, set through the `PREF` cookie (the page reloads once when the setting changes), and also blocks videos YouTube marks as age-restricted. Restricted Mode is YouTube's automatic filter and is not perfect, so add any channels you don't want to the Block list. If your Google account or network forces Restricted Mode on, turning it off in TubeSieve won't change that.

YouTube changes its page layout often. If cards start to slip through, the selectors at the top of `content.js` may need updating.

---

## For developers

### Project layout

The Xcode project is `shortFilter.xcodeproj`. The extension code is in `shortFilter Extension/Resources`:

- `manifest.json`: permissions (storage, YouTube only) and scripts.
- `rules.js`: filtering decisions, shared by the page script, the popup, and the tests.
- `content.js` / `content.css`: runs on YouTube, reads each video card, hides it or not, and blocks the player.
- `popup.html` / `popup.js` / `popup.css`: PIN lock and block list manager.
- `background.js`: fills in default settings and removes old ones on install or update.

Notes on Safari extension behavior are in [docs/safari-extension-notes.md](docs/safari-extension-notes.md).

### Build and run on iPhone or iPad

1. Open `shortFilter.xcodeproj` in Xcode.
2. Select the **shortFilter** scheme and your iPhone (or a simulator).
3. Under *Signing & Capabilities*, choose your team for both the `shortFilter` and `shortFilter Extension` targets.
4. Press **Run** (⌘R). The app opens once, and you can close it.
5. Turn on the extension as described in [Setup](#setup).

### Build for Mac Safari

The Xcode project targets iOS only. To use it on a Mac:

- Add a macOS target with **File › New › Target › macOS › Safari Extension App** and point its Resources at the same files, or run
  `xcrun safari-web-extension-converter "shortFilter Extension/Resources" --macos-only --app-name shortFilterMac`
  and build that project.
- In Safari, enable **Settings › Advanced › Show features for web developers**, then **Develop › Allow Unsigned Extensions** (for local builds). Turn on TubeSieve in **Settings › Extensions** and allow it on youtube.com.

### Tests

`node tests/test.js` (requires `npm i jsdom`) runs the rule checks and a simulated YouTube page.

# TubeSieve: Block Shorts (YouTube filter for Safari)

## What it does

| You are… | What YouTube shows |
|---|---|
| **Signed out** | Every YouTube page goes straight to the **You** page, where YouTube asks you to sign in. Nothing is filtered until you sign in. |
| **Signed in** | Everything YouTube shows for that account, except **Shorts** and your **Block** list. Blocked channels and keywords are hidden everywhere (home, search, related videos), and their video pages are blocked. If you turn on **Only show channels on this list** in the Allow tab, only your **Allow** list shows (off by default, so you don't miss other good channels). |
| **Always** | **Restricted Mode** (about PG-13) is on by default: YouTube hides mature videos, and TubeSieve blocks 18+ (age-restricted) videos. |

Age filtering comes from YouTube itself: sign the child in with their own Google account (for children, one supervised with **Google Family Link**, which the parent manages from their own phone). TubeSieve adds the block list, hides Shorts, and keeps the child signed in by sending signed-out visits to the **You** page.

It works on `www.youtube.com` (Mac, iPad) and `m.youtube.com` (iPhone).

## The popup (tap the TubeSieve icon in Safari)

- **PIN:** the popup asks for a PIN every time it opens. The first time, you create one (4–8 digits). After 5 wrong tries it waits 60 s. If you forget the PIN, delete and reinstall the app (this clears the block list).
- **On/off switch** at the top.
- **Channel card:** lists up to 10 channels from the page, top of the screen first, with the one you're watching (or the top video's) already ticked. Tick as many as you like (or **Select all** / **None**), then one tap allows or blocks them all. Tap it again on channels that are already listed to take them off. If the popup says TubeSieve isn't allowed or isn't running on the page, use its **Allow on YouTube** or **Reload page** button.
- **Block tab:** add a keyword (channels are added from the channel card). Tap × to remove. Type in **Search blocked list** to find an entry. **Reset block list** empties the list after you confirm with **Reset** in the dialog. The Allow tab has the same search box and **Reset allow list** button.
- **Allow tab:** your allow list, and the **Only show channels on this list** switch. Turning the switch on first shows a warning that everything else, including YouTube's recommendations, will be hidden; tap **Turn on** to confirm. While the switch is off the list is kept but not used. A channel is on one list at a time: adding it to one removes it from the other. The Block list always wins.
- **Settings › Reset everything:** puts every setting back to its default and empties both lists, after you confirm with **Reset** in the dialog. Your PIN stays.
- **Settings tab:** the options above (Hide Shorts, Restricted Mode), sign-in detection (Automatic / always signed in / always signed out), Change PIN, and export/import of both lists.

The PIN guards the popup only. Someone with the phone can still turn the extension off in **Settings › Apps › Safari › Extensions**; use Screen Time to limit that.

## Install (iPhone / iPad)

1. Open `TubeSieve.xcodeproj` in Xcode.
2. Select the **shortFilter** scheme and your iPhone (or a simulator).
3. Under *Signing & Capabilities*, choose your team for both the `shortFilter` and `shortFilter Extension` targets.
4. Press **Run** (⌘R). The app opens once; you can close it.
5. On the iPhone, go to **Settings › Apps › Safari › Extensions › TubeSieve**, turn it on, and set **youtube.com** to **Allow**.
6. In Safari, open youtube.com, tap the **ᴀA** (or puzzle) button, and choose **TubeSieve** to open the popup.

## Install on Mac Safari

This Xcode project targets iOS only. To use it on a Mac:

- Easiest: add a macOS target with **File › New › Target › macOS › Safari Extension App** and point its Resources at the same files. Or run
  `xcrun safari-web-extension-converter "shortFilter Extension/Resources" --macos-only --app-name shortFilterMac`
  and build that project.
- In Safari, enable **Settings › Advanced › Show features for web developers**, then **Develop › Allow Unsigned Extensions** (for local builds), and turn on TubeSieve in **Settings › Extensions**. Allow it on youtube.com.

## Files (`shortFilter Extension/Resources`)

- `manifest.json`: permissions (storage, YouTube only) and scripts.
- `rules.js`: filtering decisions (shared by the page script, the popup and the tests).
- `content.js` / `content.css`: runs on YouTube; reads each video card, hides it or not, and blocks the player.
- `popup.html` / `popup.js` / `popup.css`: PIN lock and block list manager.
- `background.js`: fills in default settings and removes old ones on install or update.

## Tests

`node tests/test.js` (needs `npm i jsdom`) runs the rule checks and a simulated YouTube page.

## Limits

YouTube has no PG-13 rating for channels. TubeSieve uses YouTube's own Restricted Mode, set through the `PREF` cookie (the page reloads once when the setting changes), and also blocks videos YouTube marks as age-restricted. Restricted Mode is YouTube's automatic filter and is not perfect: add channels you don't want to the Block list. If your Google account or network forces Restricted Mode on, turning it off in TubeSieve won't change that.

YouTube changes its page layout often. If cards start slipping through, the selectors at the top of `content.js` need updating. All lists stay on your device in Safari's extension storage. Nothing is sent anywhere.

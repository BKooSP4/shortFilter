# Safari Web Extension notes (TubeSieve)

Practical notes from building and debugging this project. Each item came from a real problem we hit.

## Manifest and packaging

- On iOS, the background script must declare `"persistent": false`. Without it the extension does not load.
- A fresh build installs the extension in the OFF state. Turn it on in Safari → Extensions → Manage Extensions.
- The app and extension bundle IDs and the entitlements must match. Check `shortFilter Extension.entitlements` after changing the bundle ID.

## Storage and messaging

- Settings live in `browser.storage.local` (`api.storage.local`). `content.js` listens to `api.storage.onChanged` and reloads its settings, so popup changes reach open YouTube tabs without a reload.
- `popup.js` `save(patch)` writes to storage, then calls `render()`. If the write fails, the in-memory `state` can differ from storage. When a list looks wrong, check whether the stored value changed (close and reopen the popup) before changing the UI code.
- Always reload from storage (`load()`) after a write that matters, instead of trusting the in-memory copy.

## YouTube page data

- Mobile (`m.youtube.com`) and desktop (`www.youtube.com`) embed `ytInitialData` differently:
  - Mobile: a string literal (`'\x7b\x22…'`). Decode the `\xHH` escapes, then `JSON.parse`.
  - Desktop: a plain object.
- Mobile collaborator data sits under `sheetViewModel`; desktop uses `dialogViewModel`. Handle both.
- Search-result channel cards use different tags per platform: `ytm-compact-channel-renderer` (mobile), `ytd-channel-renderer` / `ytd-compact-channel-renderer` (desktop). Add every tag to `TILE_SEL` and to `content.css`.
- Video tiles in search carry their channel link as `a[href^='/@']`. Channel names can contain non-Latin text, so match by handle first and use the name only as a fallback.

## Filtering rules (`rules.js`)

- Channel match order: handle, then name, then plain text only if neither a handle nor a name exists.
- Normalize with `R.norm` before comparing, so case and spacing do not matter.
- A channel cannot be on both Block and Allow. Adding it to one list removes it from the other (`addTo`).

## iOS Simulator testing

- The PIN for the simulator test app is `1234`. It is a test value for this app only.
- Pasting text into the simulator makes iOS ask "Safari would like to paste from CoreSimulatorBridge". Only the user should tap Allow Paste. Each paste asks again.
- Scroll with the sheet open carefully: a swipe that starts outside the popup can close it.
- The extension toolbar icon moves when the page layout changes. Take a screenshot before tapping it.
- A simulator build and a phone build can differ. Before debugging a phone-only bug, confirm which commit the phone build came from.

## Working agreements

- Commit only when asked. Push is done by the user.
- Do not approve system permission prompts on the user's behalf.

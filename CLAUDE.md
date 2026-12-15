# TubeSieve (shortFilter) — notes for Claude

Safari Web Extension inside an iOS app. Extension code: `shortFilter Extension/Resources`. Setup guide: `README.md`. Extension notes: `docs/safari-extension-notes.md`.

## Working agreements

- Commit only when the user asks. Commit messages end with `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`.
- The user pushes. Do not push.
- Never enter the user's real Apple or Google credentials. The user signs in themselves.
- Do not approve system permission prompts (for example iOS "Safari would like to paste") on the user's behalf.
- The simulator PIN `1234` is a test value for this app only.

## Xcode Cloud builds

Xcode Cloud has no command-line trigger here. Start a build from the App Store Connect web UI with the Chrome browser (Claude in Chrome), where the user is already signed in:

1. Open App Store Connect → Apps → TubeSieve (app ID 6847368664) → **Xcode Cloud**.
2. Open the workflow for branch `main`.
3. Click **Start Build** and choose `main`.
4. Check progress on the same screen, or in Xcode's Report navigator → Cloud tab.

If the user is not signed in to App Store Connect in Chrome, ask them to sign in. Do not enter credentials.

Xcode Cloud needs a shared scheme (`shortFilter`) committed in the project. Keep it shared.

## Build and check (local)

- Build for the simulator:
  `xcodebuild -project shortFilter.xcodeproj -scheme shortFilter -destination 'id=3A9271B3-742F-4266-BB36-C1C49D5BFAAC' -derivedDataPath <scratchpad>/dd build`
- Syntax check a JS file (Node is not on PATH):
  `osascript -l JavaScript -e "ObjC.import('Foundation'); var s = \$.NSString.stringWithContentsOfFileEncodingError('$PWD/FILE', \$.NSUTF8StringEncoding, null).js; try { new Function(s); 'OK' } catch (e) { 'SYNTAX ' + e }"`
- A fresh install turns the Safari extension off. Turn it on in Manage Extensions before testing.

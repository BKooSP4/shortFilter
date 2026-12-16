# Support for TubeSieve: Block Shorts

Need help with TubeSieve? Start with the questions below. If your question isn't answered here, contact the developer.

## Contact

**Email:** [Contact email to be added before publishing]

Please include your iPhone, iPad, or Mac model, the iOS or macOS version, and a short description of what you see. A screenshot helps.

## Frequently asked questions

### How do I turn TubeSieve on?

Install the app, then go to **Settings › Apps › Safari › Extensions › TubeSieve** on iPhone or iPad, turn it on, and set **youtube.com** to **Allow**. Then open youtube.com in Safari, tap the **ᴀA** (or puzzle) button, and choose **TubeSieve**.

### What does TubeSieve do when I'm signed out of YouTube?

Signed-out visits go to the **You** page, where YouTube asks you to sign in. Nothing is filtered until you sign in. This is by design: age filtering relies on the account YouTube uses.

### The popup asks for a PIN. What if I forget it?

The PIN protects the popup. If you forget it, delete the app and reinstall it. This also clears your block list.

### Shorts or a blocked channel is still showing. What can I do?

1. Check that the TubeSieve switch at the top of the popup is on.
2. Tap **Reload page** in the popup.
3. Add the channel to the **Block** list, or add a keyword that matches the title.

YouTube changes its page layout often. If cards keep getting through after a reload, please contact us so we can update the filter.

### TubeSieve says it isn't allowed or isn't running on the page. What now?

Use the **Allow on YouTube** button in the popup, then **Reload page**.

### Can I back up or move my lists?

Yes. In the **Settings** tab, use export and import for the Block and Allow lists. A file is created only when you choose to export it.

### How do I reset TubeSieve?

- **Reset block list** and **Reset allow list** empty each list. Both ask you to confirm.
- **Settings › Reset everything** returns all settings to their defaults and empties both lists. Your PIN stays. It asks you to confirm.

### Restricted Mode is still on (or off) even though I changed it. Why?

TubeSieve uses YouTube's own Restricted Mode. If your Google account or network forces it on, turning it off in TubeSieve won't change that. Restricted Mode is also not perfect, so adding channels to your Block list is the most reliable way to hide content.

### Can someone turn TubeSieve off without the PIN?

Yes. The PIN guards the popup only. Anyone with the device can turn the extension off in **Settings › Apps › Safari › Extensions**. To limit this, use Screen Time.

### Does TubeSieve work on Mac?

The Xcode project in this repository targets iOS. Mac Safari setup needs a separate macOS build, described in the project's README.

## Privacy

TubeSieve keeps your settings and lists on your device and does not send them anywhere. See the [privacy policy](PRIVACY.md) for details.

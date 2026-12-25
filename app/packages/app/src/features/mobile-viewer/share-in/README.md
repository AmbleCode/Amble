# Share in

Send text, a link, images or files to Amble from the iOS or Android share sheet. Amble opens a
chooser; the person picks a project and computer, and Amble opens a new chat there with the
shared content attached to an unsent draft.

The base app has no incoming share target. The `share-target`/`share-app` code under
`pair-device` is the outbound "Share app" feature and is unrelated.

## How it works

- `expo-share-intent` (pinned to the SDK 57 line) supplies the native pieces: Android
  `ACTION_SEND` and `ACTION_SEND_MULTIPLE` filters for all content and an iOS Share Extension
  for text, web links, images and files. `app.config.js` registers it when `AMBLE_SHARE_IN=1`;
  normal mobile releases set that flag.
- `host.tsx` mounts the provider and reads the shared payload. `model.ts` keeps images (up to
  `SHARE_IN_MAX_IMAGES`), other documents (up to `SHARE_IN_MAX_DOCUMENTS`), and shared text or
  links without losing a URL beside a title; it counts what it left out and the chooser says so.
- `share-in-sheet.tsx` is the chooser. Opening it sends and copies nothing.
- `seed.ts` runs after the person picks a destination. It copies images into managed
  attachment storage, uploads other documents to that destination computer, saves the shared
  text and attachments into a new-workspace draft, and the host routes to
  `/new?...&draftId=`. Cancelling leaves no files behind.
- The iOS extension reopens Amble with `<scheme>://dataUrl=<scheme>ShareKey`. That is not a route,
  so `app/+native-intent.tsx` sends it to `/` (`isShareInHandoffUrl` in `model.ts`).

## New chat from a link

`amble://new?text=…` (also `amble://` and the `-foundation` schemes) opens the same chooser with the
text shown whole. Picking a project seeds the text into an unsent draft; the person sends it.
Includes MIT-licensed work, Copyright (c) 2026 kaishi00:

- A link never sends. Any app, web page, QR code or NFC tag can open one and an agent acts on what
  it reads, so `send=1` is not read. Its confirm sheet and Amble's composer both need one
  Send tap, and the composer shows and edits the whole text.
- `profile` and `title` are not read: the person picks the project and computer, and the chat is
  named the usual way.
- Text over 8,000 characters is refused whole (`SHARE_IN_LINK_TOO_LONG`), never cut short. A bare
  `amble://new` opens Amble as it is.
- `+native-intent.tsx` lands the link on `/` (`isShareInEntryUrl`); `host.tsx` reads it from
  `expo-linking`. Shared images come first; a link waits behind them.
- The link works in every phone build; only the share sheet entry needs `AMBLE_SHARE_IN=1`. It is
  not handled on web or desktop.

## Scope

- This version always starts a new chat. Sharing into an existing chat is designed, not
  built: [docs/design/share-in-existing-chat.md](../../../../../docs/design/share-in-existing-chat.md).
- Shared text, links, images and files (PDFs, documents, archives, audio and video) are accepted.
  Text and files are attached to an unsent draft; nothing sends until the person taps Send. A
  shared file larger than the upload limit fails in the chooser with `SHARE_IN_FAILED`.
- Translations: `i18n/resources/share-in.ts` holds the English text; the other languages override
  it in their locale catalogs.

## Native setup (iOS)

`AMBLE_SHARE_IN=1` makes prebuild generate a `ShareExtension` target
(`com.apple.product-type.app-extension`) that the phone app embeds in `PlugIns/`. The
extension target and its bundle id come from `expo-share-intent`'s defaults:

| Item       | Value                                                     |
| ---------- | --------------------------------------------------------- |
| Target     | `ShareExtension` (display name `Amble`)                   |
| Bundle id  | `net.lyrestudio.lyre.share-extension`                     |
| App Group  | `group.net.lyrestudio.lyre`, on the app and the extension |
| Activation | text, links, images up to 10, files up to 10              |

Do not pass `iosShareExtensionName: "Amble"`: the plugin uses that value as the Xcode
target name, and a target named like the app makes prebuild skip the extension entirely.

`scripts/finish-ios-share-extension.mjs` runs after prebuild and renames the embed phase to
"Embed Foundation Extensions", adds `RemoveHeadersOnCopy` and sets the display name. Run it
whenever prebuild regenerates `ios/`:

```sh
AMBLE_SHARE_IN=1 npx expo prebuild --platform ios --clean --no-install
NODE_PATH=app/node_modules node scripts/finish-ios-share-extension.mjs app/packages/app/ios
```

`node scripts/verify-foundation-ios-native-graph.mjs app/packages/app/ios` refuses an
archive that is missing the target, the embed phase, the product type or either side of
the App Group when `AMBLE_SHARE_IN=1`.

Apple needs the extension App ID and App Group registered, and the phone's own App ID must
carry the same App Group. Normal mobile releases set `AMBLE_SHARE_IN=1`, so the release needs an
App Store provisioning profile for `net.lyrestudio.lyre.share-extension` with the App Group,
saved base64 as the GitHub secret `IOS_SHARE_EXTENSION_APP_STORE_PROFILE_BASE64` in the
`apple-signing` environment. The extension profile is validated and passed to manual export by
`scripts/apple-signing.py`, and `config/apple/configure-ios.rb` signs the target with it.

Owner steps at Apple (not done from the repo):

1. Confirm App ID `net.lyrestudio.lyre.share-extension` exists and has the **App Groups**
   capability with `group.net.lyrestudio.lyre`.
2. Confirm the phone App ID `net.lyrestudio.lyre` also has that App Group, and regenerate both
   App Store profiles if either is missing it.
3. Save the extension profile (base64) as `IOS_SHARE_EXTENSION_APP_STORE_PROFILE_BASE64` in the
   GitHub `apple-signing` environment.

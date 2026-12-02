# Share in

Send a screenshot (or any image) to Amble from the iOS or Android share sheet. Amble opens a
chooser; the person picks a project and computer, and Amble opens a new chat there with the
images attached to an unsent draft.

The base app has no incoming share target. The `share-target`/`share-app` code under
`pair-device` is the outbound "Share app" feature and is unrelated.

## How it works

- `expo-share-intent` (pinned to the SDK 57 line) supplies the native pieces: an Android
  `ACTION_SEND` intent filter for `image/*` and an iOS Share Extension. `app.config.js` registers
  it only when `LYRE_SHARE_IN=1`.
- `host.tsx` mounts the provider and reads the shared payload. `model.ts` keeps images only
  (up to `SHARE_IN_MAX_IMAGES`) and counts what it left out; the chooser says so.
- `share-in-sheet.tsx` is the chooser. Opening it sends and copies nothing.
- `seed.ts` runs after the person picks a destination. It copies the images into managed
  attachment storage, saves them into a new-workspace draft, and the host routes to
  `/new?...&draftId=`. Cancelling leaves no files behind.
- The iOS extension reopens Amble with `<scheme>://dataUrl=<scheme>ShareKey`. That is not a route,
  so `app/+native-intent.tsx` sends it to `/` (`isShareInHandoffUrl` in `model.ts`).

## New chat from a link

`lyre://new?text=…` (also `amble://` and the `-foundation` schemes) opens the same chooser with the
text shown whole. Picking a project seeds the text into an unsent draft; the person sends it.
Includes MIT-licensed work, Copyright (c) 2026 kaishi00:

- A link never sends. Any app, web page, QR code or NFC tag can open one and an agent acts on what
  it reads, so `send=1` is not read. Its confirm sheet and Amble's composer both need one
  Send tap, and the composer shows and edits the whole text.
- `profile` and `title` are not read: the person picks the project and computer, and the chat is
  named the usual way.
- Text over 8,000 characters is refused whole (`SHARE_IN_LINK_TOO_LONG`), never cut short. A bare
  `lyre://new` opens Amble as it is.
- `+native-intent.tsx` lands the link on `/` (`isShareInEntryUrl`); `host.tsx` reads it from
  `expo-linking`. Shared images come first; a link waits behind them.
- The link works in every phone build; only the share sheet entry needs `LYRE_SHARE_IN=1`. It is
  not handled on web or desktop.

## Scope

- This version always starts a new chat. Sharing into an existing chat is designed, not
  built: [docs/design/share-in-existing-chat.md](../../../../../docs/design/share-in-existing-chat.md).
- Shared text, links and documents from the share sheet are ignored. Only the image activation
  rule is registered, so the share sheet does not offer Amble for those payloads at all.
- Translations: `i18n/resources/share-in.ts` holds the English text; the other languages override
  it in their locale catalogs.

## Native setup (iOS)

`LYRE_SHARE_IN=1` makes prebuild generate a `ShareExtension` target
(`com.apple.product-type.app-extension`) that the phone app embeds in `PlugIns/`. The
extension target and its bundle id come from `expo-share-intent`'s defaults:

| Item       | Value                                                     |
| ---------- | --------------------------------------------------------- |
| Target     | `ShareExtension` (display name `Amble`)                   |
| Bundle id  | `net.lyrestudio.lyre.share-extension`                     |
| App Group  | `group.net.lyrestudio.lyre`, on the app and the extension |
| Activation | images only, up to 10                                     |

Do not pass `iosShareExtensionName: "Amble"`: the plugin uses that value as the Xcode
target name, and a target named like the app makes prebuild skip the extension entirely.

`scripts/finish-ios-share-extension.mjs` runs after prebuild and renames the embed phase to
"Embed Foundation Extensions", adds `RemoveHeadersOnCopy` and sets the display name. Run it
whenever prebuild regenerates `ios/`:

```sh
LYRE_SHARE_IN=1 npx expo prebuild --platform ios --clean --no-install
NODE_PATH=app/node_modules node scripts/finish-ios-share-extension.mjs app/packages/app/ios
```

`node scripts/verify-foundation-ios-native-graph.mjs app/packages/app/ios` refuses an
archive that is missing the target, the embed phase, the product type or either side of
the App Group when `LYRE_SHARE_IN=1`.

Apple needs the extension App ID and App Group registered, and the phone's own App ID must
carry the same App Group. See the release record
[docs/releases/history/2026-11-25-apple-auth-watch-share-in.md](../../../../../docs/releases/history/2026-11-25-apple-auth-watch-share-in.md)
for what exists in the account and what the owner still has to do.

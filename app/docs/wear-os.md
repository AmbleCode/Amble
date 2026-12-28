# Wear OS companion

An optional watch app for Android phones. It is not built unless `LYRE_WEAR_COMPANION=1` is set,
and F-Droid builds never include it, because the watch link needs Google Play services.

## Where it lives

- Watch app (Kotlin, Compose for Wear OS): `packages/app/wearos/`.
- Phone end: `packages/app/modules/amble-watch-companion/android/`.
- Target generation: `packages/app/plugins/with-wear-companion.js` (copies the app to
  `android/wear`).
- Everything the phone decides is shared with the Apple Watch:
  `packages/app/src/features/mobile-viewer/watch-companion/`.

## What it does

- Lists what waits on you and every shared chat with its status, so you can see which are working.
- Allow once (confirmed first) or Deny, under the same limits as the Apple Watch.
- Reply with the watch's voice or keyboard input, reviewed before Send, including your quick asks.
  A note can wait for a busy chat and be cancelled.
- **Check connection** asks the phone for a new snapshot and says what is wrong if it cannot.

Not yet on Wear OS, although the Apple Watch has them: the Bots home with pictures, routines,
calls, voice notes transcribed by your computer, spoken replies, complications and tiles, haptics,
background refresh, the problem log, and starting a closed phone app.

## Pairing and authority

The watch and phone talk over the Wear OS Data Layer, which links only apps with the same package
name and signing key. The watch holds no sign-in, key or host address. It sends requests only to a
nearby phone. The phone rechecks access, consent and the exact request before acting, and nothing
is sent again automatically. Amble must be running on the phone; it need not be in front.

The snapshot is a Data Layer item. Google Play services can also sync such items between your own
devices through Google's servers when they are apart.

## Build and test

```bash
LYRE_WEAR_COMPANION=1 npx expo prebuild --platform android
cd android && ./gradlew :wear:testDebugUnitTest :wear:assembleDebug
```

Install the phone and watch debug APKs from the same build so their signatures match. A release
build of the watch app is unsigned and must be signed with the phone app's key.

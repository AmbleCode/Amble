# Wear OS companion

A watch app for Android phones. Releases from 0.2.9 ship it. It has been built and tested by
machine only: it has not been tried on a watch.

A local build leaves it out unless `LYRE_WEAR_COMPANION=1` is set. F-Droid builds never include
it, because the watch link needs Google Play services.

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
- Asks the phone for a new snapshot when it comes to the front and every 30 seconds while open.
  **Check connection** does the same on demand and says what is wrong if it cannot.

Not yet on Wear OS, although the Apple Watch has them: the Bots home with pictures, routines,
calls, voice notes transcribed by your computer, spoken replies, complications and tiles, haptics,
background refresh, the problem log, and starting a closed phone app.

## Pairing and authority

The watch and phone talk over the Wear OS Data Layer, which links only apps with the same package
name and signing key. The watch holds no sign-in, key or host address. It sends requests only to a
nearby phone. The phone rechecks access, consent and the exact request before acting, and nothing
is sent again automatically. Amble must be running on the phone; it need not be in front.

The snapshot is a Data Layer item: what waits on you and your shared chats, with their status.
Google Play services can also sync such items between your own devices through Google's servers
when Bluetooth is not available. Google says that path is
[end-to-end encrypted](https://developer.android.com/training/wearables/data/overview).

## Release

`foundation-android-build.yml` sets `LYRE_WEAR_COMPANION=1`, so the phone APK and AAB carry the
link and the same build makes the watch app. The signer gives both apps the same key. The watch
takes the phone's version code plus 1,000,000,000.

| Channel         | Phone                                | Watch                             |
| --------------- | ------------------------------------ | --------------------------------- |
| Google Play     | internal, then production            | `wear:qa`, then `wear:production` |
| Direct download | `Amble-Foundation-android-arm64.apk` | `Amble-Foundation-wear-os.apk`    |

Each pair links only within its channel: a phone app from Google Play will not talk to a watch APK
installed by hand, because the signing keys differ. The direct-download watch APK is installed with
`adb install` after turning on debugging on the watch.

The Wear OS steps run after the phone's and cannot fail the release. If Play refuses them, the run
shows a "Wear OS not on Google Play" warning.

### Google Play, once, by the account owner

1. Play Console > Amble > **Test and release > Advanced settings > Form factors**: **Add form
   factor > Wear OS**. This creates the Wear OS release tracks.
2. Put the bundle on Wear OS internal testing: the mobile release does it. If the release ran before
   step 1, upload the `-wear-os.aab` from that run's `signed-android` artifact (kept 7 days).
3. Under **Store listing**, add at least one Wear OS screenshot (square, at least 384 x 384, the
   app screen only, no frame or transparency) and mention Wear OS in the description.
4. Back in **Form factors**, choose **Opt in to Wear OS** and accept the review policy.
5. If the release's Wear OS production step warned, promote the Wear OS internal release to Wear OS
   production in Play Console. Google reviews the watch app separately.
6. Check that the **Data safety** form covers the watch link. Google publishes no declaration for
   the Wearable library, so this is the owner's call.

## Build and test

```bash
LYRE_WEAR_COMPANION=1 npx expo prebuild --platform android
cd android && ./gradlew :wear:testDebugUnitTest :wear:assembleDebug
```

Install the phone and watch debug APKs from the same build so their signatures match. A release
build of the watch app is unsigned; the release signer signs it with the phone app's key.

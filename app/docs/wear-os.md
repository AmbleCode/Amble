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

The same as the Apple Watch app:

- Bots home with each Bot's face or pet picture and state, then the other agents.
- A Bot's latest reply, Talk, typed notes, quick asks, and its routines with **Run now**.
- The requests inbox. Allow once is confirmed first and stays off until the whole command has been
  scrolled into view; a cut command can only be denied.
- Voice notes recorded on the watch and transcribed by your computer, reviewed before Send. A note
  can wait for a busy chat and be cancelled.
- Live calls in both directions, the running transcript, and the summary. A request that arrives
  during a call can be answered from the call.
- Talk mode (replies read aloud by the watch's voice), haptics and the always-on display.
- Tiles and watch face complications for Amble and for Talk to Amble.
- **Run in background**: refresh about every 15 minutes, keep the tile and face current, take
  incoming calls and hand the problem log to the phone while the app is closed.
- Call log, and a metadata-only problem log that you share from Amble on the phone.

Different from the Apple Watch, because Wear OS or the Android phone app differ:

- A phone app that Android has closed is not started by the watch. Open Amble on the phone once.
- A closed watch app cannot sound or vibrate for a call.
- There is no voice-assistant phrase for "Talk to Amble" and no double-tap gesture. Use the tile or
  the complication.
- A tile or complication shows a Bot's name (when **Bot on watch face** is on), not its picture.

The watch asks for the microphone the first time you talk or call.

## Pairing and authority

The watch and phone talk over the Wear OS Data Layer, which links only apps with the same package
name and signing key. The watch holds no sign-in, key or host address. It sends requests only to a
nearby phone. The phone rechecks access, consent and the exact request before acting, and nothing
is sent again automatically. Amble must be running on the phone; it need not be in front.

The snapshot is a Data Layer item: what waits on you, your Bots and your shared chats, with their status
and short replies. Recorded audio is sent to the phone as messages and is not stored on either side.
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

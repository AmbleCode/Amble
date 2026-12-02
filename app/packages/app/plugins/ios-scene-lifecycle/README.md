# iOS scene lifecycle

`with-ios-scene-lifecycle.js` moves the Expo 54 Swift template's existing window
and React startup into `AmbleSceneDelegate.swift`. Prebuild appends that class to
AppDelegate.swift so it belongs to the existing native target. The application
delegate still initializes the factory and owns Expo module subscribers. The
scene owns the window, forwards lifecycle and link events, seeds cold-start link
options before JS starts, and reuses the root on scene reconnection.

This addresses the iOS 27 launch trap for apps linked against the iOS 27 SDK.
The plugin preserves paste-input setup in the moved startup block and refuses
unknown templates or an existing foreign scene manifest. Its single-window
manifest does not enable multiple app windows. Replace this compatibility layer
with Expo's supported scene implementation when upgrading to a suitable SDK;
Expo 54 does not provide `ExpoAppSceneDelegate`.

Run the plugin's node tests and the paste-input tests, then validate native
compilation, cold/warm links, foreground/background transitions and continued
physical-device operation. A successful `devicectl launch` response alone is
insufficient: UIKit can terminate the process immediately after accepting it.

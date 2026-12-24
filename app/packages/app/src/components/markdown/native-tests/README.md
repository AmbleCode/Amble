# iOS selectable Markdown layout regression

The native owner is patched in `app/patches/react-native-uitextview+2.2.0.patch`.
Its rendered attributed string must come from the current spans even when Yoga
reuses a measured size or Fabric clones a paragraph. The previous implementation
stored text as a measurement side effect; five cases below fail with that code.

From the repository root, after applying the existing dependency patches:

```sh
node --test app/packages/app/src/components/markdown/native-tests/uitextview-layout.node-test.mjs
```

This compiles the installed C++ source and header against small React Native
interfaces, then exercises history, clones, streaming growth, paragraph isolation,
formatted Unicode/line breaks, font scaling and removed text. It requires a C++17
compiler: `c++` on macOS/Linux or `cl` in a Windows Visual Studio developer shell.
Set `CXX` to select another compiler. `AMBLE_UITEXTVIEW_TEST_SOURCE` selects an
alternate directory containing the two native files for a before/after check.

The fixture models a size-cache hit by calling `layout` without `measureContent`.
It does not emulate UIKit drawing, Yoga measurement, native selection gestures or
link hit-testing. Acceptance on a rebuilt iOS client must additionally check a long
streamed response, completion, scrolling out and back, reopening the conversation,
rotation, enlarged text, cross-span selection and existing link actions.

## UIKit update lifecycle regression

The October 10 follow-up also repairs publishing from `drawRect`. A streamed
prefix can remain visible when the parent is not painted again. Text and frame
updates now run in Fabric `finalizeUpdates` and UIKit `layoutSubviews`.

On macOS, reserve and boot an iOS simulator through its existing owner, then run:

```sh
AMBLE_IOS_SIMULATOR_UDID=<reserved-booted-udid> node --test app/packages/app/src/components/markdown/native-tests/uitextview-render.node-test.mjs
```

This compiles the actual installed `RNUITextView.mm` with real UIKit and small
React Native mount/state/event interfaces. Eight scenarios check streamed prefix
replacement, narrow-to-phone reflow, selection survival, recycling, Unicode line
reporting, removed text, pending layout and paragraph isolation **without another
parent paint**. It installs/removes only its uniquely named test app; it never
boots, shuts down or erases a simulator. `AMBLE_UITEXTVIEW_TEST_SOURCE` can select
the before-fix native directory for a negative control. Windows skips this UIKit
suite explicitly. A skip is not a pass.

The fixture does not mount the full React Native application, dispatch link
gestures or establish physical iPhone acceptance. Those checks and the exact
rebuilt iOS artifact remain required. The original C++ fixture establishes text
state only; it cannot qualify this UIKit lifecycle correction.

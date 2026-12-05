# Split-display apps (iPhone Duo, Surface Duo, foldables)

Use this when a person builds or tests an app for a device with two screens or a folding
display: iPhone Duo, Surface Duo, or "a split-screen app".

## Test it in Amble

Open the app preview's device menu (Phones, **Foldables**, ...) and pick:

| Preset                     | Fold                                                             |
| -------------------------- | ---------------------------------------------------------------- |
| iPhone Duo inner (approx.) | One continuous display, vertical crease at the centre (0 px gap) |
| iPhone Duo outer (approx.) | Single screen, no fold                                           |
| Surface Duo, dual screen   | Two 540 px screens, 34 px hinge                                  |

Rotate with the existing Rotate preview button; the fold turns with it. Amble draws the fold
over the preview and tells the page about it, so the app sees real segments instead of one
big rectangle. A custom size or a pane-filling preview has no fold, because its position
cannot be assumed. This is an Amble desktop feature: the browser preview on the web or a phone shows the plain
size without a fold.

iPhone Duo sizes divide Apple's published pixels (outer 1398x2034, inner 1878x2670) by an
assumed 3x scale, which Apple has not stated. Treat them as estimates.

## Build the app for it

Do not branch on the device name. Read the segments the browser reports. The
[split-display](split-display/) folder is a copyable starter for React, Expo web and React
Native (copy it into the app, for example `src/split-display/`):

- `segments.ts`: pure `readViewportSegments`, `describeSegments`, `subscribeViewportSegments`
  over `window.viewport.segments` and the `horizontal/vertical-viewport-segments` media features.
- `useWindowSegments()`: re-renders when the device folds, unfolds or rotates and returns
  `{ segments, split, arrangement, hinge }`. One segment on an ordinary display.
- `<SplitLayout panes={[list, detail]} single={...} />`: one pane per screen, nothing in the
  hinge; shows `single` (or both panes stacked) on one screen.
- `setNativeSegmentSource()`: the seam for a native iOS/Android fold source. Native reports one
  screen until an app registers one.

CSS-only layouts work too:

```css
@media (horizontal-viewport-segments: 2) {
  .app {
    display: grid;
    grid-template-columns: env(viewport-segment-width 0 0) env(viewport-segment-width 1 0);
    column-gap: calc(env(viewport-segment-left 1 0) - env(viewport-segment-right 0 0));
  }
}
@media (vertical-viewport-segments: 2) {
  .app {
    display: grid;
    grid-template-rows: env(viewport-segment-height 0 0) env(viewport-segment-height 0 1);
    row-gap: calc(env(viewport-segment-top 0 1) - env(viewport-segment-bottom 0 0));
  }
}
```

Design rules that hold for every split device:

- Put one self-contained pane on each screen (list | detail, editor | preview, controls | content).
  Never let a button, text line or form field straddle the hinge.
- Keep working when the app is single-screen: the same code must render the one-segment case.
- Rotation changes the fold direction (side by side becomes top and bottom). Do not assume
  `horizontal-viewport-segments`; check both media features.

## Check your work

1. Pick the preset, rotate, and screenshot each orientation.
2. Confirm in the page: `readSegments()` returns two entries with the widths in the table
   above.
3. Report what you verified. This emulation covers web content in Amble's preview, not a
   native iOS or Android binary and not real hardware.

## Limits

- Web content only. A React Native/Expo native build is not given these segments; Apple has not
  published a native fold/posture API for iPhone Duo that Amble can reproduce, so the starter's
  native side reports one screen until `setNativeSegmentSource` is wired to a real source.
  Test the layout through Expo web in the preview. State this instead of claiming a native Duo
  test.
- The fold geometry for iPhone Duo is an estimate (see above). Apple publishes no hinge gap.

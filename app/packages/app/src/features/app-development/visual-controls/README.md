# Visual controls

Adjust layout, type and styling of a preview surface without hand-editing CSS. The
feature owns a bounded control set, the change-set computation, a live preview
transport, and the confirmation gate. It never writes to project files.

## Public entry

`index.ts` exposes the feature. Host surfaces compose `VisualControlsPanel`; tooling
and tests can use the pure model directly:

- `VISUAL_CONTROLS` — the bounded control catalog.
- `buildChangeSet(target, state, tokens, options?)` — pure; resolves the selected
  options to declarations, a CSS rule, a unified diff and a React Native style object.
- `evaluateChangeSetApply({ changeSet, confirmed })` — the single gate before anything
  may be written.
- `VisualControlsPanel` — the composed UI.
- `visualTokensFromTheme(theme)` — adapter over `styles/theme.ts`.

## Targets

A target is either an element or the whole surface:

- `elementTarget(selector, label?, path?)` matches the descriptor an element inspector
  (WS1) can produce for a selected element. No cross-feature import is required: the
  inspector maps its descriptor onto this shape.
- `surfaceTarget(id, label)` is the fallback when nothing is selected. Its selector is
  `[data-visual-surface="<id>"]`.

## Controls and change sets

The control set is bounded on purpose: padding, size, weight, alignment, text colour
and background colour, each picking from declared options that resolve through the app
theme. A control that is unset emits nothing, so the change set only carries what the
user chose.

`buildChangeSet` produces reviewable output, never a hidden mutation:

- `declarations` — `property`, resolved `value`, bounded `token` and label.
- `cssText` — the rule the change set represents.
- `diff` — a unified diff against an empty original, or against `originalCss` when the
  caller supplies the block being replaced. `isEmpty` is true exactly when the diff has
  no reviewable output.
- `rnStyle` — the React Native equivalent for an in-app preview.

Passing `originalCss` is what makes a cleared change set show as a removal rather than
an empty diff.

## Live preview and apply

`createPreviewTransport()` is platform-resolved. The web variant writes inline CSS
properties to the target element through the preview DOM and restores every property it
touched on `clear`. The native/base variant is inert and carries the reason, so a
change set stays exportable on surfaces that cannot preview in place. Neither variant
touches project files.

Writing anywhere is gated on both a non-empty change set and an explicit confirmation.
`evaluateChangeSetApply` is the enforceable check; the panel disables its apply action
until it passes. `VisualControlsPanel` only reports through `onExport` and `onApply`
callbacks — the host owns copying, saving or applying the result, and must itself only
act on an allowed decision.

The local Electron project pane now labels its confirmed callback **Review source
edit** and delegates persistence to `visual-source-edit`. Other hosts retain their
export/copy owner. `applyLabel` names the composed outcome; the controls still own
no filesystem writes. See that feature's guide for supported explicit stylesheets,
guarded apply/revert and actual preview verification.

## Evidence

`change-set.test.ts` covers value resolution, token bounding, the surface/element
selectors, the addition and removal diffs, the React Native projection and the apply
gate. Live DOM preview, installed-device rendering and any project-file writer remain
separate from these source checks.

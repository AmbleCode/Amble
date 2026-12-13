# Composer send behavior

`index.tsx` owns three presentations of the same controlled preference, all using
the existing Interrupt (OctagonX), Steer (Compass) and Queue (ListPlus) icons:

1. **Legacy:** the existing click-to-expand selector in the desktop editor slot
   or compact toolbar, when the bottom bar cannot fit one icon. Native, compact
   and touch-capable surfaces retain this behavior.
2. **Menu:** one current-mode icon in the bottom bar's free space before the
   context/voice controls. It opens an anchored popover of three vertical icon
   radios. Selection applies the preference and closes; Escape/outside click
   closes and returns focus. The existing menu engine owns that lifecycle.
3. **Inline:** three horizontal icon radios directly in the bottom bar, with
   roving focus and arrows/Home/End, without an opening click.

The bottom-bar icons use `ICON_SIZE.md` (16px), 28px tight control targets and
4px inter-icon gaps: the inline group is 92px, the menu trigger is 28px. A selected
radio uses blue accent color and a slightly heavier icon stroke, without a
selected container or outline; unselected icons use muted gray. Selection remains
perceivable without color.
`aria-checked` and keyboard focus indication remain. Each icon has the existing translated name/description
tooltip on hover and keyboard focus. The legacy selector has no per-option
shortcut hints, so no new hints are invented. No text labels appear in the bar
or menu. Placement preserves the measured bar and editor dimensions. The shared
composer row includes the 32px Usage account indicator (`SPACING[8]`); the
send radios remain 28px. Standalone 28px bars still fit the same selector.

The candidates, bar, occupied left controls and right controls are measured in
the browser. Absolute slots keep measurement independent of presentation. Free
width reserves the existing 4px gap on each side of the candidate. Each upward
transition during row resizing requires 12px spare width; downward transitions
happen only when the current presentation no longer fits. At an unchanged row
width, changes to occupied controls (including Send/Stop) recover immediately
when the larger presentation fits, without becoming trapped in the resize band.
The legacy control is unmounted whenever
either bottom-bar state is visible; inactive menus unmount and dismiss.
Placement is independent of parent turn liveness, so idle, queued, Working and
subagent-only work can all show the fitting control. The earlier active-turn
gate could hide it despite free space. No feature flag or preference gates it.
Long labels/enlarged interface text still affect measured neighboring controls,
with the same three-state decision. No editor remount is introduced.
The placement hook owns and disposes its observers and scheduled frame. Hidden
retained panes keep their last measurement. Keyboard focus follows the selector
when its placement changes, without taking focus from the editor.

The 0.2.5 composer temporarily rendered only the inline group, which left the
collapsed selector unavailable when free width was insufficient. The shared
composer hosts all three measured presentations again: the tab-accessible inline
group, the anchored menu, and the collapsed selector over the editor surface.
Preference, submission and draft ownership are unchanged.

## Preference scope

Composer selections update the saved device preference through `useAppSettings`, shared by
every conversation and Settings > General > Sending. The per-conversation Multitask override,
its `amble-multitask-send-behaviors-v1` store and `useMultitaskSendBehavior` were removed with
task modes (2026-11-15). A saved override entry is no longer read and is left in storage.

## Retention map

| Behavior                                             | Owner / destination                                                                                                               | Verification                                                                                   |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Ordinary preference and Settings > General > Sending | Composer's existing `useAppSettings` callback; saved device preference shared by normal composers                                 | Callback unchanged;                                                                            |
| Send, Queue, Steer, shortcuts and dictation          | Existing composer submission and input action owners                                                                              | Input state/label tests and integrated send/queue browser checks                               |
| Narrow and compact selection, tooltips, labels       | Existing selector in its original slot                                                                                            | Retained selector unit/browser cases plus integrated captures                                  |
| Drafts, attachments and shared-queue edits           | Existing composer/editor and `features/queueing/shared-queue` owners                                                              | Integrated draft checks and shared-queue tests; busy state reaches both selector presentations |
| Accessible selection and keyboard                    | Inline radiogroup or anchored menu radio items; accent/heavier selected icon, radio state, keyboard focus, tooltips, roving focus | Selector browser cases and integrated keyboard/dismissal checks                                |
| Translations                                         | Existing Sending option/description/label keys in every locale                                                                    | Existing locale-resource test; no new strings                                                  |

Task evidence, including failed diagnostic attempts and remaining acceptance
limits, is recorded in the repository release test ledger under October 9, 2026;
receipts and integrated app captures (final v3 from a static Expo export) are under
`output/composer-send-behavior-20261009/`. Browser evidence does not establish an
installed Electron build or physical phone acceptance.

The October 10 selected-outline and post-send recovery correction is recorded in
`docs/implementation/composer-send-sizing-20261010.md`, with fresh attempts and
captures under `output/composer-send-sizing-20261010/`.

## Shared responsive composer toolbar

Guided and Developer compose the same bottom toolbar and model-picker owners.
The actual allocated agent-control width, current controls, interface text size
and translated task label determine the presentation; a narrow desktop pane
uses the same fitting controls as a compact surface. A fitting desktop row
retains Task, Model, Thinking, permission Mode and provider features. When those
controls cannot fit, the existing model/settings sheet receives Task and advanced
controls, and the model label uses ellipsis. Growing the pane restores controls.
Guided retains Change app, Plan, Ask a question and More task options with their
existing selection, persistence and submission behavior. Presentation does not
replace Guided task intent with Developer choices.

The editor stays mounted beside the control owner during these transitions.
Actual Guided AI setup, loading and owner-management feedback use their existing
readiness gates in a contextual slot, separate from the compact bottom toolbar.
For the shared web composer, insufficient inline send-selector space places its
existing one-icon menu before Usage/voice/send in the bottom row. Its selected
preference and menu lifecycle remain owned here; no extra editor row is created.
Legacy MessageInput consumers without shared control composition retain their
original fallback.

| Retained behavior                                            | Shared destination / evidence                                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Guided primary/advanced tasks and saved intent               | Same TaskModeControl, in the fitting toolbar or existing settings disclosure; actual keyboard/store browser checks              |
| Model/provider search, grouping, readiness, setup and errors | Existing Developer CombinedModelSelector on fitting desktop; existing shared CompactModelSheet at constrained width/platform    |
| Thinking, permissions and provider features                  | Existing controls on desktop or stacked readable controls in the shared settings sheet                                          |
| Text/images and selected model/task during resize            | Existing draft/input owners; actual Composer resize tests retain editor identity, focus, text, attachments and selections       |
| Send, Queue, Steer, dictation and Stop                       | Existing action owners in the same bottom row; unchanged direct selector tests plus refreshed accepted-draft browser regression |

The October 10 width correction's owned ledger fragment and finite evidence are
`docs/releases/fragments/composer-toolbar-fit-20261010.md` and
`output/composer-accepted-draft-20261010/toolbar-fit-01/`. The browser fixtures do
not establish installed desktop, native phone or live provider acceptance.

### Remaining model-label space

The model/settings owner receives the space left by the actual action row. In
its constrained toolbar, model text fills that allocation before ellipsis;
the provider decoration stays in the model browser. The realtime voice target
remains present, without an extra leading spacer. On a touch row where two
44px entrances cannot fit, the model trigger opens the same combined model and
agent settings sheet instead of squeezing it beside a duplicate settings
button. More width restores the separate settings entrance. Guided task options,
selection and authority remain with their existing owners.

The October 11 follow-up is recorded in
`docs/releases/fragments/composer-toolbar-space-20261011.md` and
`output/composer-accepted-draft-20261010/toolbar-space-02/`. The earlier gallery
fixture omitted the realtime-voice glyph and compact breakpoint. Corrected
fixture captures show that occupied action space; they are browser evidence,
not installed or live-provider acceptance.

### Fitting controls recover independently of compact hints

A compact parent layout hint selects the initial density, not a permanent
model/settings-only toolbar. Once the actual allocated control row fits Task,
Model, Thinking, permissions and provider features, those controls return in
both experiences. All sibling controls count toward the task-label budget;
actual compact form factors also reserve their 44px trigger targets. The shown
task and permission labels and task caret determine their budget, so a generic
longer placeholder cannot prevent recovery. The existing web task-label owner
also reports its natural text width; Larger text uses that observed width rather
than a conservative character estimate. Hidden labels do not replace the current
measurement, and native targets retain the existing estimate fallback. Model
text continues to use the remaining width before ellipsis.

The existing model and control components still choose native/touch sheets or
anchored desktop pickers from their actual platform and form factor. Toolbar
width does not override that modality. Shrinking and growing preserve the
editor, text/images, selected model and Guided-specific task choices.

The October 11 recovery witness, retained failed attempts and fresh checks are
in `output/composer-accepted-draft-20261010/toolbar-recovery-04/`. This is source
and browser-fixture evidence; installed builds and physical devices retain
separate acceptance.

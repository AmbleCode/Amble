# Thinking visibility

One device-local `showThinking` preference controls all providers. Chat and
Appearance compose `ReasoningVisibilitySettings` through the explicit `settings/index` entry
point. It precedes **Always expand reasoning**, which renders only while thinking
is visible. Hiding it retains `autoExpandReasoning` and all conversation drafts.
The default is visible, preserving previously supplied provider reasoning.

The public `index.ts` exports the pure summary preference and presentation filter.
Stream presentation filters `thought` source items before plugin transforms for
both history and the live head. Canonical data is retained, so off/on restores
received summaries, including content that arrived while hidden.

Explicit user sends and first-message creation carry `reasoningSummary: "auto"`
or `"none"`. The daemon client serializes this only when the connected computer
advertises `features.agentReasoningSummary`; older hosts retain their original
request shape. Codex maps it to the native turn's `summary`. Other providers
retain their supported reasoning stream. Omitted fields retain provider defaults.
This changes neither reasoning effort nor ongoing turns, authority, image review,
provider configuration or another client's visibility. Summary availability still
depends on the model/provider. Raw internal reasoning is not exposed.

Verification and limits are tracked in the
[implementation record](../../../../../../docs/implementation/reasoning-visibility-20261017.md).

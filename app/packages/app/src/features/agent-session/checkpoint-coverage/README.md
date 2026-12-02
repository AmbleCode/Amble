# Checkpoint coverage

Public entry: `index.ts`. The existing message Undo menu composes mode-specific
coverage before its explicit Restore action. Choosing a mode performs no operation;
Back returns to the retained choices and preserves the composer draft. Closing or
changing the target discards that review. The native provider and host retain
availability, file snapshots, conversation restoration, authorization and errors.

The coverage disclosure is composed in this review and the composer's context
controls. It describes provider/tool eligibility and host-local limits without
requesting a capture, preview or restore. Actual file availability and exact bytes
remain in the protected host review. Newer or unknown changes refuse restoration;
no force overwrite is offered. An already-open reviewed diff remains readable on
apply failure. File checkpoints retain the file pane's version-inspection owner.

Protected message Undo covers observed foreground Claude Write/Edit changes.
Unrelated pre-existing manual edits in tracked source are excluded and must remain
unchanged; they never become restore targets. Unknown shell/helper effects, other
providers and retained history without evidence remain unavailable. Editor
checkpoints are provider-independent and remain separate from message Undo.
See the server's `safe-rewind` public entry/README for source and write boundaries.

Evidence: `docs/implementation/checkpoint-coverage-20261008.md` at the repository root.

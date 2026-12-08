// Owner decision for 0.2.4: keep Compare implementations out of every entry point.
// The screen, route, storage, text, translations and tests stay in the tree so the
// feature can return later by flipping this switch. The device preference is still
// read when the entry points are re-enabled.
export const COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED = false;

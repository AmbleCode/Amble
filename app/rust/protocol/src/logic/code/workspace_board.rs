//! `workspaceBoardDefaultColumns` of `src/workspace-board.ts`.

use serde_json::{json, Value};

pub const WORKSPACE_BOARD_MAX_CARDS: usize = 4_000;

/// Portions Copyright (c) 2026 Lovecast Inc. MIT License.
/// Amble keeps the labels but uses its own palette and no completion semantics.
pub fn workspace_board_default_columns() -> Value {
    json!([
        { "id": "todo", "name": "Todo", "color": "neutral" },
        { "id": "in-progress", "name": "In progress", "color": "blue" },
        { "id": "in-review", "name": "In review", "color": "violet" },
        { "id": "completed", "name": "Done", "color": "emerald" },
    ])
}

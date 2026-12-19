//! What a hand-written port of a TypeScript function looks like.

use serde_json::Value;

/// The port of one `refine`, `superRefine`, `transform`, `preprocess` or unsupported construct.
pub struct Hook {
    /// The id from `hooks-manifest.json`. It contains a hash of the TypeScript function, so a
    /// changed function no longer matches its old port.
    pub id: &'static str,
    pub run: HookImpl,
}

pub enum HookImpl {
    /// `refine` and `z.custom`: true accepts.
    Refine(fn(&Value) -> bool),
    /// `superRefine` or a check that also edits the value: true accepts.
    Check(fn(&mut Value) -> bool),
    /// `transform`, `preprocess` and coercions. `None` is JavaScript's `undefined`;
    /// `Err` rejects the input.
    Transform(fn(Option<Value>) -> Result<Option<Value>, String>),
}

impl Hook {
    pub const fn refine(id: &'static str, run: fn(&Value) -> bool) -> Self {
        Self {
            id,
            run: HookImpl::Refine(run),
        }
    }

    pub const fn check(id: &'static str, run: fn(&mut Value) -> bool) -> Self {
        Self {
            id,
            run: HookImpl::Check(run),
        }
    }

    pub const fn transform(
        id: &'static str,
        run: fn(Option<Value>) -> Result<Option<Value>, String>,
    ) -> Self {
        Self {
            id,
            run: HookImpl::Transform(run),
        }
    }
}

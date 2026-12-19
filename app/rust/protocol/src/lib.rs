//! Amble's wire protocol, generated from the zod schemas in `app/packages/protocol`.
//!
//! Validation ([`Schema::validate`]) reproduces zod: the same inputs are accepted and the
//! same normalised value comes out. [`Schema::parse`] then reads that value into a Rust type.
//! A schema that depends on a hand-written rule which has not been ported yet fails with
//! [`Failure::Unported`]; it never accepts.

#[macro_use]
pub mod wire;
mod engine;
#[rustfmt::skip]
#[allow(clippy::all)]
pub mod generated;
mod hooks;

use std::marker::PhantomData;

use serde_json::Value;

pub use engine::Failure;
pub use hooks_api::{Hook, HookImpl};
pub use wire::{Wire, WireError};

mod hooks_api;
mod hooks_util;
pub mod logic;

/// Every hook id the schemas refer to.
pub fn hook_ids() -> &'static [&'static str] {
    generated::table::HOOK_IDS
}

/// Every hand-written hook.
pub fn ported_hooks() -> impl Iterator<Item = &'static Hook> {
    hooks::MODULES.iter().flat_map(|module| module.iter())
}

/// One exported zod schema and the Rust type of what it produces.
pub struct Schema<T> {
    node: u32,
    output: PhantomData<fn() -> T>,
}

impl<T: Wire> Schema<T> {
    pub(crate) const fn new(node: u32) -> Self {
        Self {
            node,
            output: PhantomData,
        }
    }

    /// zod's `safeParse`: the normalised value, or why the input is refused.
    pub fn validate(&self, input: &Value) -> Result<Value, Failure> {
        engine::parse(self.node, input)
    }

    /// The hooks this schema can reach that are not ported. While any remain, some inputs
    /// fail with [`Failure::Unported`].
    pub fn unported_hooks(&self) -> Vec<&'static str> {
        engine::unported_hooks(self.node)
    }

    /// Validates and reads the result into its Rust type.
    pub fn parse(&self, input: &Value) -> Result<T, Failure> {
        let value = self.validate(input)?;
        T::from_wire(value).map_err(|error| Failure::Invalid(error.to_string()))
    }
}

/// Type-erased view of a [`Schema`].
pub struct Root {
    /// `<module>::<TypeScript export name>`.
    pub name: &'static str,
    pub validate: fn(&Value) -> Result<Value, Failure>,
    pub unported_hooks: fn() -> Vec<&'static str>,
    /// Reads a validated value into the Rust type and writes it out again.
    pub roundtrip: fn(Value) -> Result<Value, WireError>,
}

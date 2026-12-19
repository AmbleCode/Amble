//! Conversion between validated JSON and the generated types. Macros instead of serde derives
//! keep a few thousand types cheap to compile.

use std::collections::BTreeMap;

use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Map, Value};

use crate::Schema;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WireError(pub String);

impl std::fmt::Display for WireError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl std::error::Error for WireError {}

pub trait Wire: Sized {
    fn from_wire(value: Value) -> Result<Self, WireError>;
    fn to_wire(&self) -> Value;
}

/// Use a generated type with serde: `serde_json::from_str::<Json<Hello>>(text)`.
/// This converts only; call [`Schema::parse`] on untrusted input.
#[derive(Debug, Clone, PartialEq)]
pub struct Json<T>(pub T);

impl<T: Wire> Serialize for Json<T> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.0.to_wire().serialize(serializer)
    }
}

impl<'de, T: Wire> Deserialize<'de> for Json<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        T::from_wire(Value::deserialize(deserializer)?)
            .map(Json)
            .map_err(D::Error::custom)
    }
}

pub(crate) fn roundtrip<T: Wire>(_: &Schema<T>, value: Value) -> Result<Value, WireError> {
    Ok(T::from_wire(value)?.to_wire())
}

pub(crate) fn error<T>(why: impl Into<String>) -> Result<T, WireError> {
    Err(WireError(why.into()))
}

pub(crate) fn object(value: Value) -> Result<Map<String, Value>, WireError> {
    match value {
        Value::Object(map) => Ok(map),
        _ => error("expected an object"),
    }
}

pub(crate) fn required<T: Wire>(map: &mut Map<String, Value>, key: &str) -> Result<T, WireError> {
    match map.remove(key) {
        Some(value) => T::from_wire(value),
        None => error(format!("missing \"{key}\"")),
    }
}

pub(crate) fn optional<T: Wire>(
    map: &mut Map<String, Value>,
    key: &str,
) -> Result<Option<T>, WireError> {
    map.remove(key).map(T::from_wire).transpose()
}

/// JSON `null`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Null;

impl Wire for Null {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        match value {
            Value::Null => Ok(Null),
            _ => error("expected null"),
        }
    }
    fn to_wire(&self) -> Value {
        Value::Null
    }
}

impl Wire for Value {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        Ok(value)
    }
    fn to_wire(&self) -> Value {
        self.clone()
    }
}

impl Wire for String {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        match value {
            Value::String(text) => Ok(text),
            _ => error("expected a string"),
        }
    }
    fn to_wire(&self) -> Value {
        Value::String(self.clone())
    }
}

impl Wire for bool {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        value
            .as_bool()
            .map_or_else(|| error("expected a boolean"), Ok)
    }
    fn to_wire(&self) -> Value {
        Value::Bool(*self)
    }
}

const SAFE: f64 = 9_007_199_254_740_991.0;

impl Wire for i64 {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        match (value.as_i64(), value.as_f64()) {
            (Some(n), _) => Ok(n),
            // JSON such as `1.0` is an integer to JavaScript.
            (None, Some(n)) if n.fract() == 0.0 && n.abs() <= SAFE => Ok(n as i64),
            _ => error("expected an integer"),
        }
    }
    fn to_wire(&self) -> Value {
        Value::from(*self)
    }
}

impl Wire for f64 {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        value
            .as_f64()
            .map_or_else(|| error("expected a number"), Ok)
    }
    fn to_wire(&self) -> Value {
        if self.fract() == 0.0 && self.abs() <= SAFE {
            Value::from(*self as i64)
        } else {
            Value::from(*self)
        }
    }
}

/// `null` is `None`.
impl<T: Wire> Wire for Option<T> {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        match value {
            Value::Null => Ok(None),
            other => T::from_wire(other).map(Some),
        }
    }
    fn to_wire(&self) -> Value {
        self.as_ref().map_or(Value::Null, Wire::to_wire)
    }
}

impl<T: Wire> Wire for Box<T> {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        T::from_wire(value).map(Box::new)
    }
    fn to_wire(&self) -> Value {
        (**self).to_wire()
    }
}

impl<T: Wire> Wire for Vec<T> {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        match value {
            Value::Array(items) => items.into_iter().map(T::from_wire).collect(),
            _ => error("expected an array"),
        }
    }
    fn to_wire(&self) -> Value {
        Value::Array(self.iter().map(Wire::to_wire).collect())
    }
}

impl<T: Wire> Wire for BTreeMap<String, T> {
    fn from_wire(value: Value) -> Result<Self, WireError> {
        object(value)?
            .into_iter()
            .map(|(key, value)| Ok((key, T::from_wire(value)?)))
            .collect()
    }
    fn to_wire(&self) -> Value {
        Value::Object(self.iter().map(|(k, v)| (k.clone(), v.to_wire())).collect())
    }
}

macro_rules! field_type {
    (req, $type:ty) => { $type };
    (opt, $type:ty) => { Option<$type> };
}

macro_rules! read_field {
    (req, $map:ident, $key:literal) => {
        $crate::wire::required(&mut $map, $key)?
    };
    (opt, $map:ident, $key:literal) => {
        $crate::wire::optional(&mut $map, $key)?
    };
}

macro_rules! write_field {
    (req, $map:ident, $key:literal, $value:expr) => {
        $map.insert($key.to_owned(), $crate::wire::Wire::to_wire($value));
    };
    (opt, $map:ident, $key:literal, $value:expr) => {
        if let Some(value) = $value {
            $map.insert($key.to_owned(), $crate::wire::Wire::to_wire(value));
        }
    };
}

/// An object. `opt` fields may be absent; a type with `extra` keeps unknown keys.
macro_rules! wire_struct {
    ($name:ident { $($kind:ident $key:literal $field:ident: $type:ty,)* }) => {
        #[derive(Debug, Clone, PartialEq)]
        pub struct $name {
            $(pub $field: field_type!($kind, $type),)*
        }
        impl $crate::wire::Wire for $name {
            fn from_wire(value: serde_json::Value) -> Result<Self, $crate::wire::WireError> {
                #[allow(unused_mut)]
                let mut map = $crate::wire::object(value)?;
                let result = Self { $($field: read_field!($kind, map, $key),)* };
                // Refusing leftovers keeps union members from claiming each other's data.
                if !map.is_empty() {
                    return $crate::wire::error(concat!("unknown key for ", stringify!($name)));
                }
                Ok(result)
            }
            fn to_wire(&self) -> serde_json::Value {
                #[allow(unused_mut)]
                let mut map = serde_json::Map::new();
                $(write_field!($kind, map, $key, &self.$field);)*
                serde_json::Value::Object(map)
            }
        }
    };
    ($name:ident extra { $($kind:ident $key:literal $field:ident: $type:ty,)* }) => {
        #[derive(Debug, Clone, PartialEq)]
        pub struct $name {
            $(pub $field: field_type!($kind, $type),)*
            pub extra: serde_json::Map<String, serde_json::Value>,
        }
        impl $crate::wire::Wire for $name {
            fn from_wire(value: serde_json::Value) -> Result<Self, $crate::wire::WireError> {
                #[allow(unused_mut)]
                let mut map = $crate::wire::object(value)?;
                Ok(Self { $($field: read_field!($kind, map, $key),)* extra: map })
            }
            fn to_wire(&self) -> serde_json::Value {
                #[allow(unused_mut)]
                let mut map = self.extra.clone();
                $(write_field!($kind, map, $key, &self.$field);)*
                serde_json::Value::Object(map)
            }
        }
    };
}

/// A closed set of strings.
macro_rules! wire_enum {
    ($name:ident { $($variant:ident = $text:literal),* }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub enum $name { $($variant,)* }
        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $(Self::$variant => $text,)* }
            }
        }
        impl $crate::wire::Wire for $name {
            fn from_wire(value: serde_json::Value) -> Result<Self, $crate::wire::WireError> {
                match value.as_str() {
                    $(Some($text) => Ok(Self::$variant),)*
                    _ => $crate::wire::error(concat!("unexpected value for ", stringify!($name))),
                }
            }
            fn to_wire(&self) -> serde_json::Value {
                serde_json::Value::String(self.as_str().to_owned())
            }
        }
    };
}

/// A union tried in declaration order.
macro_rules! wire_union {
    ($name:ident { $($variant:ident($type:ty),)* }) => {
        #[derive(Debug, Clone, PartialEq)]
        pub enum $name { $($variant($type),)* }
        impl $crate::wire::Wire for $name {
            fn from_wire(value: serde_json::Value) -> Result<Self, $crate::wire::WireError> {
                $(
                    if let Ok(found) = <$type as $crate::wire::Wire>::from_wire(value.clone()) {
                        return Ok(Self::$variant(found));
                    }
                )*
                $crate::wire::error(concat!("no member of ", stringify!($name), " fits"))
            }
            fn to_wire(&self) -> serde_json::Value {
                match self { $(Self::$variant(inner) => $crate::wire::Wire::to_wire(inner),)* }
            }
        }
    };
}

/// A union selected by the string in one key.
macro_rules! wire_tagged {
    ($name:ident, $key:literal { $($($tag:literal)|+ => $variant:ident($type:ty),)* }) => {
        #[derive(Debug, Clone, PartialEq)]
        pub enum $name { $($variant($type),)* }
        impl $crate::wire::Wire for $name {
            fn from_wire(value: serde_json::Value) -> Result<Self, $crate::wire::WireError> {
                match value.get($key).and_then(serde_json::Value::as_str) {
                    $(Some($($tag)|+) => {
                        <$type as $crate::wire::Wire>::from_wire(value).map(Self::$variant)
                    })*
                    _ => $crate::wire::error(concat!("unknown tag for ", stringify!($name))),
                }
            }
            fn to_wire(&self) -> serde_json::Value {
                match self { $(Self::$variant(inner) => $crate::wire::Wire::to_wire(inner),)* }
            }
        }
    };
}

/// One row of `generated::ROOTS`.
macro_rules! root {
    ($name:literal, $schema:expr) => {
        $crate::Root {
            name: $name,
            validate: |input| $schema.validate(input),
            unported_hooks: || $schema.unported_hooks(),
            roundtrip: |value| crate::wire::roundtrip(&$schema, value),
        }
    };
}

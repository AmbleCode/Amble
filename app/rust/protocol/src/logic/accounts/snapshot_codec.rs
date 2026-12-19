//! `provider-snapshot-codec.ts`: repeated thinking option lists are sent once. Entries are
//! the wire objects.

use std::collections::HashMap;

use serde_json::{json, Map, Value};

/// `{ entries, thinkingSets }`.
pub fn compact_provider_snapshot(entries: &[Value]) -> Value {
    let mut sets = Vec::new();
    let mut indexes: HashMap<String, usize> = HashMap::new();
    let entries: Vec<Value> = entries
        .iter()
        .map(|entry| {
            let mut entry = entry.clone();
            if let Some(Value::Array(models)) = entry.get_mut("models") {
                for model in models.iter_mut().filter_map(Value::as_object_mut) {
                    compact_model(model, &mut sets, &mut indexes);
                }
            }
            entry
        })
        .collect();
    json!({ "entries": entries, "thinkingSets": sets })
}

fn compact_model(
    model: &mut Map<String, Value>,
    sets: &mut Vec<Value>,
    indexes: &mut HashMap<String, usize>,
) {
    model.shift_remove("provider");
    let Some(options) = model.shift_remove("thinkingOptions") else {
        return;
    };
    let mut set = Map::from_iter([("options".to_owned(), options)]);
    if let Some(default) = model.shift_remove("defaultThinkingOptionId") {
        set.insert("defaultOptionId".into(), default);
    }
    let set = Value::Object(set);
    let index = *indexes.entry(set.to_string()).or_insert_with(|| {
        sets.push(set);
        sets.len() - 1
    });
    model.insert("thinkingSet".into(), index.into());
}

/// The entries a compact snapshot stands for.
pub fn expand_provider_snapshot(snapshot: &Value) -> Result<Vec<Value>, String> {
    let sets = snapshot["thinkingSets"].as_array();
    let entries = snapshot["entries"].as_array().into_iter().flatten();
    entries
        .map(|entry| {
            let mut entry = entry.clone();
            let provider = entry["provider"].clone();
            if let Some(Value::Array(models)) = entry.get_mut("models") {
                for model in models.iter_mut().filter_map(Value::as_object_mut) {
                    let index = model.shift_remove("thinkingSet");
                    let mut expanded = Map::from_iter([("provider".to_owned(), provider.clone())]);
                    expanded.append(model);
                    if let Some(index) = index {
                        let set = index
                            .as_u64()
                            .and_then(|i| sets?.get(usize::try_from(i).ok()?))
                            .ok_or_else(|| {
                                format!("Provider snapshot references missing thinking set {index}")
                            })?;
                        expanded.insert("thinkingOptions".into(), set["options"].clone());
                        if let Some(default) = set.get("defaultOptionId") {
                            expanded.insert("defaultThinkingOptionId".into(), default.clone());
                        }
                    }
                    *model = expanded;
                }
            }
            Ok(entry)
        })
        .collect()
}

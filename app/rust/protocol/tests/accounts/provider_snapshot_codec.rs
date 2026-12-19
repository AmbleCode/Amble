use amble_protocol::generated::messages::COMPACT_PROVIDER_SNAPSHOT_SCHEMA;
use amble_protocol::logic::accounts::{compact_provider_snapshot, expand_provider_snapshot};
use serde_json::{json, Value};

use crate::{accepts, with};

fn provider_entry() -> Value {
    let shared = json!([
        { "id": "off", "label": "Off", "description": "No extra reasoning" },
        { "id": "minimal", "label": "Minimal", "description": "Light reasoning" },
        { "id": "low", "label": "Low" },
        { "id": "medium", "label": "Medium", "description": "Balanced reasoning" },
        { "id": "high", "label": "High", "isDefault": true },
        { "id": "xhigh", "label": "XHigh", "description": "Very deep reasoning" },
        { "id": "max", "label": "Max", "description": "Extreme reasoning" },
    ]);
    json!({
        "provider": "pi",
        "status": "ready",
        "enabled": true,
        "iconSvg": "<svg viewBox=\"0 0 24 24\"><path d=\"M4 4h16v16H4z\" /></svg>",
        "models": [
            {
                "provider": "pi",
                "id": "openai/gpt-a",
                "aliases": ["openai/gpt-a-legacy"],
                "isSelectable": false,
                "label": "GPT A",
                "description": "openai/gpt-a",
                "metadata": { "provider": "openai", "modelId": "gpt-a" },
                "thinkingOptions": shared,
                "defaultThinkingOptionId": "high",
            },
            {
                "provider": "pi",
                "id": "openai/gpt-b",
                "label": "GPT B",
                "metadata": { "provider": "openai", "modelId": "gpt-b" },
                "thinkingOptions": shared,
                "defaultThinkingOptionId": "high",
            },
        ],
        "modes": [{ "id": "build", "label": "Build" }],
    })
}

#[test]
fn shares_repeated_thinking_options_while_preserving_the_public_snapshot_shape() {
    let original = vec![provider_entry()];
    let compact = compact_provider_snapshot(&original);
    let expanded = expand_provider_snapshot(&compact).expect("expands");
    assert_eq!(compact["thinkingSets"].as_array().map(Vec::len), Some(1));
    let models = &compact["entries"][0]["models"];
    assert_eq!(models[0]["thinkingSet"], 0);
    assert_eq!(models[1]["thinkingSet"], 0);
    assert_eq!(
        accepts(&COMPACT_PROVIDER_SNAPSHOT_SCHEMA, compact.clone()),
        compact
    );
    assert_eq!(models[0]["aliases"], json!(["openai/gpt-a-legacy"]));
    assert_eq!(models[0]["isSelectable"], false);
    assert_eq!(expanded, original);
    // TypeScript also checks the two expanded models share one array object. Wire values own
    // their data, so equality is what there is to check.
    assert_eq!(
        expanded[0]["models"][0]["thinkingOptions"],
        expanded[0]["models"][1]["thinkingOptions"]
    );
}

#[test]
fn shrinks_catalogs_dominated_by_one_repeated_thinking_set() {
    let model = provider_entry()["models"][0].clone();
    let models: Vec<Value> = (0..200)
        .map(|index| {
            with(
                &model,
                json!({
                    "id": format!("openai/model-{index}"),
                    "label": format!("Model {index}"),
                    "metadata": { "provider": "openai", "modelId": format!("model-{index}") },
                }),
            )
        })
        .collect();
    let entries =
        vec![json!({ "provider": "pi", "status": "ready", "enabled": true, "models": models })];
    let legacy = serde_json::to_string(&entries).expect("JSON").len();
    let compact = compact_provider_snapshot(&entries).to_string().len();
    assert!(compact * 2 < legacy);
}

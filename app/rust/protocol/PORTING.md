# Porting the Amble protocol to Rust

TypeScript in `app/packages/protocol` is the source of truth. Schemas are generated; only
functions are ported by hand.

## Commands

From `app/`, with `@getpaseo/protocol` built (`npm run build --workspace=@getpaseo/protocol`):

```
node rust/protocol/generate.mjs          # after any TypeScript change
node rust/protocol/generate.mjs --check  # what CI runs
cd rust && cargo test -p amble-protocol -- --nocapture
PROTOCOL_DIFF=bot_ cargo test -p amble-protocol --test differential -- --nocapture
```

`PROTOCOL_DIFF` limits the comparison to schema names containing the text.

## How it fits together

- `generate.mjs` walks the live zod objects in `dist/` and writes `src/generated/`,
  `hooks-manifest.json` and `src/hooks/mod.rs`. Never edit or hand-merge those; regenerate.
- `src/engine.rs` applies zod's parsing rules to the node table. `src/wire.rs` turns the
  normalised value into the generated types.
- A function in a schema is a hook, with id `<module>.<kind>.<hash of its JavaScript>`.
  Without a port, inputs that reach it fail with `Failure::Unported`. A changed function gets
  a new id and `generate.mjs` fails on the old port.

## Porting a hook

1. Find it in `hooks-manifest.json` under its TypeScript file.
2. Add it to `src/hooks/<module>.rs` with `Hook::refine`, `Hook::check` (`superRefine`) or
   `Hook::transform` (`transform`, `preprocess`, coercion).
3. Add inputs that trip every branch of the rule, both ways, to `samples/<domain>.json`.
   Generated samples rarely reach a specific branch, so a green run alone proves little.
4. Run the differential test.

Traps:

- The hash covers only the function. A change in a helper or constant it uses keeps the id, so
  read those helpers and cover them with samples.
- JavaScript `.length`, `slice` and `charCodeAt` count UTF-16 units (`encode_utf16`), while
  zod's own `min`/`max` count code points (already handled).
- `trim`, `\s`, `toLowerCase`, `new URL`, `Date.parse` and `String(number)` all differ from
  their nearest Rust equivalents at the edges. `src/hooks_util.rs` holds shared ones.
- A rule that calls another schema's `safeParse` should call that generated schema's `validate`.
- Object keys keep schema order, not input order. A rule that depends on `JSON.stringify`
  order needs care.

## Split

One agent per row. Each owns its hook modules, `src/logic/<domain>.rs` (turn it into a
directory if it grows), `samples/<domain>.json` and `tests/<domain>/` (`main.rs` plus one
module per TypeScript test file; one binary per domain keeps linking affordable).

Counts are from the day the crate was generated. Three hooks are already ported as examples (`local-publish` and
`app-build` in `code`, `connection-offer` in `devices`). "Logic" test files mention no schema, so
their subject functions must be ported into `src/logic` first.

| Domain   | TypeScript files (by name)                                                                                                                                                                                                      | Hooks (files) | Test files (logic) | Test cases |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------ | ---------- |
| bots     | `bot*`, `channel-agent`, `slack*`, `skill*`, `mcp*`, `connectors`, `service-connections`, `integration*`, `event-*`, `harness*`                                                                                                 | 43 (18)       | 24 (1)             | 133        |
| agents   | `agent*`, `a2a*`, `ag-ui*`, `manager*`, `multitask*`, `orchestration*`, `task-*`, `peer-*`, `cross-host*`, `schedule/`, `loop/`, `chat*`, `tool-*`, `paseo-tool*`, `search/`, `semantic*`, `prompt*`, `dangerous*` and the like | 36 (14)       | 41 (15)            | 295        |
| code     | `git*`, `workspace*`, `project*`, `file*`, `checkout*`, `cloud*`, `diff*`, `review*`, `local-*`, `store-*`, `*build*`, `deployment*`, `team*`, `setup-import`, `plugin*`, `configuration*`, `temporary*`                        | 89 (22)       | 52 (11)            | 317        |
| devices  | `preview*`, `remote*`, `terminal*`, `stream*`, `native*`, `desktop*`, `owner*`, `browser*`, `binary-frames/`, `network-tunnel/`, `connection*`, `watch*`, `live-*`, `media*`, `sidebar*`, `notification*` and the like          | 49 (26)       | 71 (21)            | 400        |
| accounts | everything else: `account*`, `host*`, `provider*`, `model*`, `credential*`, `api-keys`, `safety*`, `paseo-config*`                                                                                                              | 36 (14)       | 34 (9)             | 171        |
| messages | `messages*`, `validation/`, `sync/`, `compat/`                                                                                                                                                                                  | 14 (1)        | 65 (2)             | 515        |

Order: the first five can run together. `messages` embeds schemas from all of them, so port
its 14 hooks alongside but its tests last; two agents can share those tests by alphabet
(`tests/messages/` and `tests/messages_b/`).

## Known gaps

- Schema factories (listed in `hooks-manifest.json`) and schemas that no module exports,
  directly or in a plain object, are not generated. Port them with the code that uses them.
- Lone UTF-16 surrogates (`"\ud800"`) are valid to JavaScript and rejected by `serde_json`.
- Integers beyond 2^53 in untyped fields are kept exactly; JavaScript rounds them.
- `\p{L}` and URL parsing come from the Rust crates' Unicode and WHATWG versions.
- Intersections with strict objects, exclusive unions and unknown zod types become hooks.
- Transformed, custom and intersection results are typed as `serde_json::Value`.
- The differential samples probe size limits only in the top three levels of a value.

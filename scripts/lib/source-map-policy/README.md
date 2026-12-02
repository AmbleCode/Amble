# Build-only source-map policy

`index.cjs` is the public CommonJS entry for release scanners and copy cleanup.
Its policy backend selects exactly one strict parser from a bounded leading header.
An exact supported @flow directive in terminated leading block or line comments selects
Hermes0.29.1+estree0.29.1 (babel:false); other inputs use exact @babel/parser7.29.8
with explicit module mode, legacy Flow and JSX, no recovery or module/script retry.
Acorn8.16 validates only the bounded header/first token. Full-parser comment ranges
and values must agree with the selected header comment. An exact leading @noflow
selects ordinary fixed Babel. Duplicate/conflicting, unsupported/malformed and
over64KiB headers deny. Later strings/comments never route.
Both strict parsers consume the whole original source with tokens:false and validate
complete ranged comment/literal/template/JSX roles. AST traversal is bounded by
min(16,777,216,8*UTF16length+4096) visited objects and64MiB input.

Physical Babel reuse: node scripts/lib/source-map-policy/prepare-babel.mjs --reuse
<qualified-node-modules-directory> <fresh-receipt.json>. It copies only four exact
locked Babel packages and verifies first natural provider identity; no Babel core or
syntax-Hermes plugin is used.
Acorn 8.16.0 and acorn-jsx 5.3.2 remain diagnostic/test oracles, never fallback
policy acceptance. All are build-only dependencies under `tooling`.
It is not an application runtime dependency and is never a payload mapping.

On a new host, prepare the ordinary isolated dependency with:

```text
npm ci --prefix scripts/lib/source-map-policy/tooling --ignore-scripts --no-audit --no-fund --workspaces=false
```

The setup uses only this directory's manifest and lock. Missing or wrong parser
versions or changed runtime assets produce a denied/unverifiable policy result. Do not use `NODE_PATH`.
An already verified exact installed provider can be reused without installation:

```text
node scripts/lib/source-map-policy/prepare-hermes.mjs --reuse <physical-hermes-parser-directory> <physical-hermes-estree-directory> <new-receipt.json>
```

Reuse physically copies the exact 100 pinned package files (including licenses and
the embedded WASM runtime), verifies all hashes and ordinary canonical identities,
refuses existing targets and proves natural provider/dependency lookup. Normal
policy loading repeats exact runtime-file/version/first-source checks before import.

Optional diagnostic/test oracle reuse retains its original isolated contract:

```text
node scripts/lib/source-map-policy/prepare-parser.mjs --reuse <physical-acorn-directory> <new-receipt.json>
node scripts/lib/source-map-policy/prepare-parser.mjs --reuse-jsx <physical-acorn-jsx-directory> <new-jsx-receipt.json>
```

Acorn reuse creates one fresh natural local lookup link; JSX reuse physically copies
only the six pinned package files, including its license, into a fresh local package.
Both verify exact versions and the isolated lock, retain source hashes/identities,
refuse existing targets and never change donors. JSX must resolve the same selected
Acorn module and Parser objects. A missing/wrong plugin or peer fails closed.

Scanners deny genuine annotations, embedded maps and uncertain inputs. Cleanup
accepts only structurally qualified annotation comments; it replaces their bytes
with whitespace while retaining line terminators. Executable literals, legal
comments, donor files and all bytes outside those comments remain unchanged.

JavaScript policy inspection uses one strict Hermes parse with Flow and JSX,
`babel:false`, all tokens/comments and source ranges. It invokes no lowering or
Flow-stripping transformations. Every original-source span must be accounted for by
parser tokens/comments or whitespace through EOF. Literal/template/JSX attribute
and text values come from the parsed AST, including decoded escapes/entities.
Malformed source, missing ranges/coverage and uncertain map payloads fail closed.
JSX text/attributes and Flow literal types do not inherit the executable-generator
header exemption. No alternate parser acceptance, loose/error recovery or package
exception is used. Copy cleanup changes only verified annotation metadata spans.

Header successor: a validated leading block or line @flow (strict, strict-local,
weak supported) selects Hermes; a validated exact @noflow selects fixed Babel.
Both are independently range/value/type matched to actual full-parser comments.
Duplicates/conflicts/unsupported modifiers/malformed or over-bound headers deny;
nonleading/string/regex/tag mentions never select a language. This supersedes
prior rejected-header observations without relabeling those attempts.
Babel directive-only programs validate Directive and DirectiveLiteral source spans,
including decoded extra.expressionValue, before complete coverage and embedded-map
checks. No empty-body clean exemption is used. Safe parser failure metadata is
persisted by inspect; error source snippets are never exported.


## Bounded JSON/JSONC data (SOURCE496)

Currently admitted `.json` inputs use the local data-only parser: strict JSON values/strings/numbers, optional initial BOM, terminated line/block comments and container trailing commas, with complete EOF. No JavaScript expressions, identifiers, functions, recovery or executable evaluation. Decoded duplicate keys deny rather than hide earlier values. Bounds remain32MiB input,64 levels and100000 values/comments. Original bytes stay unchanged. Every decoded value is inspected for ordinary/indexed/escaped/embedded maps and uncertain JSON data URIs. Comment URIs and standalone data-shaped comments are also inspected; malformed data-shaped comments fail closed. No selector expansion or package/filename exception. Real19 archived495 compiler configs are hash-bound controls, not an allowlist. JS parser/router/AST/copy behavior and external dependency contracts remain unchanged.

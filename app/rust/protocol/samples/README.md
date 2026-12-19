# Extra differential samples

One `<domain>.json` file per porting domain, each `{ "<module>::<Export>": [input, ...] }`.
`cargo test` runs every input through TypeScript and Rust and compares them.

# Language services

Completion, hover, go to definition, references and diagnostics in the file editor, from a language
server installed on the host's computer. The editor half is `app/src/file-panels/source/language/`.
The wire contract is `protocol/src/language-services.ts`, gated by
`server_info.features.languageServices`.

## How a server is found

For the file's language (`catalog.ts`), the host's `PATH` is searched first, then the project's own
`node_modules/.bin` (and `.venv` for Python). Looking never runs a program. Amble ships no language
server and downloads none; the offline variables in `catalog.ts` also stop Go and Rust toolchains
from fetching on a server's behalf, and TypeScript's automatic type download is turned off.

## When one runs

Only after someone allows that program for that folder in the editor. The choice is kept in
`language-services.json` in the host's data folder. A language server can run code from the project
(plugins, build scripts, macros), which the question says. A folder from an untrusted source never
starts one. Without a server, TypeScript and JavaScript get syntax diagnostics and same-file
definitions from the `code_intelligence` compiler worker.

The request needs `workspace.write`, like running a workspace script. Limited devices cannot send it.
Results that point outside the folder are counted, not returned.

Limits: 512 KiB per file, four servers per host, idle servers stop after five minutes.

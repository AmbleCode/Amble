<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Generated protocol validators

`ws-outbound.aot.ts` is the sole generated runtime TypeScript source. The generator inlines the required schema-descriptor bindings using the existing envelope schema and session-option objects; no generated metadata sibling is required. Discovery uses a unique owned scratch directory under the protocol package's `node_modules`.

Build the compiled protocol and validator together:

```bash
npm run build --workspace=@getpaseo/protocol
```

The generated TypeScript is intentionally gitignored. Successful generation atomically promotes the AOT and cleans only owned scratch. Failed generation or promotion preserves diagnostic inputs. Cleanup failure after promotion stops the build and reports the committed-output state. Source validation, tests and typechecking retain their imports after successful cleanup.

A build compiles and checks a staged `dist` before publishing it. On Windows, an open module may prevent renaming the live directory; the build then promotes checked files individually, with the validator before `messages.js`. A transient mismatch validates through the current source Zod schema so unrelated CLI commands remain usable; package checks reject that fallback.

`generate:validators` alone is for the watch process and does not publish a coherent `dist`. zod-aot is exact-pinned; retain the protocol validation and fallback checks when upgrading it. See ADR-0082 and `../../../codegen/README.md` for the lifecycle decision and ownership rules.


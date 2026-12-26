import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import ts from "typescript";
import {
  AotGenerationError,
  generateAotAtomically,
  inlineSchemaBindings,
} from "../scripts/aot-generation.mjs";

const exec = promisify(execFile);
const compiled = ["WSOutboundEnvelope", "SessionOutboundMessage0", "SessionOutboundMessage1"].map(
  (exportName) => ({ exportName, refEntries: ["reference"] }),
);
const runtimePath = "./envelope.js";
const emitted = () =>
  [
    `import { ${compiled.map(({ exportName }) => `${exportName} as __src_${exportName}`).join(", ")} } from "${runtimePath}";`,
    ...compiled.map(
      ({ exportName }) => `export const ${exportName} = (() => {
    try {
      const definition = (__src_${exportName} as any).schema._zod.def;
      return { schema: __src_${exportName}.schema, definition, safeParse: (input) => __src_${exportName}.schema.safeParse(input) };
    } catch {
      return { __aotFallback: true, safeParse: (input) => __src_${exportName}.schema.safeParse(input) };
    }
  })();`,
    ),
  ].join("\n");
// The envelope plus one validator per session message.
const sessionCount = compiled.length - 1;
const inline = (text = emitted(), count = sessionCount) =>
  inlineSchemaBindings(ts, text, runtimePath, count);
const javascript = (text) =>
  ts.transpileModule(text, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
  }).outputText;

async function put(file, content) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}
async function fixture(run) {
  const base = await mkdtemp(join(tmpdir(), "amble-protocol-aot-"));
  const root = join(base, "protocol"),
    output = join(root, "src/generated/validation/ws-outbound.aot.ts");
  await put(output, "previous AOT");
  try {
    return await run({ base, root, output });
  } finally {
    assert.ok(
      resolve(base).startsWith(resolve(tmpdir()) + "/amble-protocol-aot-") ||
        resolve(base).startsWith(resolve(tmpdir()) + "\\amble-protocol-aot-"),
    );
    await rm(base, { recursive: true, force: true });
  }
}

test("successful generation owns discovery scratch, removes it and atomically publishes only the AOT file", async () =>
  fixture(async ({ root, output }) => {
    const third = join(root, "codegen/generated/keep.ts"),
      retiredDiscovery = join(root, "codegen/generated/ws-outbound.compile.ts"),
      retiredMetadata = join(root, "src/generated/validation/ws-outbound-schema-metadata.ts");
    for (const path of [third, retiredDiscovery, retiredMetadata])
      await put(path, "unrelated bytes");
    const result = await generateAotAtomically(root, async ({ source, writeSource }) => {
      assert.equal(dirname(dirname(source)), join(root, "node_modules"));
      assert.match(dirname(source), /\.protocol-aot-[^/\\]+$/);
      await writeSource("discovery source");
      assert.equal(await readFile(source, "utf8"), "discovery source");
      return "new AOT";
    });
    assert.equal(result, output);
    assert.equal(await readFile(output, "utf8"), "new AOT");
    assert.deepEqual(await readdir(join(root, "node_modules")), []);
    assert.deepEqual((await readdir(dirname(output))).sort(), [
      "ws-outbound-schema-metadata.ts",
      "ws-outbound.aot.ts",
    ]);
    for (const path of [third, retiredDiscovery, retiredMetadata])
      assert.equal(await readFile(path, "utf8"), "unrelated bytes");
  }));

test("discovery or emitter failure preserves both the old AOT and original discovery evidence", async () =>
  fixture(async ({ root, output }) => {
    let discovery;
    await assert.rejects(
      generateAotAtomically(root, async ({ source, writeSource }) => {
        discovery = source;
        await writeSource("source");
        throw new Error("emitter failed");
      }),
      /emitter failed.*retained scratch/,
    );
    assert.equal(await readFile(output, "utf8"), "previous AOT");
    assert.equal(await readFile(discovery, "utf8"), "source");
    assert.deepEqual(await readdir(dirname(discovery)), ["ws-outbound.compile.ts"]);
    assert.deepEqual(await readdir(dirname(output)), ["ws-outbound.aot.ts"]);
  }));

test("promotion failure retains original discovery and staged AOT while old AOT stays live", async () =>
  fixture(async ({ root, output }) => {
    let discovery, staged;
    await assert.rejects(
      generateAotAtomically(
        root,
        async ({ source, writeSource }) => {
          discovery = source;
          await writeSource("original discovery");
          return "staged AOT";
        },
        {
          renameOutput: async (from, to) => {
            staged = from;
            assert.equal(to, output);
            assert.equal(dirname(from), dirname(output));
            assert.equal(await readFile(discovery, "utf8"), "original discovery");
            throw Object.assign(new Error("held output"), { code: "EPERM" });
          },
        },
      ),
      (error) => {
        assert.ok(error instanceof AotGenerationError);
        assert.equal(error.outputCommitted, false);
        assert.equal(error.code, "PROTOCOL_AOT_GENERATION_FAILED");
        assert.equal(error.stagedOutputPath, staged);
        assert.match(error.message, /held output.*retained scratch/);
        return true;
      },
    );
    assert.equal(await readFile(output, "utf8"), "previous AOT");
    assert.equal(await readFile(discovery, "utf8"), "original discovery");
    assert.equal(await readFile(staged, "utf8"), "staged AOT");
    assert.match(staged, /\.ws-outbound\.aot-[^/\\]+\.tmp$/);
  }));

test("post-promotion cleanup denial reports that AOT committed and preserves remaining evidence", async () =>
  fixture(async ({ root, output }) => {
    let discovery;
    await assert.rejects(
      generateAotAtomically(
        root,
        async ({ source, writeSource }) => {
          discovery = source;
          await writeSource("discovery");
          return "committed AOT";
        },
        {
          renameOutput: async (from, to) => {
            await rename(from, to);
            await put(join(dirname(discovery), "foreign.ts"), "foreign");
          },
        },
      ),
      (error) => {
        assert.ok(error instanceof AotGenerationError);
        assert.equal(error.outputCommitted, true);
        assert.equal(error.code, "PROTOCOL_AOT_CLEANUP_FAILED_AFTER_PROMOTION");
        assert.equal(error.outputPath, output);
        assert.match(error.message, /AOT output promoted but owned cleanup failed/);
        return true;
      },
    );
    assert.equal(await readFile(output, "utf8"), "committed AOT");
    assert.equal(await readFile(discovery, "utf8"), "discovery");
    assert.equal(await readFile(join(dirname(discovery), "foreign.ts"), "utf8"), "foreign");
  }));

test("an unexpected scratch file is preserved and denies promotion without removing siblings", async () =>
  fixture(async ({ root, output }) => {
    let scratch;
    await assert.rejects(
      generateAotAtomically(root, async ({ source, writeSource }) => {
        scratch = dirname(source);
        await writeSource("source");
        await put(join(scratch, "third.ts"), "foreign");
        return "must not publish";
      }),
      /Unexpected AOT scratch entry/,
    );
    assert.equal(await readFile(output, "utf8"), "previous AOT");
    assert.deepEqual((await readdir(scratch)).sort(), ["third.ts", "ws-outbound.compile.ts"]);
    assert.equal(await readFile(join(scratch, "ws-outbound.compile.ts"), "utf8"), "source");
    assert.equal(await readFile(join(scratch, "third.ts"), "utf8"), "foreign");
  }));

test("concurrent generations use distinct scratch and never remove another generation's source", async () =>
  fixture(async ({ root, output }) => {
    let firstSource, releaseFirst, readyFirst;
    const ready = new Promise((resolveReady) => {
      readyFirst = resolveReady;
    });
    const gate = new Promise((resolveGate) => {
      releaseFirst = resolveGate;
    });
    const first = generateAotAtomically(root, async ({ source, writeSource }) => {
      firstSource = source;
      await writeSource("first source");
      readyFirst();
      await gate;
      return "first AOT";
    });
    await ready;
    await generateAotAtomically(root, async ({ source, writeSource }) => {
      assert.notEqual(dirname(source), dirname(firstSource));
      await writeSource("second source");
      assert.equal(await readFile(firstSource, "utf8"), "first source");
      return "second AOT";
    });
    assert.equal(await readFile(output, "utf8"), "second AOT");
    assert.equal(await readFile(firstSource, "utf8"), "first source");
    releaseFirst();
    await first;
    assert.equal(await readFile(output, "utf8"), "first AOT");
    assert.deepEqual(await readdir(join(root, "node_modules")), []);
  }));

test("Git-indexed AOT output is refused before discovery or mutation", async () =>
  fixture(async ({ root, output }) => {
    await exec("git", ["init", root], { windowsHide: true });
    await exec("git", ["-C", root, "add", "src/generated/validation/ws-outbound.aot.ts"], {
      windowsHide: true,
    });
    let called = false;
    await assert.rejects(
      generateAotAtomically(root, async () => {
        called = true;
        return "new";
      }),
      /tracked output/,
    );
    assert.equal(called, false);
    assert.equal(await readFile(output, "utf8"), "previous AOT");
    const retained = await readdir(join(root, "node_modules"));
    assert.equal(retained.length, 1);
    assert.match(retained[0], /^\.protocol-aot-/);
    assert.deepEqual(await readdir(join(root, "node_modules", retained[0])), []);
  }));

test("output hardlinks are refused and both names retain old bytes", async () =>
  fixture(async ({ root, output, base }) => {
    const alias = join(base, "output-alias");
    await link(output, alias);
    await assert.rejects(
      generateAotAtomically(root, async () => "new"),
      /singly linked/,
    );
    assert.equal(await readFile(output, "utf8"), "previous AOT");
    assert.equal(await readFile(alias, "utf8"), "previous AOT");
  }));

test("output symlink is refused without modifying its target", async () =>
  fixture(async ({ root, output, base }) => {
    const outside = join(base, "outside.ts");
    await put(outside, "outside");
    await rm(output);
    await symlink(outside, output, "file");
    await assert.rejects(
      generateAotAtomically(root, async () => "new"),
      /singly linked/,
    );
    assert.equal(await readFile(outside, "utf8"), "outside");
    assert.equal((await lstat(output)).isSymbolicLink(), true);
  }));

test("node_modules junction or symlink ancestor is refused", async () =>
  fixture(async ({ root, base, output }) => {
    const elsewhere = join(base, "elsewhere");
    await mkdir(elsewhere);
    await symlink(
      elsewhere,
      join(root, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await assert.rejects(
      generateAotAtomically(root, async () => "new"),
      /ordinary directory/,
    );
    assert.deepEqual(await readdir(elsewhere), []);
    assert.equal(await readFile(output, "utf8"), "previous AOT");
  }));

test("a scratch hardlink is not unlinked as though it were still solely owned", async () =>
  fixture(async ({ root, base, output }) => {
    let sourcePath;
    const alias = join(base, "source-alias");
    await assert.rejects(
      generateAotAtomically(root, async ({ source, writeSource }) => {
        sourcePath = source;
        await writeSource("source");
        await link(source, alias);
        return "new";
      }),
    );
    assert.equal(await readFile(sourcePath, "utf8"), "source");
    assert.equal(await readFile(alias, "utf8"), "source");
    assert.equal(await readFile(output, "utf8"), "previous AOT");
  }));

test("a substituted scratch symlink is preserved and never followed during cleanup", async () =>
  fixture(async ({ root, base, output }) => {
    const outside = join(base, "outside.ts");
    await put(outside, "outside");
    let sourcePath;
    await assert.rejects(
      generateAotAtomically(root, async ({ source, writeSource }) => {
        sourcePath = source;
        await writeSource("source");
        await rm(source);
        await symlink(outside, source, "file");
        return "new";
      }),
    );
    assert.equal((await lstat(sourcePath)).isSymbolicLink(), true);
    assert.equal(await readFile(outside, "utf8"), "outside");
    assert.equal(await readFile(output, "utf8"), "previous AOT");
  }));

test("AST binding conversion preserves exact source schema identities and initializes before validators", async () =>
  fixture(async ({ base }) => {
    const schema =
      "(id) => ({ id, _zod: { def: { id } }, safeParse: (input) => input?.valid ? { success: true, data: input } : { success: false } })";
    await put(join(base, "package.json"), '{"type":"module"}');
    await put(
      join(base, "envelope.js"),
      `const schema = ${schema}; export const WSOutboundEnvelopeSchema = schema("envelope"); export const sessionOutboundMessageOptions = [schema("zero"), schema("one")];`,
    );
    const result = inline();
    await put(join(base, "validators.js"), javascript(result));
    const source = await import(pathToFileURL(join(base, "envelope.js")).href);
    const validators = await import(
      pathToFileURL(join(base, "validators.js")).href + "?" + randomUUID()
    );
    assert.equal(validators.WSOutboundEnvelope.schema, source.WSOutboundEnvelopeSchema);
    assert.equal(
      validators.SessionOutboundMessage0.schema,
      source.sessionOutboundMessageOptions[0],
    );
    assert.equal(
      validators.SessionOutboundMessage1.schema,
      source.sessionOutboundMessageOptions[1],
    );
    const input = { valid: true };
    assert.equal(validators.SessionOutboundMessage0.safeParse(input).data, input);
    assert.equal(validators.SessionOutboundMessage1.safeParse({ valid: false }).success, false);
    assert.ok(!result.includes("ws-outbound-schema-metadata"));
  }));

test("inlined bindings preserve per-validator fallback through the current source schema", async () =>
  fixture(async ({ base }) => {
    await put(join(base, "package.json"), '{"type":"module"}');
    await put(
      join(base, "envelope.js"),
      'const schema = { get _zod() { throw new Error("schema update"); }, safeParse: (input) => input?.valid ? { success: true, data: input } : { success: false } }; export const WSOutboundEnvelopeSchema = schema; export const sessionOutboundMessageOptions = [schema, schema];',
    );
    await put(join(base, "validators.js"), javascript(inline()));
    const validators = await import(
      pathToFileURL(join(base, "validators.js")).href + "?" + randomUUID()
    );
    for (const { exportName } of compiled) {
      const validator = validators[exportName],
        probe = { valid: true };
      assert.equal(validator.__aotFallback, true);
      assert.equal(validator.safeParse(probe).data, probe);
      assert.equal(validator.safeParse({ valid: false }).success, false);
    }
  }));

test("the installed emitter's real import and reference-table AST is admitted and runs with identical schemas", async () =>
  fixture(async ({ base }) => {
    const require = createRequire(import.meta.url);
    const emitter = resolve(dirname(require.resolve("zod-aot")), "cli/emitter.js");
    const { generateCompiledFileContent } = await import(pathToFileURL(emitter).href);
    const smallSchemas = compiled.map((schema) => ({
      ...schema,
      refEntries: [{ accessPath: "" }],
      codegenResult: {
        code: "",
        functionDef: `function safeParse_${schema.exportName}(input){return __rf[0].safeParse(input);}`,
      },
    }));
    const emitterOutput = generateCompiledFileContent(smallSchemas, runtimePath, {
      zodCompat: false,
      lazy: true,
    });
    // compile-validation-aot.mjs swaps this import for a local type before the bindings are inlined.
    const typeImport = 'import type { CompiledSchema as __CompiledSchema } from "zod-aot";';
    assert.ok(emitterOutput.includes(typeImport));
    const content = inline(
      emitterOutput.replace(typeImport, "type __CompiledSchema<T> = unknown;"),
    );
    await put(join(base, "package.json"), '{"type":"module"}');
    await put(
      join(base, "envelope.js"),
      "const schema = { safeParse: (input) => input?.valid ? { success: true, data: input } : { success: false } }; export const WSOutboundEnvelopeSchema = schema; export const sessionOutboundMessageOptions = [schema, schema];",
    );
    await put(
      join(base, "validators.js"),
      javascript(
        content.replace('from "zod"', `from ${JSON.stringify(import.meta.resolve("zod"))}`),
      ),
    );
    const validators = await import(
      pathToFileURL(join(base, "validators.js")).href + "?" + randomUUID()
    );
    for (const { exportName } of compiled) {
      const probe = { valid: true };
      assert.equal(validators[exportName].safeParse(probe).data, probe);
      assert.equal(validators[exportName].safeParse({ valid: false }).success, false);
    }
  }));

for (const [label, transform] of [
  ["wrong source path", (text) => text.replace(runtimePath, "./foreign.js")],
  ["default import", (text) => text.replace("import {", "import unexpected, {")],
  ["wrong alias", (text) => text.replace("as __src_SessionOutboundMessage0", "as wrongAlias")],
  [
    "duplicate binding",
    (text) =>
      text.replace(
        "WSOutboundEnvelope as __src_WSOutboundEnvelope,",
        "WSOutboundEnvelope as __src_WSOutboundEnvelope, WSOutboundEnvelope as __src_WSOutboundEnvelope,",
      ),
  ],
  [
    "out of bounds index",
    (text) => text.replaceAll("SessionOutboundMessage1", "SessionOutboundMessage2"),
  ],
  [
    "noncanonical index",
    (text) => text.replaceAll("SessionOutboundMessage1", "SessionOutboundMessage01"),
  ],
  ["unknown alias reference", (text) => text + "\n__src_Unknown.schema;"],
  ["unexpected extra import", (text) => text + '\nimport "./foreign.js";'],
  ["unexpected Zod import shape", (text) => text + '\nimport malicious from "zod";'],
  [
    "duplicate runtime import",
    (text) =>
      text +
      '\nimport { SessionOutboundMessage0 as __src_SessionOutboundMessage0 } from "./envelope.js";',
  ],
  ["malformed syntax", (text) => text + "\nconst broken = {"],
])
  test("AST conversion refuses " + label, () => assert.throws(() => inline(transform(emitted()))));

test("AST conversion admits the type-only imports the emitter writes for unread schemas", () => {
  const result = inline(emitted().replace("import {", "import type {"));
  assert.ok(!result.includes(`as __src_`));
  for (const { exportName } of compiled)
    assert.match(result, new RegExp(`const __src_${exportName} = \\{ schema: `));
});

test("AST conversion refuses a schema import set that does not match the session count", () => {
  assert.throws(() => inline(emitted(), sessionCount + 1), /Incomplete/);
  assert.throws(() => inline(emitted(), sessionCount - 1), /out-of-bounds/);
});

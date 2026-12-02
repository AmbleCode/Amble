import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  realpath,
  rename,
  rmdir,
  unlink,
} from "node:fs/promises";
import { dirname, join, parse, relative, resolve } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const identity = (stat) => [stat.dev, stat.ino, stat.mode].map(String).join(":");
const fileIdentity = (stat) =>
  [identity(stat), stat.size, stat.mtimeNs, stat.ctimeNs, stat.nlink].map(String).join(":");
const samePath = (left, right) =>
  process.platform === "win32"
    ? resolve(left).toLowerCase() === resolve(right).toLowerCase()
    : resolve(left) === resolve(right);

export class AotGenerationError extends Error {
  constructor(message, { cause, outputCommitted, output, scratch, stagedOutput }) {
    super(message, { cause });
    this.name = "AotGenerationError";
    this.code = outputCommitted
      ? "PROTOCOL_AOT_CLEANUP_FAILED_AFTER_PROMOTION"
      : "PROTOCOL_AOT_GENERATION_FAILED";
    this.outputCommitted = outputCommitted;
    this.outputPath = output;
    this.scratchPath = scratch;
    this.stagedOutputPath = stagedOutput;
  }
}

async function maybeStat(file) {
  try {
    return await lstat(file, { bigint: true });
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

// Resolve every ancestor before writing. In particular, an ignored node_modules
// directory is not permission to follow a junction out of this package.
async function directories(directory, create = false) {
  const absolute = resolve(directory),
    root = parse(absolute).root;
  let current = root;
  for (const part of ["", ...relative(root, absolute).split(/[\\/]/).filter(Boolean)]) {
    if (part) current = join(current, part);
    let stat = await maybeStat(current);
    if (!stat && create) {
      try {
        await mkdir(current);
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
      stat = await lstat(current, { bigint: true });
    }
    assert.ok(
      stat?.isDirectory() && !stat.isSymbolicLink(),
      "AOT ancestor must be an ordinary directory",
    );
    assert.ok(stat.dev !== 0n && stat.ino !== 0n, "AOT directory identity unavailable");
    assert.ok(samePath(await realpath(current), current), "AOT ancestor escapes its ordinary path");
  }
}

async function ordinaryFile(file) {
  const stat = await lstat(file, { bigint: true });
  assert.ok(
    stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1n,
    "AOT file must be ordinary and singly linked",
  );
  assert.ok(stat.dev !== 0n && stat.ino !== 0n, "AOT file identity unavailable");
  assert.ok(samePath(await realpath(file), file), "AOT file escapes its ordinary path");
  return stat;
}

async function untracked(packageRoot, file) {
  let cursor = packageRoot;
  while (!(await maybeStat(join(cursor, ".git")))) {
    const parent = dirname(cursor);
    if (parent === cursor) return; // Source archives have no Git index to overlap.
    cursor = parent;
  }
  try {
    await exec(
      "git",
      ["-C", packageRoot, "ls-files", "--error-unmatch", "--", relative(packageRoot, file)],
      { windowsHide: true },
    );
  } catch (error) {
    if (error.code === 1) return;
    throw error; // An unreadable index is not evidence that the output is untracked.
  }
  throw new Error("AOT generation refuses a tracked output path");
}

/** Own exactly the created discovery file and output temporary file, never a tree. */
export async function generateAotAtomically(packageRoot, generate, { renameOutput = rename } = {}) {
  packageRoot = resolve(packageRoot);
  await directories(packageRoot);
  const modules = join(packageRoot, "node_modules");
  await directories(modules, true);
  const scratch = await mkdtemp(join(modules, ".protocol-aot-"));
  await directories(scratch);
  const scratchIdentity = identity(await lstat(scratch, { bigint: true }));
  const source = join(scratch, "ws-outbound.compile.ts");
  const output = join(packageRoot, "src/generated/validation/ws-outbound.aot.ts");
  const owned = new Map();
  let stagedOutput;
  async function scratchUnchanged() {
    await directories(scratch);
    assert.equal(
      identity(await lstat(scratch, { bigint: true })),
      scratchIdentity,
      "AOT scratch was replaced",
    );
  }
  async function writeOwned(file, content) {
    await directories(dirname(file));
    await untracked(packageRoot, file);
    const handle = await open(file, "wx", 0o600);
    try {
      await handle.writeFile(content, "utf8");
      await handle.sync();
      const stat = await handle.stat({ bigint: true });
      owned.set(file, fileIdentity(stat));
      assert.equal(
        fileIdentity(await ordinaryFile(file)),
        fileIdentity(stat),
        "AOT created file was replaced",
      );
    } finally {
      // Retain ownership even if the disk write fails partway through.
      owned.set(file, fileIdentity(await handle.stat({ bigint: true })));
      await handle.close();
    }
  }
  async function ownedUnchanged(file) {
    assert.equal(
      fileIdentity(await ordinaryFile(file)),
      owned.get(file),
      "AOT owned file was changed",
    );
  }
  try {
    await untracked(packageRoot, output);
    await directories(dirname(output), true);
    const previous = await maybeStat(output);
    if (previous) await ordinaryFile(output);
    const content = await generate({
      source,
      writeSource: async (text) => {
        await scratchUnchanged();
        await writeOwned(source, text);
      },
    });
    assert.ok(
      typeof content === "string" && content.length > 0,
      "AOT generation returned no content",
    );
    await scratchUnchanged();
    assert.deepEqual(
      await readdir(scratch),
      owned.has(source) ? ["ws-outbound.compile.ts"] : [],
      "Unexpected AOT scratch entry; refusing promotion",
    );
    for (const file of owned.keys()) await ownedUnchanged(file);
    await directories(dirname(output), true);
    const temporary = join(dirname(output), `.ws-outbound.aot-${randomUUID()}.tmp`);
    stagedOutput = temporary;
    await writeOwned(temporary, content);
    // The final target is the sole generated source this operation may replace.
    // A failed rename does not change the target by this attempt. Concurrent
    // generators can publish independently, each using its own scratch and temp.
    await untracked(packageRoot, output);
    const current = await maybeStat(output);
    if (current) await ordinaryFile(output);
    await directories(dirname(output));
    await scratchUnchanged();
    assert.deepEqual(
      await readdir(scratch),
      owned.has(source) ? ["ws-outbound.compile.ts"] : [],
      "Unexpected AOT scratch entry; refusing promotion",
    );
    for (const file of owned.keys()) await ownedUnchanged(file);
    await ownedUnchanged(temporary);
    await renameOutput(temporary, output);
    owned.delete(temporary);
  } catch (error) {
    // Preserve the original discovery and any staged output for diagnosis.
    // No failed attempt owns permission to erase foreign files or sibling runs.
    throw new AotGenerationError(
      `AOT generation or promotion failed: ${error.message}; retained scratch ${scratch}`,
      {
        cause: error,
        outputCommitted: false,
        output,
        scratch,
        stagedOutput: owned.has(stagedOutput) ? stagedOutput : undefined,
      },
    );
  }
  try {
    await scratchUnchanged();
    assert.deepEqual(
      await readdir(scratch),
      owned.has(source) ? ["ws-outbound.compile.ts"] : [],
      "Unexpected AOT scratch entry after promotion",
    );
    for (const [file] of owned) {
      await directories(dirname(file));
      await ownedUnchanged(file);
      await unlink(file);
    }
    await rmdir(scratch);
  } catch (cleanupError) {
    // The rename is the commit point. Do not claim the old AOT is still live
    // after a post-commit cleanup failure, and do not silently accept it.
    throw new AotGenerationError(
      `AOT output promoted but owned cleanup failed; retained evidence at ${scratch}`,
      {
        cause: cleanupError,
        outputCommitted: true,
        output,
        scratch,
      },
    );
  }
  return output;
}

function descriptorExpression(exportName, sessionCount) {
  if (exportName === "WSOutboundEnvelope") return "WSOutboundEnvelopeSchema";
  const match = /^SessionOutboundMessage(0|[1-9][0-9]*)$/.exec(exportName);
  assert.ok(
    match && Number.isSafeInteger(Number(match[1])) && Number(match[1]) < sessionCount,
    "Unknown or out-of-bounds AOT schema reference",
  );
  return `sessionOutboundMessageOptions[${Number(match[1])}]`;
}

function validateZodImports(ts, imports) {
  const zodImports = imports.filter((node) => node.moduleSpecifier.text === "zod");
  assert.ok(zodImports.length <= 1, "Duplicate AOT Zod import");
  for (const node of zodImports) {
    const clause = node.importClause;
    assert.ok(
      clause &&
        !clause.isTypeOnly &&
        !clause.name &&
        clause.namedBindings &&
        ts.isNamedImports(clause.namedBindings) &&
        !node.attributes,
      "Unexpected AOT Zod import shape",
    );
    assert.deepEqual(
      clause.namedBindings.elements.map((binding) => {
        assert.ok(
          !binding.isTypeOnly && binding.propertyName && ts.isIdentifier(binding.propertyName),
        );
        return [binding.propertyName.text, binding.name.text];
      }),
      [
        ["config", "__zodAotConfig"],
        ["ZodRealError", "__ZodError"],
      ],
      "Unexpected AOT Zod import bindings",
    );
  }
}

/** Replace only the admitted emitter import, using the installed TypeScript AST. */
export function inlineSchemaBindings(ts, generated, runtimeImportPath, sessionCount, compiled) {
  assert.ok(Number.isSafeInteger(sessionCount) && sessionCount > 0);
  const expected = new Set(),
    exports = new Set();
  for (const schema of compiled) {
    descriptorExpression(schema.exportName, sessionCount);
    assert.ok(!exports.has(schema.exportName), "Duplicate compiled AOT export");
    exports.add(schema.exportName);
    assert.ok(Array.isArray(schema.refEntries), "Unexpected AOT runtime references");
    if (schema.refEntries.length > 0) expected.add(schema.exportName);
  }
  assert.equal(exports.size, sessionCount + 1, "Incomplete compiled AOT exports");
  const ast = ts.createSourceFile(
    "ws-outbound.aot.ts",
    generated,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  assert.equal(ast.parseDiagnostics.length, 0, "Invalid zod-aot emitted TypeScript");
  const imports = ast.statements.filter(ts.isImportDeclaration);
  const runtimeImports = imports.filter(
    (node) =>
      ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === runtimeImportPath,
  );
  assert.equal(runtimeImports.length, expected.size ? 1 : 0, "Unexpected AOT runtime import count");
  for (const node of imports)
    assert.ok(
      ts.isStringLiteral(node.moduleSpecifier) &&
        ["zod", runtimeImportPath].includes(node.moduleSpecifier.text),
      "Unexpected AOT import source",
    );
  validateZodImports(ts, imports);
  const admitted = new Set(),
    lines = [];
  if (runtimeImports.length) {
    const node = runtimeImports[0],
      clause = node.importClause;
    assert.ok(
      clause &&
        !clause.isTypeOnly &&
        !clause.name &&
        clause.namedBindings &&
        ts.isNamedImports(clause.namedBindings) &&
        !node.attributes,
      "Unexpected AOT runtime import shape",
    );
    for (const binding of clause.namedBindings.elements) {
      assert.ok(
        !binding.isTypeOnly &&
          binding.propertyName &&
          ts.isIdentifier(binding.propertyName) &&
          ts.isIdentifier(binding.name),
        "Unexpected AOT runtime import binding",
      );
      const exportName = binding.propertyName.text,
        alias = binding.name.text;
      assert.ok(
        expected.has(exportName) && alias === `__src_${exportName}` && !admitted.has(alias),
        "Unknown or duplicate AOT runtime binding",
      );
      admitted.add(alias);
      lines.push(`const ${alias} = { schema: ${descriptorExpression(exportName, sessionCount)} };`);
    }
    assert.equal(admitted.size, expected.size, "Missing AOT runtime schema binding");
  }
  function visit(node) {
    if (ts.isIdentifier(node) && node.text.startsWith("__src_")) {
      assert.ok(admitted.has(node.text), "Unknown AOT runtime alias reference");
      if (!ts.isImportSpecifier(node.parent)) {
        // zod-aot's reference table uses (__src_Name as any).schema;
        // the existing fallback directly uses __src_Name.schema.
        let expression = node;
        if (ts.isAsExpression(expression.parent)) {
          assert.equal(
            expression.parent.type.kind,
            ts.SyntaxKind.AnyKeyword,
            "Unexpected AOT alias assertion",
          );
          expression = expression.parent;
        }
        while (ts.isParenthesizedExpression(expression.parent)) expression = expression.parent;
        assert.ok(
          ts.isPropertyAccessExpression(expression.parent) &&
            expression.parent.expression === expression &&
            expression.parent.name.text === "schema",
          "Unexpected AOT runtime alias use",
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const statement = runtimeImports[0];
  const replacement = [
    `import { WSOutboundEnvelopeSchema, sessionOutboundMessageOptions } from ${JSON.stringify(runtimeImportPath)};`,
    ...lines,
  ].join("\n");
  // Put bindings before every emitted validator, retaining the emitter's body
  // bytes and the existing per-validator transient-schema fallback guards.
  const firstValidator = ast.statements.find(
    (node) =>
      ts.isVariableStatement(node) &&
      node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword),
  );
  assert.ok(firstValidator, "Missing AOT validators");
  if (!statement)
    return (
      generated.slice(0, firstValidator.getStart(ast)) +
      replacement +
      "\n" +
      generated.slice(firstValidator.getStart(ast))
    );
  assert.ok(statement.end <= firstValidator.getStart(ast), "AOT bindings must precede validators");
  return generated.slice(0, statement.getStart(ast)) + replacement + generated.slice(statement.end);
}

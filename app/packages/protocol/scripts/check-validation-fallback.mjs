import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

function runtimeBindings(generated) {
  const ast = ts.createSourceFile(
    "ws-outbound.aot.js",
    generated,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  if (ast.parseDiagnostics.length) throw new Error("Generated validator is invalid JavaScript");
  const importNames = [];
  let sessionCount = 0;
  for (const statement of ast.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.name.text.startsWith("__src_"))
        continue;
      const name = declaration.name.text.slice("__src_".length);
      if (name !== "WSOutboundEnvelope") {
        const match = /^SessionOutboundMessage(0|[1-9][0-9]*)$/.exec(name);
        if (!match) throw new Error("Generated validator has an unknown runtime binding");
        sessionCount = Math.max(sessionCount, Number(match[1]) + 1);
      }
      importNames.push(name);
    }
  }
  if (importNames.length === 0)
    throw new Error("Generated validators have no runtime reference fixture");
  return { importNames, sessionCount };
}

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stagedDist = path.resolve(process.argv[2] ?? path.join(packageRoot, "dist"));
const temporaryRoot = path.resolve(os.tmpdir());
const temporary = await fs.mkdtemp(path.join(temporaryRoot, "amble-aot-fallback-"));
if (!path.resolve(temporary).startsWith(`${temporaryRoot}${path.sep}`)) {
  throw new Error("AOT fallback fixture escaped the OS temporary directory");
}
try {
  await fs.mkdir(path.join(temporary, "generated", "validation"), { recursive: true });
  await fs.mkdir(path.join(temporary, "validation"), { recursive: true });
  await fs.writeFile(path.join(temporary, "package.json"), '{"type":"module"}');
  const generated = await fs.readFile(
    path.join(stagedDist, "generated", "validation", "ws-outbound.aot.js"),
    "utf8",
  );
  const zodImport = 'from "zod"';
  if (!generated.includes(zodImport)) throw new Error("Generated validator Zod import changed");
  await fs.writeFile(
    path.join(temporary, "generated", "validation", "ws-outbound.aot.js"),
    generated.replace(zodImport, `from "${import.meta.resolve("zod")}"`),
  );
  const { importNames, sessionCount } = runtimeBindings(generated);
  await fs.writeFile(
    path.join(temporary, "validation", "ws-outbound-envelope.js"),
    [
      'const schema = { get _zod() { throw new Error("simulated schema update"); }, safeParse(input) { return input?.type === "probe" ? { success: true, data: input } : { success: false, error: "invalid input" }; } };',
      "export const WSOutboundEnvelopeSchema = schema;",
      `export const sessionOutboundMessageOptions = Array.from({ length: ${sessionCount} }, () => schema);`,
    ].join("\n"),
  );
  const { WSOutboundEnvelope, SessionOutboundMessageValidators } = await import(
    pathToFileURL(path.join(temporary, "generated", "validation", "ws-outbound.aot.js")).href
  );
  const probe = { type: "probe" };
  const validators = {
    WSOutboundEnvelope,
    ...Object.fromEntries(
      Object.values(SessionOutboundMessageValidators).map((validator, index) => [
        `SessionOutboundMessage${index}`,
        validator,
      ]),
    ),
  };
  let fallbacks = 0;
  for (const name of importNames) {
    const validator = validators[name];
    // Validators initialise on first use; ones without schema references never fall back.
    validator.safeParse(probe);
    if (!validator.safeParse.__aotFallback) continue;
    fallbacks += 1;
    if (
      validator.safeParse(probe).data !== probe ||
      validator.safeParse({ type: "invalid" }).success !== false
    ) {
      throw new Error(`AOT mismatch did not validate ${name} through the current source schema`);
    }
  }
  if (fallbacks === 0) throw new Error("AOT mismatch did not reach the source-schema fallback");
} finally {
  await fs.rm(temporary, { recursive: true, force: true });
}

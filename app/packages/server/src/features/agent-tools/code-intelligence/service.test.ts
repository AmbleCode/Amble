import { writeFile, mkdir, symlink } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { createCodeIntelligenceService } from "./service.js";
import { analyzeCode } from "./compiler.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
async function fixture() {
  const root = await createTempDir("amble-code-intelligence-", { cleanup: "manual" });
  roots.push(root);
  return { root, projectId: "project-a", authorize: async () => true };
}
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

test("fresh TS/JS declaration locations retain collisions and lexical scopes", async () => {
  const access = await fixture();
  await writeFile(
    path.join(access.root, "main.ts"),
    "export const same = 1;\nfunction outer() { const same = 2; return same; }\n",
  );
  await writeFile(path.join(access.root, "other.js"), "export function same() { return 3; }");
  const service = createCodeIntelligenceService();
  const result = await service.inspect(access, {
    action: "symbols",
    files: ["main.ts", "other.js"],
    name: "same",
  });
  expect(result.symbols).toHaveLength(3);
  expect(new Set(result.symbols.map((symbol) => symbol.scope)).size).toBe(2);
  expect(result.symbols.map((symbol) => [symbol.path, symbol.line])).toEqual([
    ["main.ts", 1],
    ["main.ts", 2],
    ["other.js", 1],
  ]);
  await writeFile(path.join(access.root, "main.ts"), "export const renamed = 1;");
  const updated = await service.inspect(access, {
    action: "symbols",
    files: ["main.ts"],
    name: "same",
  });
  expect(updated.symbols).toEqual([]);
  expect(updated.files[0].revision).not.toBe(result.files[0].revision);
});

test("syntax errors are useful and safe; unresolved imports/type mismatches never claim typecheck", async () => {
  const access = await fixture();
  const service = createCodeIntelligenceService();
  await writeFile(
    path.join(access.root, "bad.ts"),
    "const broken: = ;\nconst secret = 'credential-value';",
  );
  const result = await service.inspect(access, { action: "diagnostics", files: ["bad.ts"] });
  expect(result.diagnostics.length).toBeGreaterThan(0);
  expect(result.diagnostics[0]).toMatchObject({ path: "bad.ts", line: 1 });
  expect(JSON.stringify(result)).not.toContain("credential-value");
  expect(JSON.stringify(result)).not.toContain(access.root);
  await writeFile(
    path.join(access.root, "bad.ts"),
    "import x from 'missing-library'; const value: number = 'wrong';",
  );
  const partial = await service.inspect(access, { action: "diagnostics", files: ["bad.ts"] });
  expect(partial).toMatchObject({
    diagnostics: [],
    semanticAnalysis: false,
    importResolution: false,
    typecheck: "not-performed",
    coverage: "syntax-only-selected-files",
  });
});

test("unauthorized, traversal, credentials, linked outside/private files and bounded reads deny", async () => {
  const access = await fixture();
  const outside = await fixture();
  await writeFile(path.join(outside.root, "outside.ts"), "const privateOutside = 1;");
  await mkdir(path.join(access.root, "credentials"));
  await writeFile(path.join(access.root, "credentials", "private.ts"), "const privateInside = 1;");
  await symlink(outside.root, path.join(access.root, "escape"), "junction");
  await symlink(path.join(access.root, "credentials"), path.join(access.root, "alias"), "junction");
  await writeFile(path.join(access.root, "large.ts"), "x".repeat(65537));
  const service = createCodeIntelligenceService();
  for (const file of [
    "../../outside.ts",
    "C:/outside.ts",
    "escape/outside.ts",
    "alias/private.ts",
    "credentials/private.ts",
    ".env.ts",
    "large.ts",
  ])
    await expect(service.inspect(access, { action: "symbols", files: [file] })).rejects.toThrow(
      "CODE_INTELLIGENCE_DENIED",
    );
  await expect(service.inspect(null, { action: "symbols", files: ["main.ts"] })).rejects.toThrow(
    "CODE_INTELLIGENCE_DENIED",
  );
  await expect(
    service.inspect(
      { ...access, authorize: async () => false },
      { action: "symbols", files: ["main.ts"] },
    ),
  ).rejects.toThrow("CODE_INTELLIGENCE_DENIED");
  await expect(
    service.inspect(access, { action: "symbols", files: Array(9).fill("main.ts") }),
  ).rejects.toThrow("CODE_INTELLIGENCE_INVALID");
});

test("revocation while reading and before asynchronous compiler output suppresses all data", async () => {
  const access = await fixture();
  await writeFile(path.join(access.root, "main.ts"), "const protectedName = 1;");
  for (const revokeAt of [3, 4]) {
    let calls = 0;
    await expect(
      createCodeIntelligenceService().inspect(
        { ...access, authorize: async () => ++calls < revokeAt },
        { action: "symbols", files: ["main.ts"] },
      ),
    ).rejects.toThrow("CODE_INTELLIGENCE_DENIED");
  }
});

test("missing runtime compiler is honestly unsupported and cancellation returns no source", async () => {
  const access = await fixture();
  await writeFile(path.join(access.root, "main.ts"), "const value = 1;");
  await expect(
    createCodeIntelligenceService("file:///amble-missing-static-compiler.js").inspect(access, {
      action: "symbols",
      files: ["main.ts"],
    }),
  ).rejects.toThrow("CODE_INTELLIGENCE_UNSUPPORTED");
  const abort = new AbortController();
  abort.abort();
  await expect(
    createCodeIntelligenceService().inspect(
      access,
      { action: "symbols", files: ["main.ts"] },
      abort.signal,
    ),
  ).rejects.toThrow("CODE_INTELLIGENCE_CANCELLED");
});

test("result count and total source bytes are bounded", async () => {
  const access = await fixture();
  const service = createCodeIntelligenceService();
  await writeFile(
    path.join(access.root, "many.ts"),
    Array.from({ length: 150 }, (_, index) => `const symbol${index} = ${index};`).join("\n"),
  );
  const result = await service.inspect(access, { action: "symbols", files: ["many.ts"] });
  expect(result.symbols).toHaveLength(100);
  expect(result.truncated).toBe(true);
  const files = Array.from({ length: 5 }, (_, index) => `large${index}.ts`);
  for (const file of files) await writeFile(path.join(access.root, file), "//" + "x".repeat(60000));
  await expect(service.inspect(access, { action: "diagnostics", files })).rejects.toThrow(
    "CODE_INTELLIGENCE_LIMIT",
  );
});

test("host service caps concurrent compiler admission and releases slots", async () => {
  const access = await fixture();
  await writeFile(path.join(access.root, "main.ts"), "const item = 1;");
  const service = createCodeIntelligenceService();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let ready!: () => void;
  const reached = new Promise<void>((resolve) => {
    ready = resolve;
  });
  let waiting = 0;
  const request = { action: "symbols", files: ["main.ts"] };
  const blocked = () => {
    let calls = 0;
    return service.inspect(
      {
        ...access,
        authorize: async () => {
          if (++calls === 2) {
            if (++waiting === 2) ready();
            await gate;
          }
          return true;
        },
      },
      request,
    );
  };
  const first = blocked();
  const second = blocked();
  await reached;
  await expect(service.inspect(access, request)).rejects.toThrow("CODE_INTELLIGENCE_LIMIT");
  release();
  await Promise.all([first, second]);
  expect((await service.inspect(access, request)).symbols).toHaveLength(1);
});

test("compiler CPU deadline terminates unresponsive worker and mid-worker cancellation disposes", async () => {
  const compiler = "data:text/javascript,while(true){};export default {};";
  await expect(analyzeCode([], "symbols", undefined, undefined, compiler)).rejects.toThrow(
    "CODE_INTELLIGENCE_LIMIT",
  );
  const abort = new AbortController();
  const pending = analyzeCode([], "symbols", undefined, abort.signal, compiler);
  abort.abort();
  await expect(pending).rejects.toThrow("CODE_INTELLIGENCE_CANCELLED");
});

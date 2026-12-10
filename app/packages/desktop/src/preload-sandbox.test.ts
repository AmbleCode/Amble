// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { PASEO_BROWSER_PROFILE_PARTITION } from "./features/browser-partition.js";
import { APP_VERSION_ARGUMENT_PREFIX } from "./product-identity.js";

// The preload runs inside Electron's sandbox and is tsc-compiled (not bundled), so at
// runtime it may only load Electron's sandbox allowlist. Any other module (local or
// third-party) emits a require() that the sandbox rejects synchronously, aborting the
// preload before contextBridge.exposeInMainWorld runs and leaving window.paseoDesktop
// undefined. That regression (0.1.108, #2103) is what this test guards against.
const SANDBOX_ALLOWLIST = new Set(["electron"]);

const preloadPath = join(dirname(fileURLToPath(import.meta.url)), "preload.ts");

// Collect every module specifier that survives to emitted JavaScript as a runtime load.
// Type-only imports/exports are erased by tsc and are therefore ignored.
function runtimeModuleSpecifiers(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    "preload.ts",
    source,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
  );
  const specifiers: string[] = [];

  const record = (node: ts.Expression | undefined): void => {
    if (node && ts.isStringLiteralLike(node)) {
      specifiers.push(node.text);
    }
  };

  const isTypeOnlyImport = (node: ts.ImportDeclaration): boolean => {
    const clause = node.importClause;
    if (!clause) {
      // Side-effect import: `import "./x.js"` — always a runtime load.
      return false;
    }
    if (clause.isTypeOnly) {
      return true;
    }
    const bindings = clause.namedBindings;
    // `import { type A, type B } from "x"` erases entirely; a default or namespace
    // binding, or any value-named binding, keeps the module at runtime.
    return (
      clause.name === undefined &&
      bindings !== undefined &&
      ts.isNamedImports(bindings) &&
      bindings.elements.length > 0 &&
      bindings.elements.every((element) => element.isTypeOnly)
    );
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      if (!isTypeOnlyImport(node)) {
        record(node.moduleSpecifier);
      }
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier) {
      record(node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      record(node.moduleReference.expression);
    } else if (ts.isCallExpression(node)) {
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === "require";
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      if (isRequire || isDynamicImport) {
        record(node.arguments[0]);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return specifiers;
}

describe("preload sandbox safety", () => {
  it("only loads Electron's sandbox allowlist at runtime", () => {
    const source = readFileSync(preloadPath, "utf8");
    const disallowed = runtimeModuleSpecifiers(source).filter(
      (specifier) => !SANDBOX_ALLOWLIST.has(specifier),
    );
    expect(disallowed).toEqual([]);
  });

  it("inlines the browser profile partition instead of importing it", () => {
    const source = readFileSync(preloadPath, "utf8");
    const match = source.match(/const\s+PASEO_BROWSER_PROFILE_PARTITION\s*=\s*"([^"]+)"/);
    expect(
      match,
      "PASEO_BROWSER_PROFILE_PARTITION not found as a double-quoted string literal in preload.ts",
    ).not.toBeNull();
    expect(match![1]).toBe(PASEO_BROWSER_PROFILE_PARTITION);
  });

  it("inlines the app version argument prefix instead of importing it", () => {
    const source = readFileSync(preloadPath, "utf8");
    const match = source.match(/const\s+APP_VERSION_ARGUMENT_PREFIX\s*=\s*"([^"]+)"/);
    expect(
      match,
      "APP_VERSION_ARGUMENT_PREFIX not found as a double-quoted string literal in preload.ts",
    ).not.toBeNull();
    expect(match![1]).toBe(APP_VERSION_ARGUMENT_PREFIX);
  });
});

describe("preload bridge identity compatibility", () => {
  it("exposes both identities with the same API and forwards calls once", async () => {
    interface Bridge {
      invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
      clientPreview: { streamSources(): Promise<unknown> };
      account: { verificationRequired(): Promise<boolean> };
    }
    const exposed = new Map<string, Bridge>();
    const calls: unknown[][] = [];
    const source = readFileSync(preloadPath, "utf8");
    const emitted = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    runInNewContext(emitted, {
      exports: {},
      process: { argv: [], platform: "win32" },
      require: (specifier: string) => {
        if (specifier !== "electron") throw new Error(`Unexpected preload module: ${specifier}`);
        return {
          contextBridge: {
            exposeInMainWorld: (name: string, bridge: Bridge) => exposed.set(name, bridge),
          },
          ipcRenderer: {
            invoke: (...args: unknown[]) => {
              calls.push(args);
              return Promise.resolve(null);
            },
          },
          webUtils: {},
        };
      },
    });
    expect([...exposed.keys()]).toEqual(["ambleDesktop", "paseoDesktop"]);
    expect(exposed.get("ambleDesktop")).toBe(exposed.get("paseoDesktop"));
    await exposed.get("ambleDesktop")!.invoke("daemon_status", { verbose: true });
    expect(calls).toEqual([["paseo:invoke", "daemon_status", { verbose: true }]]);
    calls.length = 0;
    await exposed.get("ambleDesktop")!.clientPreview.streamSources();
    expect(calls).toEqual([["lyre:client-preview:streamSources"]]);
    calls.length = 0;
    await exposed.get("ambleDesktop")!.account.verificationRequired();
    expect(calls).toEqual([["lyre:account:verificationRequired"]]);
  });
});

describe("preview microphone environment", () => {
  it("removes the unavailable Web Speech recognition constructors before page scripts", () => {
    const source = readFileSync(
      join(dirname(preloadPath), "features/browser-access/browser-keyboard/guest-preload.ts"),
      "utf8",
    );
    const emitted = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const page = {
      SpeechRecognition: () => undefined,
      webkitSpeechRecognition: () => undefined,
      addEventListener() {},
    };
    const calls: unknown[] = [];
    runInNewContext(emitted, {
      exports: {},
      window: page,
      document: { addEventListener() {} },
      require(specifier: string) {
        if (specifier !== "electron") throw new Error("Sandbox violation");
        return {
          contextBridge: {
            exposeInMainWorld() {},
            executeInMainWorld(script: { func(): void; args: unknown[] }) {
              calls.push(script.args);
              script.func();
            },
          },
          ipcRenderer: { send() {}, on() {}, sendSync() {} },
        };
      },
    });
    expect(calls).toEqual([[]]);
    expect("SpeechRecognition" in page).toBe(false);
    expect("webkitSpeechRecognition" in page).toBe(false);
  });
});

describe("preview authentication fixed dispatch preloads", () => {
  for (const name of [
    "features/browser-access/browser-keyboard/guest-preload.ts",
    "features/mobile-viewer/preview-authentication/dispatch-preload.ts",
  ]) {
    it(`${name} runs in the sandbox and exposes only a bounded fixed predicate`, () => {
      const source = readFileSync(join(dirname(preloadPath), name), "utf8");
      expect(
        runtimeModuleSpecifiers(source).filter((module) => !SANDBOX_ALLOWLIST.has(module)),
      ).toEqual([]);
      const exposed = new Map<string, { consume(ticket: unknown): unknown }>();
      const sent: unknown[][] = [];
      const emitted = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      runInNewContext(emitted, {
        exports: {},
        document: { addEventListener() {} },
        window: { addEventListener() {} },
        require(specifier: string) {
          if (specifier !== "electron") throw new Error("Sandbox violation");
          return {
            contextBridge: {
              exposeInMainWorld: (key: string, bridge: { consume(ticket: unknown): unknown }) =>
                exposed.set(key, bridge),
            },
            ipcRenderer: {
              send() {},
              on() {},
              sendSync: (...args: unknown[]) => {
                sent.push(args);
                return "allowed";
              },
            },
          };
        },
      });
      expect([...exposed.keys()]).toEqual(["__lyrePreviewAuthDispatch"]);
      const gate = exposed.get("__lyrePreviewAuthDispatch")!;
      expect(Object.keys(gate)).toEqual(["consume"]);
      for (const raw of [null, {}, "https://evil.example", "x".repeat(33)])
        expect(gate.consume(raw)).toBe("PREVIEW_AUTH_CHANGED");
      expect(sent).toHaveLength(0);
      expect(gate.consume("a".repeat(32))).toBe("allowed");
      expect(sent).toEqual([["lyre:preview-auth:dispatch-permit", "a".repeat(32)]]);
    });
  }
});

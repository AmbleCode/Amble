// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";

const require = createRequire(import.meta.url);
const babel = require("@babel/core") as typeof import("@babel/core");

test("compiled host status hook follows runtime version with unchanged server IDs", () => {
  const source = readFileSync(require.resolve("./host-runtime.ts"), "utf8");
  const ast = babel.parseSync(source, {
    filename: "host-runtime.ts",
    configFile: false,
    babelrc: false,
    parserOpts: { plugins: ["typescript"] },
  });
  const declaration = ast!.program.body.find(
    (node) =>
      node.type === "ExportNamedDeclaration" &&
      node.declaration?.type === "FunctionDeclaration" &&
      node.declaration.id?.name === "useHostRuntimeConnectionStatuses",
  );
  if (!declaration || declaration.start == null || declaration.end == null)
    throw new Error("Actual status hook not found");
  const compiled = babel.transformSync(
    'import {useMemo,useSyncExternalStore} from "react";\n' +
      source.slice(declaration.start, declaration.end),
    {
      filename: "host-runtime-status-hook.ts",
      configFile: false,
      babelrc: false,
      plugins: [
        require("babel-plugin-react-compiler"),
        require("@babel/plugin-transform-typescript"),
        require("@babel/plugin-transform-modules-commonjs"),
      ],
    },
  )!.code!;
  let version = 0;
  let status = "connecting";
  const listeners = new Set<() => void>();
  const store = {
    subscribeAll(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getVersion: () => version,
    getSnapshot: () => ({ connectionStatus: status }),
  };
  const exports: {
    useHostRuntimeConnectionStatuses?: (ids: readonly string[]) => ReadonlyMap<string, string>;
  } = {};
  new Function("require", "exports", "getHostRuntimeStore", compiled)(
    require,
    exports,
    () => store,
  );
  const serverIds = ["same-host"];
  const { result, unmount } = renderHook(() =>
    exports.useHostRuntimeConnectionStatuses!(serverIds),
  );
  try {
    const previous = result.current;
    expect(previous.get("same-host")).toBe("connecting");
    act(() => {
      status = "online";
      version++;
      for (const listener of listeners) listener();
    });
    expect(result.current.get("same-host")).toBe("online");
    expect(result.current).not.toBe(previous);
  } finally {
    unmount();
  }
});

test("compiled warning hooks follow grace expiry and computer changes without changing real status", () => {
  const source = readFileSync(require.resolve("./host-runtime.ts"), "utf8");
  const ast = babel.parseSync(source, {
    filename: "host-runtime.ts",
    configFile: false,
    babelrc: false,
    parserOpts: { plugins: ["typescript"] },
  });
  const names = new Set([
    "shouldShowHostRuntimeConnectionWarning",
    "useHostRuntimeConnectionWarnings",
    "useHostRuntimeIsInitialConnectionPending",
  ]);
  const declarations = ast!.program.body.filter(
    (node) =>
      node.type === "ExportNamedDeclaration" &&
      node.declaration?.type === "FunctionDeclaration" &&
      names.has(node.declaration.id?.name ?? ""),
  );
  expect(declarations).toHaveLength(names.size);
  const compiled = babel.transformSync(
    'import {useMemo,useSyncExternalStore} from "react";\n' +
      declarations.map((node) => source.slice(node.start!, node.end!)).join("\n"),
    {
      filename: "host-runtime-warning-hooks.ts",
      configFile: false,
      babelrc: false,
      plugins: [
        require("babel-plugin-react-compiler"),
        require("@babel/plugin-transform-typescript"),
        require("@babel/plugin-transform-modules-commonjs"),
      ],
    },
  )!.code!;
  const snapshots = new Map([
    ["first", { connectionStatus: "offline", isInitialConnectionPending: true }],
    ["second", { connectionStatus: "error", isInitialConnectionPending: true }],
  ]);
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const store = {
    subscribeAll: subscribe,
    subscribe: (_serverId: string, listener: () => void) => subscribe(listener),
    getSnapshot: (serverId: string) => snapshots.get(serverId) ?? null,
  };
  const exports: {
    useHostRuntimeConnectionWarnings?: (ids: readonly string[]) => ReadonlySet<string>;
    useHostRuntimeIsInitialConnectionPending?: (serverId: string) => boolean;
  } = {};
  new Function("require", "exports", "getHostRuntimeStore", compiled)(
    require,
    exports,
    () => store,
  );
  const ids = ["first", "second"];
  const { result, rerender, unmount } = renderHook(
    ({ serverId }) => ({
      warnings: exports.useHostRuntimeConnectionWarnings!(ids),
      pending: exports.useHostRuntimeIsInitialConnectionPending!(serverId),
    }),
    { initialProps: { serverId: "first" } },
  );
  expect(result.current.warnings.size).toBe(0);
  expect(result.current.pending).toBe(true);
  act(() => {
    snapshots.get("first")!.isInitialConnectionPending = false;
    for (const listener of listeners) listener();
  });
  expect(result.current.warnings).toEqual(new Set(["first"]));
  expect(result.current.pending).toBe(false);
  expect(snapshots.get("first")!.connectionStatus).toBe("offline");
  rerender({ serverId: "second" });
  expect(result.current.pending).toBe(true);
  rerender({ serverId: "missing" });
  expect(result.current.pending).toBe(true);
  act(() => {
    snapshots.get("first")!.connectionStatus = "online";
    for (const listener of listeners) listener();
  });
  expect(result.current.warnings.size).toBe(0);
  unmount();
  expect(listeners.size).toBe(0);
});

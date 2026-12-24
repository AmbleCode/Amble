/** @vitest-environment node */
import { expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// A dependency owner may supply an intact frozen dependency tree for read-only seam execution.
const featureDir = path.dirname(fileURLToPath(import.meta.url));
const dependencyDir =
  process.env.AMBLE_REF_DEPENDENCY_ROOT ?? path.resolve(featureDir, "../../../../node_modules");
const dependencyRequire = createRequire(path.join(dependencyDir, "../package.json"));
const babel = dependencyRequire("@babel/core") as {
  transformSync(source: string, options: Record<string, unknown>): { code: string };
};
function load(source: string, filename: string, imports: (name: string) => unknown) {
  const { code } = babel.transformSync(source, {
    filename,
    configFile: false,
    babelrc: false,
    plugins: [
      dependencyRequire.resolve("@babel/plugin-transform-typescript"),
      dependencyRequire.resolve("@babel/plugin-transform-modules-commonjs"),
    ],
  });
  const module = { exports: {} as Record<string, unknown> };
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`)(
    imports,
    module,
    module.exports,
  );
  return module.exports;
}
const seamPath = path.join(dependencyDir, "react-native-unistyles/src/core/passForwardRef.ts");
const passForwardedRef = load(readFileSync(seamPath, "utf8"), seamPath, () => ({}))
  .passForwardedRef as (
  host: unknown,
  ref: (host: unknown) => unknown,
  mount?: () => void,
  unmount?: () => void,
) => () => void;
interface Host {
  wrapper: object;
  tag: number;
}
type AnimatedRef = ((host?: Host | null) => object | null) & { current: Host | null };
function nativeRef() {
  const mappings = new Map<unknown, unknown>();
  const hookPath = path.join(dependencyDir, "react-native-reanimated/src/hook/useAnimatedRef.ts");
  const exports = load(readFileSync(hookPath, "utf8"), hookPath, (name) => {
    if (name === "react")
      return {
        useRef: (current: unknown) => ({ current }),
        useState: (init: () => unknown) => [init()],
      };
    if (name === "react-native-worklets")
      return { createSerializable: (value: unknown) => value, serializableMappingCache: mappings };
    if (name === "../common/constants") return { SHOULD_BE_USE_WEB: false };
    if (name === "../fabricUtils")
      return { getShadowNodeWrapperFromRef: (host: Host) => host.wrapper };
    if (name === "../mutables") return { makeMutable: (value: unknown) => ({ value }) };
    if (name === "../platformFunctions/findNodeHandle")
      return { findNodeHandle: (host: Host) => host.tag };
    throw new Error(`Unexpected installed hook dependency: ${name}`);
  });
  const ref = (exports.useAnimatedRef as () => AnimatedRef)();
  return { ref, mappings };
}
const component = readFileSync(path.join(featureDir, "view-switch.native.tsx"), "utf8");
function adapter(ref: AnimatedRef) {
  const declaration = component.match(/const attachHostRef = useCallback\([\s\S]*?\n  \);/)?.[0];
  expect(declaration).toBeDefined();
  const exports = load(
    `export function create(hostRef: unknown, useCallback: unknown) { ${declaration}\nreturn attachHostRef; }`,
    "ref-adapter.ts",
    () => ({}),
  );
  return (
    exports.create as (
      ref: AnimatedRef,
      callback: (fn: unknown, deps: unknown[]) => unknown,
    ) => (host: Host | null) => void
  )(ref, (fn, deps) => {
    expect(deps).toEqual([ref]);
    return fn;
  });
}

test("negative control: installed Unistyles cleanup invokes the direct animated ref's Fabric object", () => {
  const { ref } = nativeRef();
  const host = { wrapper: {}, tag: 1 };
  const unmount = vi.fn();
  const cleanup = passForwardedRef(host, ref as (host: unknown) => unknown, undefined, unmount);
  expect(ref()).toBe(host.wrapper);
  expect(() => cleanup()).toThrow(/not a function/);
  expect(unmount).not.toHaveBeenCalled();
});

test("actual component adapter preserves original measurable/serializable ref and makes installed cleanup safe", () => {
  const { ref, mappings } = nativeRef();
  const attach = adapter(ref);
  const host = { wrapper: {}, tag: 2 };
  const mounted = vi.fn();
  const removed = vi.fn();
  expect(attach(host)).toBeUndefined();
  const cleanup = passForwardedRef(host, attach as (host: unknown) => unknown, mounted, removed);
  expect(ref.current).toBe(host);
  expect(ref()).toBe(host.wrapper);
  expect(mappings.has(ref)).toBe(true);
  expect(mappings.has(attach)).toBe(false);
  expect(component).toContain("visible ? hostRef : null");
  expect(component).toContain("<View ref={attachHostRef} collapsable={false}");
  expect(mounted).toHaveBeenCalledOnce();
  expect(() => cleanup()).not.toThrow();
  expect(removed).toHaveBeenCalledOnce();
});

test("replacement cleanup and null delivery retain the installed hook's actual lifecycle semantics", () => {
  const { ref } = nativeRef();
  const calls: (Host | null)[] = [];
  const forwarding = Object.assign((host?: Host | null) => {
    calls.push(host ?? null);
    return ref(host);
  }, ref);
  const attach = adapter(forwarding);
  const first = { wrapper: {}, tag: 3 };
  const second = { wrapper: {}, tag: 4 };
  const removed = vi.fn();
  const firstCleanup = passForwardedRef(
    first,
    attach as (host: unknown) => unknown,
    undefined,
    removed,
  );
  firstCleanup();
  const secondCleanup = passForwardedRef(
    second,
    attach as (host: unknown) => unknown,
    undefined,
    removed,
  );
  expect(ref()).toBe(second.wrapper);
  expect(attach(null)).toBeUndefined();
  expect(calls).toEqual([first, second, null]);
  // Installed hook ignores null and retains its last wrapper; registration owns exclusion.
  expect(ref()).toBe(second.wrapper);
  expect(() => secondCleanup()).not.toThrow();
  expect(removed).toHaveBeenCalledTimes(2);
});

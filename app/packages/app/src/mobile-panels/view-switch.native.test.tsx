/** @vitest-environment jsdom */
import * as React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import * as jsxRuntime from "react/jsx-runtime";

// Execute installed manager, Reanimated runtime guard, and RNGH registration policy.
// Babel transforms the actual component/helper; ordinary JS callbacks cannot pass this harness.
const featureDir = path.dirname(fileURLToPath(import.meta.url));
const dependencyDir = path.resolve(featureDir, "../../../../node_modules");
const requireDependency = createRequire(path.join(dependencyDir, "../package.json"));
const babel = requireDependency("@babel/core") as {
  transformSync(source: string, options: Record<string, unknown>): { code: string };
};
interface NativePan {
  handlers: Record<string, (...args: unknown[]) => void> & { isWorklet: boolean[] };
  config: {
    blocksHandlers: unknown[];
    runOnJS?: boolean;
    manualActivation: boolean;
    enabled?: boolean;
  };
  shouldUseReanimated: boolean;
}
interface Manager {
  activate(): void;
  fail(): void;
}
interface Bounds {
  x: number;
  y: number;
  pageX: number;
  pageY: number;
  width: number;
  height: number;
}
const chromeHosts = { value: [] as { owner: number; ref: () => number }[] };
const bounds = new Map<number, Bounds>();
let nextHost = 0;
let parentState = 2;
let onNativeState: ((tag: number, state: number, previous: number) => void) | null = null;
const fixture = {
  pan: null as NativePan | null,
  width: 390,
  listeners: {} as Record<string, (state?: string) => void>,
  left: { current: undefined },
  right: { current: undefined },
  queued: [] as (() => void)[],
  nativeState: 2, // installed RNGH State.BEGAN
  warnings: vi.fn(),
  transitions: vi.fn(),
  sidebar: vi.fn(),
  destination: vi.fn(),
  isWeb: false,
};
const context = vm.createContext({
  __RUNTIME_KIND: 1,
  _measure: (tag: number) => bounds.get(tag) ?? null,
  _setGestureState: (tag: number, state: number) => {
    const previous = tag === 7 ? fixture.nativeState : parentState;
    // Installed GestureHandler.activate(force) cannot revive FAILED/CANCELLED/END.
    if (state === 4 && previous !== 0 && previous !== 2) return;
    if (tag === 7) fixture.nativeState = state;
    else parentState = state;
    fixture.transitions(state);
    onNativeState?.(tag, state, previous);
  },
});
context.global = context;
context.globalThis = context;
let nextTag = 0;
const moduleCache = new Map<string, Record<string, unknown>>();
function evaluate(source: string, filename: string, imports: (specifier: string) => unknown) {
  const code = babel.transformSync(source, {
    filename,
    configFile: false,
    babelrc: false,
    plugins: [
      [
        requireDependency.resolve("@babel/plugin-transform-typescript"),
        { isTSX: filename.endsWith(".tsx"), allExtensions: true },
      ],
      requireDependency.resolve("@babel/plugin-transform-modules-commonjs"),
    ],
  }).code;
  const module = { exports: {} as Record<string, unknown> };
  const run = vm.runInContext(`(function(require,module,exports){${code}\n})`, context) as (
    imports: (specifier: string) => unknown,
    module: { exports: Record<string, unknown> },
    exports: Record<string, unknown>,
  ) => void;
  run(imports, module, module.exports);
  return module.exports;
}
function dependency(relative: string): Record<string, unknown> {
  const filename = path.join(dependencyDir, relative);
  const cached = moduleCache.get(filename);
  if (cached) return cached;
  const exports = evaluate(readFileSync(filename, "utf8"), filename, (specifier) => {
    if (specifier === "../getNextHandlerTag") return { getNextHandlerTag: () => ++nextTag };
    if (specifier.endsWith("utils"))
      return { isRemoteDebuggingEnabled: () => false, tagMessage: (message: string) => message };
    if (specifier === "./gesture")
      return dependency("react-native-gesture-handler/src/handlers/gestures/gesture.ts");
    if (specifier === "../../State") return dependency("react-native-gesture-handler/src/State.ts");
    if (specifier === "./reanimatedWrapper")
      return {
        Reanimated: {
          useSharedValue: () => undefined,
          setGestureState: dependency(
            "react-native-reanimated/src/platformFunctions/setGestureState.ts",
          ).setGestureState,
        },
      };
    if (specifier === "react-native-worklets")
      return dependency("react-native-worklets/src/runtimeKind.ts");
    if (specifier === "../common")
      return { IS_JEST: false, SHOULD_BE_USE_WEB: false, logger: { warn: fixture.warnings } };
    throw new Error(`Unexpected installed dependency import: ${specifier}`);
  });
  moduleCache.set(filename, exports);
  return exports;
}
function compiled(relative: string, imports: (specifier: string) => unknown) {
  const filename = path.join(featureDir, relative);
  const transformed = babel.transformSync(readFileSync(filename, "utf8"), {
    filename,
    configFile: false,
    babelrc: false,
    presets: [[requireDependency.resolve("babel-preset-expo"), { jsxRuntime: "automatic" }]],
    plugins: [requireDependency.resolve("react-native-worklets/plugin")],
    caller: { name: "metro", platform: "android", isDev: false, supportsStaticESM: true },
  });
  return evaluate(transformed.code, filename, imports);
}
const model = compiled("view-switch-model.ts", () => {
  throw new Error("Pure helper imported a runtime dependency");
});
const Pan = dependency("react-native-gesture-handler/src/handlers/gestures/panGesture.ts")
  .PanGesture as new () => NativePan;
const manager = (
  dependency("react-native-gesture-handler/src/handlers/gestures/gestureStateManager.ts")
    .GestureStateManager as { create(tag: number): Manager }
).create(7);
const parentManager = (
  dependency("react-native-gesture-handler/src/handlers/gestures/gestureStateManager.ts")
    .GestureStateManager as { create(tag: number): Manager }
).create(11);
const nativeMeasure = dependency("react-native-reanimated/src/platformFunctions/measure.ts")
  .measure as (ref: () => number) => Bounds | null;
const panelModel = compiled("model.ts", () => {
  throw new Error("Panel model unexpectedly imports runtime");
});
const intentModel = compiled("gesture-intent.ts", () => {
  throw new Error("Intent model unexpectedly imports runtime");
});
const panelMotion = {
  value: {
    target: "agent",
    motionTarget: "agent",
    settledTarget: "agent",
    revision: 0,
    settledRevision: 0,
    pendingCommits: [],
    gesture: null,
  } as Record<string, unknown>,
};
const transition = panelModel.transitionMobilePanel as (
  state: Record<string, unknown>,
  event: Record<string, unknown>,
) => { state: Record<string, unknown>; commit?: { startedRevision: number } };
const runtime = {
  chromeGestureHosts: chromeHosts,
  registerChromeGestureHost: (owner: number, ref: (() => number) | null) => {
    chromeHosts.value = chromeHosts.value.filter((host) => host.owner !== owner);
    if (ref) chromeHosts.value.push({ owner, ref });
  },
  leftOpenGestureRef: fixture.left,
  rightOpenGestureRef: fixture.right,
  motionState: panelMotion,
  openGesturesBlocked: { value: false },
  position: { value: 0 },
  windowWidth: 390,
  beginGesture: (event: Record<string, unknown>) => {
    panelMotion.value = transition(panelMotion.value, { type: "gesture.begin", ...event }).state;
    return (panelMotion.value.gesture as { startedRevision: number } | null)?.startedRevision ?? -1;
  },
  cancelGesture: (startedRevision: number) => {
    panelMotion.value = transition(panelMotion.value, {
      type: "gesture.cancel",
      startedRevision,
    }).state;
  },
  abortPendingCommit: vi.fn(),
  finishGesture: (event: Record<string, unknown>) => {
    const result = transition(panelMotion.value, { type: "gesture.finish", ...event });
    panelMotion.value = result.state;
    return result.commit ?? null;
  },
  updateGesture: vi.fn(),
};
const ViewSwitchGesture = compiled("view-switch.native.tsx", (specifier) => {
  if (specifier === "react") return React;
  if (specifier === "react/jsx-runtime") return jsxRuntime;
  if (specifier === "react-native")
    return {
      View: ({ children }: { children: React.ReactNode }) => children,
      useWindowDimensions: () => ({ width: fixture.width }),
      AppState: {
        currentState: "active",
        addEventListener: (name: string, callback: () => void) => {
          fixture.listeners[name] = callback;
          return { remove: vi.fn() };
        },
      },
    };
  if (specifier === "react-native-reanimated")
    return {
      useSharedValue: (value: unknown) => React.useRef({ value }).current,
      useAnimatedRef: () => {
        const ref = React.useRef<(() => number) | null>(null);
        if (!ref.current) {
          const id = ++nextHost;
          bounds.set(id, { x: 0, y: 0, pageX: 0, pageY: 0, width: 390, height: 44 });
          ref.current = () => id;
        }
        return ref.current;
      },
    };
  if (specifier === "react-native-worklets")
    return {
      scheduleOnRN: (callback: (...args: unknown[]) => void, ...args: unknown[]) => {
        expect(context.__RUNTIME_KIND).toBe(2);
        fixture.queued.push(() => callback(...args));
      },
      scheduleOnUI: (callback: (...args: unknown[]) => void, ...args: unknown[]) => {
        callback(...args);
      },
    };
  if (specifier === "react-native-gesture-handler")
    return {
      Gesture: {
        Pan: () => {
          fixture.pan = new Pan();
          return fixture.pan;
        },
      },
      GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    };
  if (specifier === "./provider")
    return {
      useMobilePanelsRuntimeOptional: () => runtime,
    };
  if (specifier === "./view-switch-model") return model;
  throw new Error(`Unexpected component import: ${specifier}`);
}).ViewSwitchGesture as React.ComponentType<{
  children: React.ReactNode;
  enabled?: boolean;
  visible?: boolean;
  scopeKey: string;
  onSwipeLeft?(): void;
  onSwipeRight?(): void;
}>;
const touch = (x: number, y = 0, count = 1) => ({
  allTouches: [{ absoluteX: x, absoluteY: y }],
  changedTouches: [{ absoluteX: x, absoluteY: y }],
  numberOfTouches: count,
  pointerType: 0,
});
function invokePan(pan: NativePan | null, name: string, ...args: unknown[]) {
  // RNGH uses its installed shouldUseReanimated policy to select callback runtime.
  context.__RUNTIME_KIND = pan?.shouldUseReanimated ? 2 : 1;
  const callback = pan?.handlers[name] as
    | (((...args: unknown[]) => void) & { __initData?: { code: string } })
    | undefined;
  if (callback && context.__RUNTIME_KIND === 2) {
    // Execute Babel's serialized UI body with its captured closure, not the JS original.
    expect(callback.__initData?.code).toEqual(expect.any(String));
    const worklet = vm.runInContext(`(${callback.__initData?.code})`, context) as (
      ...args: unknown[]
    ) => void;
    worklet.apply(callback, args);
  } else callback?.(...args);
  context.__RUNTIME_KIND = 1;
}
function invoke(name: string, ...args: unknown[]) {
  invokePan(fixture.pan, name, ...args);
}
const parentHooks = compiled("gestures.ts", (specifier) => {
  if (specifier === "react") return React;
  if (specifier === "react-native-gesture-handler")
    return {
      Gesture: { Pan: () => new Pan() },
      PointerType: { TOUCH: 0, STYLUS: 1, MOUSE: 2, KEY: 3, OTHER: 4 },
    };
  if (specifier === "react-native-reanimated")
    return {
      useSharedValue: (value: unknown) => React.useRef({ value }).current,
      useDerivedValue: (derive: () => unknown) => ({
        get value() {
          return derive();
        },
      }),
      measure: nativeMeasure,
    };
  if (specifier === "react-native-worklets")
    return {
      scheduleOnRN: (callback: (...args: unknown[]) => void, ...args: unknown[]) => {
        expect(context.__RUNTIME_KIND).toBe(2);
        fixture.queued.push(() => callback(...args));
      },
      scheduleOnUI: (callback: (...args: unknown[]) => void, ...args: unknown[]) => {
        callback(...args);
      },
    };
  if (specifier === "react-native") return { Platform: { OS: "ios" } };
  if (specifier === "@/shell-layout/provider")
    return { useLeadingRegionLayout: () => ({ width: fixture.width }) };
  if (specifier === "@/shell-layout/viewport-context")
    return {
      useViewportSnapshot: () => ({
        width: fixture.width,
        height: 844,
        safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      }),
    };
  if (specifier === "@/constants/layout") return { useIsCompactFormFactor: () => true };
  if (specifier === "@/hooks/pointer-capabilities")
    return { usePointerCapabilities: () => ({ touchScreen: true, finePointer: false }) };
  if (specifier === "@/constants/platform")
    return {
      get isWeb() {
        return fixture.isWeb;
      },
    };
  if (specifier === "@/contexts/horizontal-scroll-context")
    return { useHorizontalScrollOptional: () => null };
  if (specifier === "@/stores/panel-store")
    return {
      usePanelStore: Object.assign(
        (selector: (state: { showMobileAgentList: () => void }) => unknown) =>
          selector({ showMobileAgentList: fixture.sidebar }),
        {
          getState: () => ({ mobilePanel: { revision: 0, target: "agent" } }),
        },
      ),
    };
  if (specifier === "./provider") return { useMobilePanelsRuntime: () => runtime };
  if (specifier === "./model") return panelModel;
  if (specifier === "./gesture-intent") return intentModel;
  throw new Error(`Unexpected parent hook import ${specifier}`);
}) as {
  useOpenAgentListGesture(enabled: boolean): NativePan;
  useOpenFileExplorerGesture(options: {
    enabled: boolean;
    onOpen: () => void;
    externalDestination: boolean;
  }): NativePan;
};

function parentIntegration(side: "left" | "right", chrome = true, externalDestination = false) {
  let parent: NativePan | null = null;
  function Probe() {
    const left = parentHooks.useOpenAgentListGesture(true);
    const right = parentHooks.useOpenFileExplorerGesture({
      enabled: true,
      onOpen: fixture.destination,
      externalDestination,
    });
    parent = side === "left" ? left : right;
    return null;
  }
  const right = vi.fn();
  const node = (scope = "agent", enabled = true, mounted = chrome, visible = true) => (
    <>
      <Probe />
      {mounted && (
        <ViewSwitchGesture
          scopeKey={scope}
          enabled={enabled}
          visible={visible}
          onSwipeRight={right}
        >
          chrome
        </ViewSwitchGesture>
      )}
    </>
  );
  const view = render(node());
  const root = parent as unknown as NativePan;
  expect(root.shouldUseReanimated).toBe(true);
  const delivered: string[] = [];
  let awaiting = false;
  let active = false;
  const event = {
    translationX: side === "left" ? 80 : -80,
    velocityX: side === "left" ? 800 : -800,
    translationY: 60,
  };
  function dispatchStart() {
    active = true;
    awaiting = false;
    delivered.push("ACTIVE");
    invokePan(root, "onStart", event);
  }
  function dispatchEnd(success: boolean) {
    delivered.push(success ? "END" : "CANCELLED");
    invokePan(root, "onEnd", event, success);
    invokePan(root, "onFinalize");
  }
  // Source-bound model of Android orchestrator's awaiting END and makeActive synthesis.
  // The real compiled parent hooks/installed manager and measurement run above this native seam.
  onNativeState = (tag, state, previous) => {
    if (tag === 11 && state === 4) {
      if (chrome && ![1, 3, 5].includes(fixture.nativeState)) awaiting = true;
      else dispatchStart();
    } else if (tag === 11 && previous === 4) {
      if (active) dispatchEnd(state === 5);
      // An awaiting recognizer in END withholds completion until its blocker resolves.
    } else if (tag === 7 && [1, 3, 5].includes(state) && awaiting) {
      if (state === 5) {
        awaiting = false;
        delivered.push("CANCELLED");
      } else if (![1, 3].includes(parentState)) {
        const ended = parentState === 5;
        dispatchStart();
        if (ended) dispatchEnd(true);
      }
    }
  };
  const rootDown = (x = 0, y = 0) => {
    parentState = 2;
    invokePan(root, "onTouchesDown", touch(x, y), parentManager);
  };
  const rootMove = (x: number, y = 0) => {
    if (parentState === 2 || parentState === 4)
      invokePan(root, "onTouchesMove", touch(x, y), parentManager);
  };
  const rootUp = () => {
    const previous = parentState;
    if (previous === 4) {
      parentState = 5;
      onNativeState?.(11, 5, 4);
    } else if (previous === 2) {
      parentState = 1;
      onNativeState?.(11, 1, 2);
    }
  };
  return { root, rootDown, rootMove, rootUp, delivered, view, node, right };
}
function finish(x = 100, y = 0, success = true, translationX = x - 20) {
  // Native BEGAN at release fails without onEnd; ACTIVE can end successfully.
  if (fixture.nativeState === 4)
    invoke("onEnd", { absoluteX: x, absoluteY: y, translationX, translationY: y }, success);
  invoke("onFinalize");
}
function flushRN() {
  for (const callback of fixture.queued.splice(0)) callback();
}
function down(x = 0) {
  fixture.nativeState = 2;
  invoke("onTouchesDown", touch(x));
}
afterEach(() => {
  cleanup();
  fixture.width = 390;
  fixture.queued = [];
  chromeHosts.value = [];
  bounds.clear();
  panelMotion.value = {
    target: "agent",
    motionTarget: "agent",
    settledTarget: "agent",
    revision: 0,
    settledRevision: 0,
    pendingCommits: [],
    gesture: null,
  };
  parentState = 2;
  onNativeState = null;
  fixture.isWeb = false;
  vi.clearAllMocks();
});

test("installed state manager ignores JS activation and activates on UI", () => {
  context.__RUNTIME_KIND = 1;
  fixture.nativeState = 2;
  manager.activate();
  expect(fixture.nativeState).toBe(2);
  expect(fixture.warnings).toHaveBeenCalledOnce();
  context.__RUNTIME_KIND = 2;
  manager.activate();
  expect(fixture.nativeState).toBe(4);
  context.__RUNTIME_KIND = 1;
});

test("Babel registers every native callback and pure helper as worklets for actual RNGH routing", () => {
  render(
    <ViewSwitchGesture scopeKey="agent" onSwipeRight={vi.fn()}>
      chrome
    </ViewSwitchGesture>,
  );
  expect(fixture.pan?.shouldUseReanimated).toBe(true);
  expect(fixture.pan?.handlers.isWorklet).not.toContain(false);
  expect(fixture.pan?.config.runOnJS).not.toBe(true);
  expect(fixture.pan?.config.manualActivation).toBe(true);
  expect(fixture.pan?.config.blocksHandlers).toEqual([fixture.left, fixture.right]);
  expect((model.viewSwitchDirection as { __workletHash?: number }).__workletHash).toEqual(
    expect.any(Number),
  );
});

test.each([60, 65, 75, 100])(
  "full %s-point absolute swipe survives Android activation reset",
  (distance) => {
    const right = vi.fn(),
      left = vi.fn();
    render(
      <ViewSwitchGesture scopeKey="agent" onSwipeRight={right} onSwipeLeft={left}>
        chrome
      </ViewSwitchGesture>,
    );
    down();
    invoke("onTouchesMove", touch(20), manager);
    expect(fixture.nativeState).toBe(4);
    finish(distance, 0, true, distance - 20);
    expect(right).not.toHaveBeenCalled();
    flushRN();
    flushRN();
    expect(right).toHaveBeenCalledOnce();
    expect(left).not.toHaveBeenCalled();
  },
);

test.each([
  "vertical",
  "multitouch",
  "short",
  "failure",
  "canceled",
  "finalized",
  "background",
  "blur",
  "width",
  "scope",
  "disable",
  "unmount",
])("%s permanently cancels native switching", (kind) => {
  const right = vi.fn();
  const node = (scope = "agent", enabled = true) => (
    <ViewSwitchGesture scopeKey={scope} enabled={enabled} onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>
  );
  const view = render(node());
  down();
  invoke("onTouchesMove", touch(20), manager);
  if (kind === "vertical") invoke("onTouchesMove", touch(30, 80), manager);
  if (kind === "multitouch") invoke("onTouchesDown", touch(30, 0, 2));
  if (kind === "canceled") invoke("onTouchesCancelled");
  if (kind === "finalized") invoke("onFinalize");
  if (kind === "background") {
    fixture.listeners.change("background");
    fixture.listeners.change("active");
  }
  if (kind === "blur") {
    fixture.listeners.blur();
    fixture.listeners.focus();
  }
  if (kind === "width") {
    fixture.width = 800;
    view.rerender(node());
    fixture.width = 390;
    view.rerender(node());
  }
  if (kind === "scope") {
    view.rerender(node("other"));
    view.rerender(node());
  }
  if (kind === "disable") {
    view.rerender(node("agent", false));
    view.rerender(node());
  }
  if (kind === "unmount") view.unmount();
  finish(kind === "short" ? 30 : 100, 0, kind !== "failure");
  flushRN();
  expect(right).not.toHaveBeenCalled();
});

test.each(["vertical", "multitouch", "unsupported"])(
  "%s before activation reserves chrome until UI-thread failure at release",
  (kind) => {
    const right = vi.fn();
    render(
      <ViewSwitchGesture scopeKey="agent" onSwipeRight={right}>
        chrome
      </ViewSwitchGesture>,
    );
    down();
    invoke(
      "onTouchesMove",
      touch(
        kind === "unsupported" ? -30 : 10,
        kind === "vertical" ? 80 : 0,
        kind === "multitouch" ? 2 : 1,
      ),
      manager,
    );
    invoke("onTouchesMove", touch(100), manager);
    expect(fixture.nativeState).toBe(2);
    invoke("onTouchesUp", touch(100, 0, 0), manager);
    expect(fixture.nativeState).toBe(1);
    finish();
    flushRN();
    expect(right).not.toHaveBeenCalled();
  },
);

test.each(["scope", "width", "disable", "blur", "unmount"])(
  "queued RN commit is rejected after %s round trip",
  (kind) => {
    const right = vi.fn();
    const node = (scope = "agent", enabled = true) => (
      <ViewSwitchGesture scopeKey={scope} enabled={enabled} onSwipeRight={right}>
        chrome
      </ViewSwitchGesture>
    );
    const view = render(node());
    down();
    invoke("onTouchesMove", touch(20), manager);
    finish();
    expect(fixture.queued).toHaveLength(1);
    if (kind === "scope") {
      view.rerender(node("other"));
      view.rerender(node());
    }
    if (kind === "width") {
      fixture.width = 800;
      view.rerender(node());
      fixture.width = 390;
      view.rerender(node());
    }
    if (kind === "disable") {
      view.rerender(node("agent", false));
      view.rerender(node());
    }
    if (kind === "blur") {
      fixture.listeners.blur();
      fixture.listeners.focus();
    }
    if (kind === "unmount") view.unmount();
    flushRN();
    expect(right).not.toHaveBeenCalled();
  },
);

test("tap stays BEGAN, failure releases ownership, then fresh left swipe commits exact callback", () => {
  const left = vi.fn(),
    right = vi.fn();
  render(
    <ViewSwitchGesture scopeKey="agent" onSwipeLeft={left} onSwipeRight={right}>
      chrome
    </ViewSwitchGesture>,
  );
  down();
  invoke("onTouchesUp", touch(0, 0, 0), manager);
  expect(fixture.nativeState).toBe(1);
  finish();
  flushRN();
  expect(left).not.toHaveBeenCalled();
  expect(right).not.toHaveBeenCalled();
  down(100);
  invoke("onTouchesMove", touch(80), manager);
  finish(30, 0, true, -50);
  flushRN();
  expect(left).toHaveBeenCalledOnce();
  expect(right).not.toHaveBeenCalled();
});

test("installed native source binds terminal state guards and awaiting-UP synthesis ordering", () => {
  const core = (name: string) =>
    readFileSync(
      path.join(
        dependencyDir,
        "react-native-gesture-handler/android/src/main/java/com/swmansion/gesturehandler/core",
        name,
      ),
      "utf8",
    );
  const orchestrator = core("GestureHandlerOrchestrator.kt");
  const handler = core("GestureHandler.kt");
  expect(orchestrator).toContain("if (!handler.isAwaiting || action != MotionEvent.ACTION_MOVE)");
  expect(orchestrator).toMatch(
    /newState == GestureHandler.STATE_END[\s\S]*?otherHandler.cancel\(\)[\s\S]*?else \{[\s\S]*?tryActivate\(otherHandler\)/,
  );
  expect(orchestrator).toMatch(
    /currentState == GestureHandler.STATE_FAILED[\s\S]*?currentState == GestureHandler.STATE_CANCELLED[\s\S]*?return[\s\S]*?handler.dispatchStateChange\(GestureHandler.STATE_ACTIVE, GestureHandler.STATE_BEGAN\)/,
  );
  expect(orchestrator).toMatch(
    /currentState != GestureHandler.STATE_ACTIVE[\s\S]*?handler.dispatchStateChange\(GestureHandler.STATE_END, GestureHandler.STATE_ACTIVE\)/,
  );
  expect(handler).toContain("(state == STATE_UNDETERMINED || state == STATE_BEGAN)");
  expect(handler).toMatch(/fun end\(\)[\s\S]*?state == STATE_BEGAN \|\| state == STATE_ACTIVE/);
});

test.each([
  [80, 60],
  [15.5, 0],
])(
  "negative control: missing origin reservation permits awaiting-parent UP synthesis for %s/%s drag",
  (dx, dy) => {
    const sequence = parentIntegration("left");
    const hosts = chromeHosts.value;
    chromeHosts.value = []; // Reproduce old parent's lack of native origin exclusion.
    sequence.rootDown();
    chromeHosts.value = hosts;
    down();
    sequence.rootMove(dx, dy);
    invoke("onTouchesMove", touch(dx, dy), manager);
    expect(parentState).toBe(4);
    expect(fixture.nativeState).toBe(2);
    sequence.rootUp();
    expect(parentState).toBe(5);
    expect(sequence.delivered).toEqual([]);
    invoke("onTouchesUp", touch(dx, dy, 0), manager);
    flushRN();
    expect(sequence.delivered).toEqual(["ACTIVE", "END"]);
    expect(fixture.sidebar).toHaveBeenCalledOnce();
  },
);

test.each(["left", "right"] as const)(
  "%s opening parent rejects measured chrome origin before activation across rejected/canceled lifecycles",
  (side) => {
    const sequence = parentIntegration(side, true, true);
    expect(chromeHosts.value).toHaveLength(1);
    sequence.rootDown();
    expect(parentState).toBe(1);
    down();
    // Child-first versus parent-first MOVE cannot change the terminal parent state.
    invoke("onTouchesMove", touch(side === "left" ? 80 : -80, 60), manager);
    sequence.rootMove(side === "left" ? 80 : -80, 60);
    sequence.view.rerender(sequence.node("other", false));
    sequence.view.rerender(sequence.node("agent", true));
    sequence.view.rerender(sequence.node("agent", true, false));
    expect(chromeHosts.value).toHaveLength(0);
    sequence.rootMove(side === "left" ? 120 : -120);
    sequence.rootUp();
    flushRN();
    expect(sequence.delivered).toEqual([]);
    expect(fixture.sidebar).not.toHaveBeenCalled();
    expect(fixture.destination).not.toHaveBeenCalled();
    expect(sequence.right).not.toHaveBeenCalled();
  },
);

test.each([
  [80, 60],
  [15.5, 0],
  [-80, 0],
  [0, 80],
  [80, 0, 2],
])(
  "reserved rejected %s/%s/%s stream cannot open root panel at parent-first UP",
  (dx, dy, touches = 1) => {
    const sequence = parentIntegration("left");
    sequence.rootDown();
    down();
    sequence.rootMove(dx, dy);
    invoke("onTouchesMove", touch(dx, dy, touches), manager);
    sequence.rootUp();
    invoke("onTouchesUp", touch(dx, dy, 0), manager);
    finish(dx, dy);
    flushRN();
    expect(parentState).toBe(1);
    expect(sequence.delivered).toEqual([]);
    expect(fixture.sidebar).not.toHaveBeenCalled();
    expect(sequence.right).not.toHaveBeenCalled();
  },
);

test.each(["left", "right"] as const)(
  "%s opening outside chrome retains the real parent's semantic commit",
  (side) => {
    const sequence = parentIntegration(side, false, true);
    sequence.rootDown(0, 100);
    sequence.rootMove(side === "left" ? 80 : -80, 100);
    expect(parentState).toBe(4);
    sequence.rootUp();
    flushRN();
    expect(sequence.delivered).toEqual(["ACTIVE", "END"]);
    expect(side === "left" ? fixture.sidebar : fixture.destination).toHaveBeenCalledOnce();
  },
);

test("right opening outside chrome drags the drawer and commits Explorer", () => {
  const sequence = parentIntegration("right", false);
  sequence.rootDown(380, 100);
  sequence.rootMove(300, 100);
  invokePan(sequence.root, "onUpdate", { translationX: -80 });
  expect(runtime.updateGesture).toHaveBeenCalledExactlyOnceWith(0, 80 / 390);
  sequence.rootUp();
  flushRN();
  expect(panelMotion.value.motionTarget).toBe("file-explorer");
  expect(fixture.destination).toHaveBeenCalledOnce();
  expect(fixture.sidebar).not.toHaveBeenCalled();
});

test("UI measurement reads current bounds at DOWN", () => {
  const sequence = parentIntegration("left");
  const host = chromeHosts.value[0];
  bounds.set(host.ref(), { x: 0, y: 100, pageX: 0, pageY: 100, width: 390, height: 44 });
  sequence.rootDown(20, 20);
  expect(parentState).toBe(2);
  sequence.rootMove(100, 20);
  expect(parentState).toBe(4);
});

test("web skips native chrome origin exclusion and retains its existing edge policy", () => {
  fixture.isWeb = true;
  const sequence = parentIntegration("left");
  sequence.rootDown(20, 20);
  expect(parentState).toBe(2);
  sequence.rootMove(100, 20);
  expect(parentState).toBe(4);
});

test("visible disabled chrome stays reserved; hidden retained positive geometry permits Agent sidebar opening", () => {
  const sequence = parentIntegration("left");
  const originalHost = chromeHosts.value[0];
  sequence.view.rerender(sequence.node("desktop", false, true, true));
  expect(chromeHosts.value).toHaveLength(1);
  expect(fixture.pan?.config.enabled).toBe(false);
  sequence.rootDown(20, 20);
  expect(parentState).toBe(1);
  invokePan(sequence.root, "onFinalize");
  sequence.view.rerender(sequence.node("desktop", false, true, false));
  expect(chromeHosts.value).toHaveLength(0);
  expect(bounds.get(originalHost.ref())?.height).toBe(44); // Opacity hiding retains positive layout.
  fixture.nativeState = 1; // Disabled native chrome is terminal, not an active external blocker.
  sequence.rootDown(20, 20);
  expect(parentState).toBe(2);
  sequence.rootMove(100, 20);
  expect(parentState).toBe(4);
  sequence.rootUp();
  flushRN();
  expect(fixture.sidebar).toHaveBeenCalledOnce();
  expect(sequence.right).not.toHaveBeenCalled();
});

test.each(["in-flight", "queued"])(
  "visibility hide/show round trip rejects %s switch without reviving obsolete registration",
  (timing) => {
    const right = vi.fn();
    const node = (visible = true, scope = "desktop") => (
      <ViewSwitchGesture visible={visible} scopeKey={scope} onSwipeRight={right}>
        header
      </ViewSwitchGesture>
    );
    const view = render(node());
    const owner = chromeHosts.value[0].owner;
    down();
    invoke("onTouchesMove", touch(20), manager);
    if (timing === "queued") finish();
    view.rerender(node(false));
    expect(chromeHosts.value).toHaveLength(0);
    view.rerender(node(false, "replacement"));
    flushRN();
    expect(chromeHosts.value).toHaveLength(0);
    view.rerender(node(true, "replacement"));
    expect(chromeHosts.value).toHaveLength(1);
    expect(chromeHosts.value[0].owner).toBe(owner);
    if (timing === "in-flight") finish();
    flushRN();
    expect(right).not.toHaveBeenCalled();
    view.unmount();
    flushRN();
    expect(chromeHosts.value).toHaveLength(0);
  },
);

test("multiple hidden headers do not reserve; removing one independent host preserves another visible disabled owner", () => {
  const node = (showFirst: boolean, showSecond: boolean, firstMounted = true) => (
    <>
      {firstMounted && (
        <ViewSwitchGesture visible={showFirst} enabled={false} scopeKey="first">
          first
        </ViewSwitchGesture>
      )}
      <ViewSwitchGesture visible={showSecond} enabled={false} scopeKey="second">
        second
      </ViewSwitchGesture>
    </>
  );
  const view = render(node(false, false));
  expect(chromeHosts.value).toHaveLength(0);
  expect(bounds.size).toBe(2);
  view.rerender(node(true, true));
  expect(chromeHosts.value).toHaveLength(2);
  const second = chromeHosts.value[1];
  view.rerender(node(false, true));
  expect(chromeHosts.value).toEqual([second]);
  view.rerender(node(false, true, false));
  expect(chromeHosts.value).toEqual([second]);
  view.rerender(node(false, false, false));
  expect(chromeHosts.value).toHaveLength(0);
});

test("caller visibility follows the opacity-owning session flag independently of enabled and Back eligibility", () => {
  const viewer = readFileSync(
    path.resolve(featureDir, "../features/remote-desktop/whole-desktop/viewer.native.tsx"),
    "utf8",
  );
  const host = readFileSync(
    path.resolve(featureDir, "../features/remote-desktop/whole-desktop/session-host.native.tsx"),
    "utf8",
  );
  expect(host).toContain("active={session.visible}");
  expect(host).toContain("hidden: { opacity: 0 }");
  expect(viewer).toMatch(
    /<ViewSwitchGesture\s+style=\{\[nativeStyles.header, fullscreenActive && nativeStyles.hidden\]\}\s+visible=\{active && !fullscreenActive\}/,
  );
  expect(viewer).toMatch(
    /enabled=\{\s*active &&\s*foreground &&\s*!fullscreenActive &&\s*Boolean\(onBack\) &&\s*backLabel === "Return to Agent"/,
  );
});

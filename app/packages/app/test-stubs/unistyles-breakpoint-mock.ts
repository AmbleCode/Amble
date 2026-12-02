import { createElement } from "react";

// Many browser tests mock `react-native-unistyles` with their own themed StyleSheet. The app's
// control geometry returns breakpoint values ({ xs, md }) that Unistyles resolves at runtime; a
// hand-written mock passes them through unchanged and RN-web drops them (a button collapses to
// its text height). The vitest config wraps those mock factories with this resolver so the
// breakpoint tracks the window width the test set with `page.viewport`.

const BREAKPOINTS: [string, number][] = [
  ["xl", 1200],
  ["lg", 992],
  ["md", 600],
  ["sm", 576],
  ["xs", 0],
];
const NAMES = new Set(BREAKPOINTS.map(([name]) => name));

function isBreakpointValue(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((key) => NAMES.has(key));
}

function resolveBreakpoint(value: Record<string, unknown>): unknown {
  const width = typeof window === "undefined" ? 0 : window.innerWidth;
  for (const [name, minWidth] of BREAKPOINTS) {
    if (width >= minWidth && name in value) return value[name];
  }
  return undefined;
}

function resolveStyle(style: unknown): unknown {
  if (typeof style === "function") {
    return (...args: unknown[]) => resolveStyle((style as (...a: unknown[]) => unknown)(...args));
  }
  if (Array.isArray(style)) return style.map(resolveStyle);
  if (typeof style !== "object" || style === null) return style;
  return Object.fromEntries(
    Object.entries(style).map(([key, value]) => [
      key,
      isBreakpointValue(value) ? resolveBreakpoint(value) : resolveStyle(value),
    ]),
  );
}

export function resolveStyleSheet<T extends object>(sheet: T): T {
  return new Proxy(sheet, {
    get: (target, key, receiver) => resolveStyle(Reflect.get(target, key, receiver)),
  });
}

function currentRuntime(extra?: object) {
  const width = typeof window === "undefined" ? 0 : window.innerWidth;
  const breakpoint = BREAKPOINTS.find(([, minWidth]) => width >= minWidth)?.[0];
  return { breakpoint, screen: { width, height: 0 }, ...extra };
}

const ABSOLUTE_FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

type Mapper = (theme: unknown, rt?: unknown) => unknown;

// Real Unistyles hands `rt` (the runtime) as the second argument of `withUnistyles` callbacks and
// returns it from `useUnistyles()`. Hand-written mocks usually drop it, so `resolveDensity(rt, ...)`
// read `undefined.breakpoint`. Supply a runtime when the mock has none; a mock that passes its own
// `rt` (even an empty one) keeps its choice.
function withRuntimeArgument<M extends object>(mocked: M): M {
  const anyMocked = mocked as Record<string, unknown>;
  const result: Record<string, unknown> = { ...anyMocked };
  const useUnistyles = anyMocked.useUnistyles as (() => { rt?: object }) | undefined;
  if (typeof useUnistyles === "function") {
    result.useUnistyles = () => {
      const value = useUnistyles();
      return { ...value, rt: value?.rt ?? currentRuntime() };
    };
  }
  const withUnistyles = anyMocked.withUnistyles as
    | ((component: unknown, mapping?: Mapper) => (props: Record<string, unknown>) => unknown)
    | undefined;
  if (typeof withUnistyles === "function") {
    result.withUnistyles = (component: unknown, mapping?: Mapper) => {
      const Wrapped = withUnistyles(
        component,
        mapping && ((theme, rt) => mapping(theme, rt ?? currentRuntime())),
      ) as never;
      return (props: Record<string, unknown>) => {
        const uniProps = props.uniProps as Mapper | undefined;
        return createElement(
          Wrapped,
          uniProps
            ? {
                ...props,
                uniProps: (theme: unknown, rt?: unknown) => uniProps(theme, rt ?? currentRuntime()),
              }
            : props,
        );
      };
    };
  }
  return result as M;
}

export function withBreakpointResolution<
  M extends { StyleSheet?: { create?: (...args: never[]) => unknown } },
>(mocked: M): M {
  mocked = withRuntimeArgument(mocked);
  const sheet = mocked.StyleSheet;
  if (!sheet?.create) return mocked;
  const create = sheet.create as (...args: unknown[]) => object;
  return {
    ...mocked,
    StyleSheet: {
      // Real Unistyles re-exports these from React Native. A hand-written mock that omits them
      // leaves `...StyleSheet.absoluteFill` empty, so overlays and popovers are not positioned.
      absoluteFillObject: ABSOLUTE_FILL,
      absoluteFill: ABSOLUTE_FILL,
      hairlineWidth: 1,
      ...sheet,
      create: (...args: unknown[]) => resolveStyleSheet(create(...args)),
    },
  };
}

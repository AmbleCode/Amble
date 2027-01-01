// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeyboardTargetShiftContext } from "./context";

const harness = vi.hoisted(() => ({
  values: [] as Array<{ __getValue(): number; setValue(value: number): void }>,
  styles: [] as unknown[],
}));

vi.mock("react-native", async () => {
  const ReactModule = await import("react");

  class FakeValue {
    private current: number;

    constructor(value: number) {
      this.current = value;
      harness.values.push(this);
    }

    __getValue(): number {
      return this.current;
    }

    setValue(value: number): void {
      this.current = value;
    }
  }

  const read = (value: unknown): number =>
    typeof value === "number" ? value : (value as { __getValue(): number }).__getValue();

  class FakeOperation {
    constructor(
      private readonly inputs: unknown[],
      private readonly compute: (...values: number[]) => number,
    ) {}

    __getValue(): number {
      return this.compute(...this.inputs.map(read));
    }

    interpolate(config: {
      inputRange: [number, number];
      outputRange: [number, number];
      extrapolate?: "extend" | "clamp";
      extrapolateLeft?: "extend" | "clamp";
      extrapolateRight?: "extend" | "clamp";
    }) {
      return new FakeOperation([this], (value) => {
        const [inputStart, inputEnd] = config.inputRange;
        const [outputStart, outputEnd] = config.outputRange;
        const slope = (outputEnd - outputStart) / (inputEnd - inputStart);
        if (value <= inputStart) {
          const left = config.extrapolateLeft ?? config.extrapolate ?? "extend";
          return left === "clamp" ? outputStart : outputStart + (value - inputStart) * slope;
        }
        if (value >= inputEnd) {
          const right = config.extrapolateRight ?? config.extrapolate ?? "extend";
          return right === "clamp" ? outputEnd : outputEnd + (value - inputEnd) * slope;
        }
        return outputStart + (value - inputStart) * slope;
      });
    }
  }

  const View = ReactModule.forwardRef(
    (props: { children?: React.ReactNode; style?: unknown }, ref: React.Ref<HTMLDivElement>) => {
      harness.styles.push(props.style);
      return ReactModule.createElement("div", { ref }, props.children);
    },
  );

  return {
    View,
    StyleSheet: {
      flatten: (style: unknown) =>
        Object.assign({}, ...[style].flat(Number.POSITIVE_INFINITY).filter(Boolean)),
    },
    useAnimatedValue: (initialValue: number) => {
      const ref = ReactModule.useRef<FakeValue | null>(null);
      if (ref.current === null) ref.current = new FakeValue(initialValue);
      return ref.current;
    },
    Animated: {
      add: (a: unknown, b: unknown) => new FakeOperation([a, b], (x, y) => x + y),
      multiply: (a: unknown, b: unknown) => new FakeOperation([a, b], (x, y) => x * y),
      createAnimatedComponent: (Component: React.ComponentType<Record<string, unknown>>) =>
        ReactModule.forwardRef(
          (props: Record<string, unknown>, _ref: React.ForwardedRef<unknown>) =>
            ReactModule.createElement(Component, props),
        ),
    },
  };
});

vi.mock("react-native-keyboard-controller", () => ({
  useKeyboardAnimation: () => ({ height: 0, progress: 0 }),
}));

import { KeyboardTranslateView } from "./translate.ios";

let container: HTMLDivElement;
let root: Root;
let frames: FrameRequestCallback[];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  frames = [];
  harness.values.length = 0;
  harness.styles.length = 0;
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    }),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function renderAtShift(shift: number) {
  root.render(
    <KeyboardTargetShiftContext.Provider value={shift}>
      <KeyboardTranslateView keyboardGap={16}>
        <span>composer</span>
      </KeyboardTranslateView>
    </KeyboardTargetShiftContext.Provider>,
  );
}

function flushAnimationFrames() {
  const pending = frames.splice(0);
  act(() => {
    for (const frame of pending) frame(0);
  });
}

describe("KeyboardTranslateView on iOS", () => {
  it("pushes the driver transform again when a keyboard boundary settles the resting lift", () => {
    act(() => renderAtShift(300));
    flushAnimationFrames();
    const before = harness.values.map((value) => value.__getValue());

    // Send blurs the keyboard and clears the composer in one interaction. React commits
    // the cleared composer before the hide boundary reaches it with the old resting lift;
    // the native keyboard values have already settled, so the driver needs a new update.
    act(() => renderAtShift(0));
    flushAnimationFrames();

    const after = harness.values.map((value) => value.__getValue());
    expect(after.some((value, index) => value !== before[index])).toBe(true);
    expect(harness.styles.length).toBeGreaterThan(0);
  });
});

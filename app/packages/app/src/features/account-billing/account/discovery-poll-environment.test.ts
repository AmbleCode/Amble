import { afterEach, expect, test, vi } from "vitest";
import { createDiscoveryPollEnvironment } from "./discovery-poll-environment";

const native = vi.hoisted(() => ({
  currentState: "active",
  listen: vi.fn(),
}));
vi.mock("react-native", () => ({
  AppState: {
    get currentState() {
      return native.currentState;
    },
    addEventListener: native.listen,
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  native.currentState = "active";
});

test("native wake subscription refreshes on resume and disposes without cancelling jobs", () => {
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("document", undefined);
  let change!: (state: string) => void;
  const remove = vi.fn();
  native.listen.mockImplementation((_event, callback) => {
    change = callback;
    return { remove };
  });
  const environment = createDiscoveryPollEnvironment();
  const wake = vi.fn();
  const stop = environment.subscribeWake(wake);
  change("active");
  expect(wake).not.toHaveBeenCalled();
  native.currentState = "background";
  change("background");
  expect(environment.isForeground()).toBe(false);
  native.currentState = "active";
  change("active");
  expect(environment.isForeground()).toBe(true);
  expect(wake).toHaveBeenCalledOnce();
  stop();
  expect(remove).toHaveBeenCalledOnce();
});

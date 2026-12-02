import "@/i18n/test-locales";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAndroidLibraryExitConfirmation } from "./android-library-exit";
import { i18n } from "@/i18n/i18next";

const native = vi.hoisted(() => ({
  platform: { OS: "android" },
  appState: { currentState: "active" },
  pathname: "/open-project",
  focused: true,
  canGoBack: false,
  listeners: [] as (() => boolean)[],
  alert: vi.fn(),
  exit: vi.fn(),
  locale: "en",
}));
const navigation = {
  isFocused: () => native.focused,
  canGoBack: () => native.canGoBack,
};
vi.mock("expo-router", () => ({
  usePathname: () => native.pathname,
  useNavigation: () => navigation,
  useFocusEffect: (callback: () => (() => void) | undefined) => {
    disposeFocus = callback();
  },
}));
vi.mock("react-native", () => ({
  Platform: native.platform,
  AppState: native.appState,
  Alert: { alert: native.alert },
  BackHandler: {
    exitApp: native.exit,
    addEventListener: (_event: string, listener: () => boolean) => {
      native.listeners.push(listener);
      return {
        remove: () => {
          native.listeners = native.listeners.filter((item) => item !== listener);
        },
      };
    },
  },
}));
let disposeFocus: (() => void) | undefined;
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCallback: (callback: unknown) => callback,
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTranslation: () => ({ t: i18n.getFixedT(native.locale) }),
}));
function cleanup() {
  disposeFocus?.();
  disposeFocus = undefined;
}
function renderHook(hook: () => void) {
  hook();
  return {
    unmount: cleanup,
    rerender: () => {
      cleanup();
      hook();
    },
  };
}
function back() {
  return native.listeners.toReversed().some((listener) => listener());
}
function button(text: string) {
  return native.alert.mock.calls.at(-1)![2].find((item: { text: string }) => item.text === text);
}
beforeEach(() => {
  native.platform.OS = "android";
  native.pathname = "/open-project";
  native.focused = true;
  native.canGoBack = false;
  native.appState.currentState = "active";
  native.listeners = [];
  native.locale = "en";
  vi.clearAllMocks();
});
afterEach(cleanup);
it("confirms root Library exit, suppresses duplicate Back, and Cancel stays", () => {
  renderHook(useAndroidLibraryExitConfirmation);
  expect(back()).toBe(true);
  expect(back()).toBe(true);
  expect(native.alert).toHaveBeenCalledTimes(1);
  button("Cancel").onPress();
  expect(native.exit).not.toHaveBeenCalled();
  expect(back()).toBe(true);
  expect(native.alert).toHaveBeenCalledTimes(2);
  button("Exit").onPress();
  button("Exit").onPress();
  expect(native.exit).toHaveBeenCalledTimes(1);
});
it.each(["ios", "web"])("never subscribes on %s", (platform) => {
  native.platform.OS = platform;
  renderHook(useAndroidLibraryExitConfirmation);
  expect(native.listeners).toHaveLength(0);
});
it.each(["/", "/viewer", "/h/host/workspace", "/settings", "/activity"])(
  "does not guard %s",
  (path) => {
    native.pathname = path;
    renderHook(useAndroidLibraryExitConfirmation);
    expect(back()).toBe(false);
    expect(native.alert).not.toHaveBeenCalled();
  },
);
it("lets child navigation handle Back and checks focus/foreground at delivery", () => {
  renderHook(useAndroidLibraryExitConfirmation);
  native.canGoBack = true;
  expect(back()).toBe(false);
  native.canGoBack = false;
  native.focused = false;
  expect(back()).toBe(false);
  native.focused = true;
  native.appState.currentState = "background";
  expect(back()).toBe(false);
  expect(native.alert).not.toHaveBeenCalled();
});
it("offers Back to a newly opened sheet first", () => {
  renderHook(useAndroidLibraryExitConfirmation);
  const dismiss = vi.fn(() => true);
  native.listeners.push(dismiss);
  expect(back()).toBe(true);
  expect(dismiss).toHaveBeenCalledOnce();
  expect(native.alert).not.toHaveBeenCalled();
  native.listeners.pop();
  expect(back()).toBe(true);
});
it("native dismissal permits a fresh confirmation", () => {
  renderHook(useAndroidLibraryExitConfirmation);
  back();
  native.alert.mock.calls[0][3].onDismiss();
  back();
  expect(native.alert).toHaveBeenCalledTimes(2);
});
it("removes the listener and invalidates an outstanding Exit on disposal", () => {
  const view = renderHook(useAndroidLibraryExitConfirmation);
  back();
  const exit = button("Exit");
  view.unmount();
  expect(native.listeners).toHaveLength(0);
  exit.onPress();
  expect(native.exit).not.toHaveBeenCalled();
});
it("a pending Exit cannot close a newly focused child or backgrounded app", () => {
  renderHook(useAndroidLibraryExitConfirmation);
  back();
  native.canGoBack = true;
  button("Exit").onPress();
  expect(native.exit).not.toHaveBeenCalled();
});
it("path changes dispose the retained Library listener", () => {
  const view = renderHook(useAndroidLibraryExitConfirmation);
  back();
  const exit = button("Exit");
  native.pathname = "/viewer";
  view.rerender();
  expect(native.listeners).toHaveLength(0);
  exit.onPress();
  expect(native.exit).not.toHaveBeenCalled();
});
it("guards only explicitly enabled idle viewer home and revokes a pending Exit immediately", () => {
  native.pathname = "/viewer";
  let idle = false;
  const isHome = () => idle;
  const view = renderHook(() =>
    useAndroidLibraryExitConfirmation({ enabled: true, homePath: "/viewer", isHome }),
  );
  expect(back()).toBe(false);
  idle = true;
  expect(back()).toBe(true);
  const exit = button("Exit");
  idle = false;
  exit.onPress();
  expect(native.exit).not.toHaveBeenCalled();
  expect(back()).toBe(false);
  view.unmount();
  renderHook(() =>
    useAndroidLibraryExitConfirmation({ enabled: false, homePath: "/viewer", isHome }),
  );
  expect(native.listeners).toHaveLength(0);
});
it("explicit viewer scope never guards a different route or nested history", () => {
  renderHook(() => useAndroidLibraryExitConfirmation({ homePath: "/viewer" }));
  expect(back()).toBe(false);
  cleanup();
  native.pathname = "/viewer";
  native.canGoBack = true;
  renderHook(() => useAndroidLibraryExitConfirmation({ homePath: "/viewer" }));
  expect(back()).toBe(false);
});
it("disabling viewer home removes its listener and permanently invalidates its dialog", () => {
  native.pathname = "/viewer";
  let enabled = true;
  const view = renderHook(() =>
    useAndroidLibraryExitConfirmation({ enabled, homePath: "/viewer" }),
  );
  back();
  const staleExit = button("Exit");
  enabled = false;
  view.rerender();
  expect(native.listeners).toHaveLength(0);
  enabled = true;
  view.rerender();
  staleExit.onPress();
  expect(native.exit).not.toHaveBeenCalled();
  expect(back()).toBe(true);
});

it("uses the selected locale after switching and invalidates the earlier confirmation", () => {
  const view = renderHook(useAndroidLibraryExitConfirmation);
  back();
  const staleExit = button("Exit");
  native.locale = "es";
  view.rerender();
  staleExit.onPress();
  expect(native.exit).not.toHaveBeenCalled();
  expect(back()).toBe(true);
  expect(native.alert).toHaveBeenLastCalledWith(
    "¿Salir de Amble?",
    "Puedes retomar tu trabajo cuando vuelvas a abrir Amble.",
    expect.arrayContaining([
      expect.objectContaining({ text: "Cancelar", style: "cancel" }),
      expect.objectContaining({ text: "Salir" }),
    ]),
    expect.objectContaining({ cancelable: true }),
  );
  button("Cancelar").onPress();
  expect(native.exit).not.toHaveBeenCalled();
  back();
  button("Salir").onPress();
  expect(native.exit).toHaveBeenCalledOnce();
});

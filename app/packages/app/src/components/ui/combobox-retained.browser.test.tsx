import React, { act, useCallback, useRef, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { View } from "react-native";
import { SafeAreaInsetsContext, SafeAreaFrameContext } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { Combobox } from "./combobox";

// The shared native-only alias renders no modal; exercise the installed web sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

// The browser project has no registered Unistyles theme; give the real Combobox the shipped light theme.
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const { lightTheme } = await import("@/styles/theme");
  return {
    ...original,
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "xs", themeName: "light" } }),
  };
});

vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => true,
}));

const frameStyle = { flex: 1 };
const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const frame = { x: 0, y: 0, width: 390, height: 844 };
const options = [{ id: "one", label: "First model" }];

function Picker() {
  const anchorRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <View ref={anchorRef}>
        <button type="button" onClick={show}>
          Choose model
        </button>
      </View>
      <Combobox
        anchorRef={anchorRef}
        options={options}
        value="one"
        onSelect={close}
        open={open}
        onOpenChange={setOpen}
        searchable={false}
        title="Models"
      />
    </>
  );
}

test("a compact picker reopens after its retained panel hides an open sheet", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 844);
  const container = document.createElement("div");
  container.style.cssText = "height:844px;width:390px;display:flex";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const render = (active: boolean) =>
    act(() =>
      root.render(
        <SafeAreaInsetsContext.Provider value={insets}>
          <SafeAreaFrameContext.Provider value={frame}>
            <GestureHandlerRootView style={frameStyle}>
              <BottomSheetModalProvider>
                <ReducedMotionConfig mode={ReduceMotion.Always} />
                <RetainedPanelActivity active={active}>
                  <Picker />
                </RetainedPanelActivity>
              </BottomSheetModalProvider>
            </GestureHandlerRootView>
          </SafeAreaFrameContext.Provider>
        </SafeAreaInsetsContext.Provider>,
      ),
    );
  try {
    render(true);
    await page.getByRole("button", { name: "Choose model" }).click();
    await expect.element(page.getByText("First model", { exact: true })).toBeVisible();
    render(false);
    await expect.element(page.getByText("First model", { exact: true })).not.toBeInTheDocument();
    render(true);
    await expect.element(page.getByText("First model", { exact: true })).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Choose model" }).click();
    await expect.element(page.getByText("First model", { exact: true })).toBeVisible();
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { View } from "react-native";
import { page } from "vitest/browser";
import { StyleSheet, UnistylesRuntime, withUnistyles } from "react-native-unistyles";
import { expect, it, vi } from "vitest";
import { REGISTERED_THEMES } from "@/styles/theme";
import { AdaptiveTextInput } from "./adaptive-text-input";

// The shared test alias stubs Unistyles, which hides how it applies styles on web. Use the shipped
// library here. Services load first to match its circular runtime initialization order. The mock
// names the module with `import()` so the config's breakpoint wrapper, which copies style objects
// and drops the metadata Unistyles puts on them, leaves this one alone.
vi.mock(import("react-native-unistyles"), async () => {
  // @ts-expect-error Unistyles does not attach declarations to its internal ESM paths.
  await import("../../../../node_modules/react-native-unistyles/lib/module/web/services.js");
  const web = await import(
    // @ts-expect-error Unistyles does not attach declarations to its internal ESM paths.
    "../../../../node_modules/react-native-unistyles/lib/module/web/index.js"
  );
  const wrapper = await import(
    // @ts-expect-error Unistyles does not attach declarations to its internal ESM paths.
    "../../../../node_modules/react-native-unistyles/lib/module/core/withUnistyles/withUnistyles.js"
  );
  const { REGISTERED_THEMES: themes } = await import("@/styles/theme");
  web.StyleSheet.configure({ themes, settings: { initialTheme: "dark" } });
  return {
    StyleSheet: web.StyleSheet,
    UnistylesRuntime: web.UnistylesRuntime,
    withUnistyles: wrapper.withUnistyles,
  };
});

const styles = StyleSheet.create((theme) => ({
  sheet: { padding: 16, backgroundColor: theme.colors.surface0 },
  field: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
}));

const WrappedAgain = withUnistyles(AdaptiveTextInput);

const colors = new Map<string, string[]>();

async function renderField(Field: typeof AdaptiveTextInput, shot: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  container.style.width = "420px";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <View style={styles.sheet}>
        <Field placeholder="e.g. openai/gpt-5" style={styles.field} />
      </View>,
    ),
  );
  await page.screenshot({
    path: `../../../.vitest-screenshots/text-field-${shot}.png`,
    element: container,
  });
  const input = container.querySelector("input")!;
  const computed = getComputedStyle(input);
  const chrome = { paddingLeft: computed.paddingLeft, borderTopWidth: computed.borderTopWidth };
  colors.set(shot, [computed.backgroundColor, computed.borderTopColor]);
  act(() => root.unmount());
  container.remove();
  return chrome;
}

it("draws the caller's box on the field", async () => {
  expect(await renderField(AdaptiveTextInput, "direct")).toEqual({
    paddingLeft: "16px",
    borderTopWidth: "1px",
  });
});

it("loses the box when wrapped a second time, so callers must not wrap it", async () => {
  expect(await renderField(WrappedAgain as typeof AdaptiveTextInput, "wrapped")).toEqual({
    paddingLeft: "0px",
    borderTopWidth: "0px",
  });
});

it("keeps the box on the field in every theme", async () => {
  for (const name of Object.keys(REGISTERED_THEMES)) {
    UnistylesRuntime.setTheme(name as "dark");
    expect(await renderField(AdaptiveTextInput, name)).toEqual({
      paddingLeft: "16px",
      borderTopWidth: "1px",
    });
  }
  console.log(JSON.stringify([...colors]));
});

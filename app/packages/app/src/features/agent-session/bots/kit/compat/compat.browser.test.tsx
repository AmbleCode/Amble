// A screen written the way shared Bots screens are (class names, the component library's form
// controls, `Stack.Screen` options, the platform menu and picker, the tab bar), rendered on web
// through the compatibility layer in light and dark.
import React, { act, useCallback, useState } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import { botsColor } from "../tokens";
import { Text, View, Pressable, Alert } from "./react-native";
import { Button } from "./heroui/button";
import { TextField } from "./heroui/text-field";
import { Label } from "./heroui/label";
import { Input } from "./heroui/input";
import { FieldError } from "./heroui/field-error";
import MenuView from "./expo-ui/community/menu";
import Picker from "./expo-ui/community/picker";
import { router, sharedNavigation, SharedScreen, Stack, useLocalSearchParams } from "./expo-router";
import { NativeTabs } from "./expo-router/native-tabs";
import { SharedScreenTheme, useCSSVariable, useUniwind } from "./uniwind";
import { IconPlus } from "./icons";
import { tv } from "./variants";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const confirm = vi.hoisted(() => ({ answer: true, calls: [] as unknown[] }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    UnistylesRuntime: { ...original.UnistylesRuntime, getTheme: () => theme() },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => {
  const translation = { t: (key: string) => key };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (input: unknown) => {
    confirm.calls.push(input);
    return confirm.answer;
  },
}));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  sharedNavigation.reset();
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode, mode: "light" | "dark" = "light", width = 1024) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = mode;
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        {node}
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

function computed(color: string): string {
  const probe = document.createElement("div");
  probe.style.color = color;
  document.body.append(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();
  return value;
}

function byTestId(id: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!found) throw new Error(`no element ${id}`);
  return found;
}

const badge = tv({
  base: "rounded-full px-2 py-0.5",
  variants: { tone: { quiet: "bg-fill", alert: "bg-danger/10" } },
  defaultVariants: { tone: "quiet" },
});

const events = vi.hoisted(() => ({ added: 0, picked: [] as string[], weekday: [] as unknown[] }));

const HEADER_ITEMS = () => [
  { type: "button" as const, label: "Add rule", icon: IconPlus, onPress: () => events.added++ },
];
const OPTIONS = { title: "Routines", unstable_headerRightItems: HEADER_ITEMS };
const MENU_ACTIONS = [
  {
    id: "behaviour",
    title: "What a Bot does with it",
    displayInline: true,
    subactions: [
      { id: "ask", title: "Ask first", state: "on" as const },
      { id: "allow", title: "Allow" },
    ],
  },
  { id: "remove", title: "Remove rule", attributes: { destructive: true } },
];

/** A screen in the shared sources' own style. */
function SampleScreen() {
  const { botId } = useLocalSearchParams<{ botId?: string }>();
  const muted = useCSSVariable("--color-muted");
  const { theme } = useUniwind();
  const [name, setName] = useState("");
  const [weekday, setWeekday] = useState(1);
  const changeWeekday = useCallback((value: string | number) => {
    events.weekday.push(value);
    setWeekday(Number(value));
  }, []);
  const pick = useCallback(({ nativeEvent }: { nativeEvent: { event: string } }) => {
    events.picked.push(nativeEvent.event);
  }, []);
  const open = useCallback(
    () => router.push({ pathname: "/routine", params: { routineId: "r1" } }),
    [],
  );
  const ask = useCallback(
    () =>
      Alert.alert("Remove this routine?", "It stops running.", [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => events.picked.push("removed") },
      ]),
    [],
  );
  return (
    <View testID="ground" className="flex-1 gap-4 bg-background px-4 pt-6">
      <Stack.Screen options={OPTIONS} />
      <Text testID="muted" className="text-sm text-muted">
        {`For ${botId ?? "every Bot"} in ${theme}`}
      </Text>
      <Text testID="variable">{muted}</Text>
      <View testID="card" className="rounded-lg border border-border bg-surface p-4">
        <Text testID="badge" className={badge({ tone: "alert" })}>
          Needs you
        </Text>
      </View>
      <TextField isRequired isInvalid={name.length > 0 && name.length < 3}>
        <Label>Name</Label>
        <Input
          testID="name"
          placeholder="Weekly pricing check"
          value={name}
          onChangeText={setName}
        />
        <FieldError>Use at least three letters</FieldError>
      </TextField>
      <Picker selectedValue={weekday} onValueChange={changeWeekday} accessibilityLabel="Weekday">
        <Picker.Item label="Monday" value={1} />
        <Picker.Item label="Tuesday" value={2} />
      </Picker>
      <MenuView title="Rule" actions={MENU_ACTIONS} onPressAction={pick} testID="rule-menu">
        <Text>Computer rule</Text>
      </MenuView>
      <Pressable
        testID="pressable"
        className="rounded-md bg-surface p-3 active:bg-fill"
        onPress={open}
      >
        <Text>Open routine</Text>
      </Pressable>
      <Button variant="danger" onPress={ask}>
        <Button.Label>Remove</Button.Label>
      </Button>
      <NativeTabs>
        <NativeTabs.Trigger name="(conversations)" accessibilityLabel="Chats">
          <NativeTabs.Trigger.Label hidden>Chats</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(bots)" accessibilityLabel="Bots">
          <NativeTabs.Trigger.Label hidden>Bots</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(account)" accessibilityLabel="Account">
          <NativeTabs.Trigger.Label hidden>Account</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </View>
  );
}

const LOCATION = { view: "routines" as const, params: { botId: "writer" } };

function Host() {
  return (
    <SharedScreenTheme>
      <SharedScreen location={LOCATION}>
        <SampleScreen />
      </SharedScreen>
    </SharedScreenTheme>
  );
}

describe("a shared screen through the compatibility layer", () => {
  for (const mode of ["light", "dark"] as const) {
    it(`draws its classes on the Bots roles in ${mode}`, async () => {
      const theme = mode === "dark" ? darkTheme : lightTheme;
      await mount(<Host />, mode);
      expect(getComputedStyle(byTestId("ground")).backgroundColor).toBe(
        computed(botsColor(theme, "background")),
      );
      expect(getComputedStyle(byTestId("card")).backgroundColor).toBe(
        computed(botsColor(theme, "card")),
      );
      const muted = byTestId("muted");
      expect(getComputedStyle(muted).color).toBe(computed(botsColor(theme, "muted-foreground")));
      expect(getComputedStyle(muted).fontSize).toBe(`${theme.fontSize.base}px`);
      expect(muted.textContent).toBe(`For writer in ${mode}`);
      expect(byTestId("variable").textContent).toBe(botsColor(theme, "muted-foreground"));
      expect(getComputedStyle(byTestId("badge")).borderTopLeftRadius).toBe(
        `${theme.borderRadius.full}px`,
      );
      await expect
        .element(page.getByRole("header", { name: "Routines" }).or(page.getByText("Routines")))
        .toBeVisible();
    });
  }

  it("draws the screen's header options and its buttons", async () => {
    events.added = 0;
    await mount(<Host />);
    await expect.element(page.getByText("Routines", { exact: true })).toBeVisible();
    expect(page.getByRole("button", { name: "Back" }).query()).toBeNull();
    await page.getByRole("button", { name: "Add rule" }).click();
    expect(events.added).toBe(1);
  });

  it("navigates on a press and marks the open tab", async () => {
    await mount(<Host />);
    await expect
      .element(page.getByRole("tab", { name: "Bots" }))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(page.getByRole("tab", { name: "Account" }))
      .toHaveAttribute("aria-disabled", "true");
    await page.getByTestId("pressable").click();
    expect(sharedNavigation.getState().stack.at(-1)).toEqual({
      view: "routine",
      params: { routineId: "r1" },
    });
  });

  it("answers fields, pickers and menus as the person sets them", async () => {
    events.picked = [];
    events.weekday = [];
    await mount(<Host />);
    expect(page.getByText("Use at least three letters").query()).toBeNull();
    await page.getByTestId("name").fill("ab");
    await expect.element(page.getByText("Use at least three letters")).toBeVisible();
    await page.getByTestId("name").fill("abc");
    await expect.element(page.getByText("Use at least three letters")).not.toBeInTheDocument();
    await page.getByText("Monday").click();
    await page.getByText("Tuesday").click();
    expect(events.weekday).toEqual([2]);
    await page.getByTestId("rule-menu").click();
    await page.getByText("Allow", { exact: true }).click();
    expect(events.picked).toEqual(["allow"]);
  });

  it("asks with the app's dialog on web and acts only on yes", async () => {
    events.picked = [];
    confirm.calls = [];
    confirm.answer = false;
    await mount(<Host />);
    await page.getByRole("button", { name: "Remove" }).click();
    await vi.waitFor(() => expect(confirm.calls).toHaveLength(1));
    expect(confirm.calls[0]).toMatchObject({
      title: "Remove this routine?",
      confirmLabel: "Remove",
      cancelLabel: "Cancel",
      destructive: true,
    });
    expect(events.picked).toEqual([]);
    confirm.answer = true;
    await page.getByRole("button", { name: "Remove" }).click();
    await vi.waitFor(() => expect(events.picked).toEqual(["removed"]));
  });
});

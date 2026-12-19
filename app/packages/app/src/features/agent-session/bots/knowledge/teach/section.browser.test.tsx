/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the section with fresh props per test. */
import React, { act, useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { BotKnowledgeSnapshot } from "@getpaseo/protocol/bot-knowledge";
import { BotsTeachSection } from "./section";
import { TEACH_CAPTURE_MARKER, TEACH_TEXT_MAX } from "./model";

const appearance = vi.hoisted(() => ({ mode: "light" }));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const snapshot = (
  policy: Partial<{ research: boolean; learning: boolean; memory: boolean }> = {},
  enrolled = true,
) =>
  ({
    generation: 0,
    binding: {
      agentId: "a",
      dotId: "d",
      revision: 1,
      pageBindingRevision: 1,
      policy: { research: true, learning: true, memory: true, skillDelivery: false, ...policy },
      enrollment: { enabled: enrolled, id: "e" },
    },
    latestCapture: null,
    archive: [],
    memories: [],
    proposals: [],
  }) as unknown as BotKnowledgeSnapshot;

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
});

interface Props {
  snapshot: BotKnowledgeSnapshot | null;
  addContext: ((text: string) => Promise<void>) | undefined;
  disabled: boolean;
}
async function mount(width: number, mode: "light" | "dark", props: Partial<Props> = {}) {
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1000);
  const notify = vi.fn();
  const addContext = vi.fn(async (_text: string) => undefined);
  const resolved: Props = {
    snapshot: snapshot(),
    addContext,
    disabled: false,
    ...props,
  };
  function Harness() {
    const [messages, setMessages] = useState<string[]>([]);
    const say = useCallback((message: string) => {
      notify(message);
      setMessages((rows) => [...rows, message]);
    }, []);
    return (
      <div data-testid="host" style={{ padding: 8, boxSizing: "border-box", maxWidth: 720 }}>
        <BotsTeachSection
          snapshot={resolved.snapshot}
          addContext={resolved.addContext}
          disabled={resolved.disabled}
          notify={say}
        />
        <div data-testid="feedback">{messages.at(-1) ?? ""}</div>
      </div>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Harness />));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return { container, notify, addContext };
}
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
async function shot(name: string) {
  const dir = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  if (!dir) return;
  await page.screenshot({ path: `${dir}/${name}.png` });
}
const prepareButton = () => page.getByRole("button", { name: "Prepare teaching request" });
const textbox = (label = "What should it learn?") => page.getByLabelText(label);

const SIZES = [
  [1440, "light"],
  [390, "dark"],
] as const;

test.each(SIZES)(
  "starts empty: nothing is prepared and the button is disabled at %ipx in %s",
  async (width, mode) => {
    const { container, addContext } = await mount(width, mode);
    await expect.element(page.getByText("Teach this Bot")).toBeVisible();
    await expect.element(prepareButton()).toBeDisabled();
    expect(container.textContent).toContain("0 of 4000 characters");
    expect(container.textContent).not.toContain("BOT_TEACH");
    expect(addContext).not.toHaveBeenCalled();
    noOverflow(container);
    await shot(`teach-empty-${width}`);
  },
);

test.each(SIZES)(
  "stages one request into the unsent composer, then clears the form at %ipx in %s",
  async (width, mode) => {
    const { container, addContext, notify } = await mount(width, mode);
    await userEvent.fill(page.getByLabelText("Name (optional)"), "French replies");
    await userEvent.click(page.getByRole("button", { name: "A skill" }));
    await userEvent.fill(textbox(), "When a customer writes in French, answer in French.");
    await expect.element(prepareButton()).toBeEnabled();
    await shot(`teach-filled-${width}`);
    await userEvent.click(prepareButton());
    await expect.poll(() => addContext.mock.calls.length).toBe(1);
    const staged = addContext.mock.calls[0]![0];
    expect(staged).toContain("Teaching from the Owner: French replies");
    expect(staged).toContain(`${TEACH_CAPTURE_MARKER}French replies`);
    expect(staged).toContain("SKILL.md");
    expect(staged).toContain("When a customer writes in French, answer in French.");
    await expect.poll(() => notify.mock.calls.length).toBe(1);
    expect(notify.mock.calls[0]![0]).toMatch(/nothing changes until you approve/);
    await expect.element(textbox()).toHaveValue("");
    await expect.element(prepareButton()).toBeDisabled();
    noOverflow(container);
    await shot(`teach-prepared-${width}`);
  },
);

test.each(SIZES)(
  "pasted steps are staged as a demonstration at %ipx in %s",
  async (width, mode) => {
    const { addContext } = await mount(width, mode);
    await userEvent.click(page.getByRole("button", { name: "Paste my steps" }));
    await userEvent.fill(textbox("The steps you took"), "1. Open the sheet\n2. Filter by Paid");
    await userEvent.click(prepareButton());
    await expect.poll(() => addContext.mock.calls.length).toBe(1);
    expect(addContext.mock.calls[0]![0]).toMatch(/pasted the steps/);
    expect(addContext.mock.calls[0]![0]).toContain("1. Open the sheet");
  },
);

test.each(SIZES)(
  "refuses credential-shaped teaching and stages nothing at %ipx in %s",
  async (width, mode) => {
    const { container, addContext } = await mount(width, mode);
    await userEvent.fill(textbox(), "Log in with password: hunter2hunter2 then open the sheet");
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(container.textContent).toContain("(BOT_TEACH_SECRET)");
    await expect.element(prepareButton()).toBeDisabled();
    await userEvent.click(prepareButton(), { force: true }).catch(() => undefined);
    expect(addContext).not.toHaveBeenCalled();
    noOverflow(container);
    await shot(`teach-secret-${width}`);
  },
);

test.each(SIZES)("bounds the teaching text at %ipx in %s", async (width, mode) => {
  const { container, addContext } = await mount(width, mode);
  await userEvent.fill(textbox(), "x".repeat(TEACH_TEXT_MAX + 5));
  await expect.element(page.getByRole("alert")).toBeVisible();
  expect(container.textContent).toContain("(BOT_TEACH_TEXT_TOO_LONG)");
  await expect.element(prepareButton()).toBeDisabled();
  expect(addContext).not.toHaveBeenCalled();
  noOverflow(container);
});

test.each(SIZES)(
  "long unbroken text and a long name do not overflow at %ipx in %s",
  async (width, mode) => {
    const { container } = await mount(width, mode);
    await userEvent.fill(page.getByLabelText("Name (optional)"), "N".repeat(110));
    await userEvent.fill(textbox(), "Longwordwithoutspaces".repeat(150));
    await expect.element(prepareButton()).toBeEnabled();
    noOverflow(container);
    await shot(`teach-long-${width}`);
  },
);

test.each([
  ["research off", { research: false }, true, /Allow Research records/],
  ["learning off", { learning: false }, true, /Allow Reviewed learning proposals/],
  ["not enrolled", {}, false, /not enrolled in learning/],
] as const)("%s: says why and cannot stage", async (_name, policy, enrolled, message) => {
  const { container, addContext } = await mount(390, "light", {
    snapshot: snapshot(policy, enrolled),
  });
  await userEvent.fill(textbox(), "Teach something harmless");
  expect(container.textContent).toMatch(message);
  await expect.element(prepareButton()).toBeDisabled();
  expect(addContext).not.toHaveBeenCalled();
  await shot(`teach-blocked-${_name.replace(/ /g, "-")}`);
});

test("memory off still lets the Owner review facts and says they cannot be saved yet", async () => {
  const { container } = await mount(1440, "light", { snapshot: snapshot({ memory: false }) });
  await userEvent.fill(textbox(), "Teach something harmless");
  expect(container.textContent).toMatch(/Explicit specialist memories is off/);
  await expect.element(prepareButton()).toBeEnabled();
});

test("waits for the host record before offering to stage", async () => {
  const { container, addContext } = await mount(1440, "light", { snapshot: null });
  await userEvent.fill(textbox(), "Teach something harmless");
  await expect.element(prepareButton()).toBeDisabled();
  expect(container.textContent).not.toMatch(/Allow Research records/);
  expect(addContext).not.toHaveBeenCalled();
});

test("a busy panel keeps the button disabled", async () => {
  const { addContext } = await mount(1440, "light", { disabled: true });
  await userEvent.fill(textbox(), "Teach something harmless");
  await expect.element(prepareButton()).toBeDisabled();
  expect(addContext).not.toHaveBeenCalled();
});

test("a failed staging keeps the text and shows only a diagnostic code", async () => {
  const addContext = vi.fn(async () => {
    throw new Error("private path C:/secret/location");
  });
  const { container, notify } = await mount(390, "dark", { addContext });
  await userEvent.fill(textbox(), "Keep this text");
  await userEvent.click(prepareButton());
  await expect.poll(() => notify.mock.calls.length).toBe(1);
  expect(notify.mock.calls[0]![0]).toContain(
    "Your text is still here. (BOT_KNOWLEDGE_UNAVAILABLE)",
  );
  expect(container.textContent).not.toContain("C:/secret");
  await expect.element(textbox()).toHaveValue("Keep this text");
});

test("renders nothing without a staging port, such as where the Owner composer is absent", async () => {
  const { container } = await mount(1440, "light", { addContext: undefined });
  expect(container.textContent).not.toContain("Teach this Bot");
});

test("every teaching choice stays on screen on a small phone", async () => {
  await mount(320, "light");
  await expect.element(page.getByText("An instruction", { exact: true })).toBeVisible();
  for (const choice of ["Let the Bot decide", "A fact", "A skill", "An instruction"]) {
    const box = page.getByText(choice, { exact: true }).element().getBoundingClientRect();
    expect(box.right).toBeLessThanOrEqual(312);
  }
});

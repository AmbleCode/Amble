/* eslint-disable react-perf/jsx-no-new-object-as-prop, react-perf/jsx-no-new-function-as-prop -- Synthetic fixtures mount the review with fresh props per test. */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { SongTeachDraft } from "@getpaseo/protocol/song-live-browser";
import { TeachLessonReview } from "./review";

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

const draft = (): SongTeachDraft => ({
  id: "d1",
  botId: "bot",
  createdAt: 1,
  updatedAt: 1,
  expiresAt: 2,
  title: "Reorder a cart",
  truncated: false,
  reason: "stopped",
  steps: [
    { kind: "navigate", url: "https://shop.example/cart", name: "Cart" },
    {
      kind: "click",
      role: "button",
      name: "Save",
      selectors: [{ by: "testid", selector: "[data-testid=save]" }],
    },
    { kind: "type", role: "textbox", name: "City", entered: true },
    { kind: "scroll", value: "down:600" },
    { kind: "wait", value: "1200" },
  ],
});

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
});

async function mount(width: number, mode: "light" | "dark" = "light") {
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 1000);
  const onPublish = vi.fn(async (_input: { title: string; text: string }) => undefined);
  const onDelete = vi.fn(async () => undefined);
  const notify = vi.fn();
  const onClose = vi.fn();
  function Harness() {
    const [closed, setClosed] = useState(false);
    if (closed) return <div data-testid="closed" />;
    return (
      <div data-testid="host" style={{ padding: 8, boxSizing: "border-box", maxWidth: 720 }}>
        <TeachLessonReview
          draft={draft()}
          onPublish={onPublish}
          onDelete={onDelete}
          onClose={() => {
            onClose();
            setClosed(true);
          }}
          notify={notify}
        />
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
  return { container, onPublish, onDelete, notify };
}

const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);

test("shows the steps, selectors, scroll and wait; never a typed value", async () => {
  const { container } = await mount(1440);
  expect((page.getByLabelText("Lesson name").element() as HTMLInputElement).value).toBe(
    "Reorder a cart",
  );
  expect(container.textContent).toContain("Open https://shop.example/cart");
  expect(container.textContent).toContain("[data-testid=save]");
  expect(container.textContent).toContain("Scroll down 600 pixels");
  expect(container.textContent).toContain("Wait 1200 milliseconds");
  expect(container.textContent).not.toContain("Lisbon");
  noOverflow(container);
});

test("adds narration and prepares only the reviewed text", async () => {
  const { onPublish, notify } = await mount(1440);
  await userEvent.fill(page.getByLabelText("Note for step 2"), "This saves the draft.");
  await userEvent.click(page.getByRole("button", { name: "Prepare skill request" }));
  await expect.poll(() => onPublish.mock.calls.length).toBe(1);
  const input = onPublish.mock.calls[0]![0];
  expect(input.title).toBe("Reorder a cart");
  expect(input.text).toContain('1. Open https://shop.example/cart (page title "Cart")');
  expect(input.text).toContain(
    '2. Click button "Save" ([data-testid=save]) "This saves the draft."',
  );
  expect(input.text).not.toContain("Lisbon");
  expect(notify).toHaveBeenCalled();
});

test("deletes one step from the prepared text", async () => {
  const { onPublish } = await mount(390, "dark");
  await userEvent.click(page.getByRole("button", { name: "Delete step" }).first());
  await userEvent.click(page.getByRole("button", { name: "Prepare skill request" }));
  await expect.poll(() => onPublish.mock.calls.length).toBe(1);
  const text = onPublish.mock.calls[0]![0].text;
  expect(text).not.toContain("https://shop.example/cart");
  expect(text).toContain('1. Click button "Save"');
});

test("deletes the whole lesson through the host port", async () => {
  const { onDelete, container } = await mount(390);
  await userEvent.click(page.getByRole("button", { name: "Delete lesson" }));
  await expect.poll(() => onDelete.mock.calls.length).toBe(1);
  expect(container.querySelector('[data-testid="closed"]')).toBeTruthy();
});

test("reports a failed preparation with its code and keeps the review", async () => {
  const { onPublish, notify, container } = await mount(1440);
  onPublish.mockRejectedValueOnce(new Error("SONG_TEACH_SECRET"));
  await userEvent.click(page.getByRole("button", { name: "Prepare skill request" }));
  await expect.poll(() => notify.mock.calls.length).toBe(1);
  expect(String(notify.mock.calls.at(-1)?.[0])).toContain("SONG_TEACH_SECRET");
  expect(container.querySelector('[data-testid="teach-review"]')).toBeTruthy();
});

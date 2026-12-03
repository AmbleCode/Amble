import type { Theme } from "@/styles/theme";
import { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, inject, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import {
  buildChangeSet,
  elementTarget,
  visualTokensFromTheme,
} from "@/features/app-development/visual-controls";
import { lightTheme as tokenTheme } from "@/styles/theme";
import { SourceEditModel } from "./model";
import { captureSourceSelection, type SourceGuest } from "./guest";
import type { SourceClient } from "./source";
import { SourceEditSheet } from "./sheet";

declare module "vitest" {
  interface ProvidedContext {
    visualSourceFixture: { url: string; cwd: string };
  }
}
const fixture = vi.hoisted(() => ({ theme: "light", width: 1280 }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<typeof import("@/constants/platform")>()),
  getIsElectron: () => true,
}));
vi.mock("expo-router", () => ({ usePathname: () => "/", router: { push: vi.fn() } }));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const { StyleSheet: native } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      ...native,
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles: (Component: ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let iframe: HTMLIFrameElement | null = null;
let cleanupGuest: (() => void) | undefined;
let model: SourceEditModel | null = null;
const closeSheet = () => {};
beforeAll(async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  model?.dispose();
  act(() => root?.unmount());
  container?.remove();
  iframe?.remove();
  cleanupGuest?.();
  root = null;
  container = null;
  iframe = null;
  model = null;
});
async function request(input: object) {
  const { url } = inject("visualSourceFixture");
  const response = await fetch(`${url}/__visual_test`, {
    method: "POST",
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error("test access denied");
  return response.json();
}
async function mount() {
  const { url, cwd } = inject("visualSourceFixture");
  await request({ action: "allow" });
  iframe = document.createElement("iframe");
  iframe.src = url;
  iframe.title = "Real Vite project preview";
  iframe.style.display = "none";
  document.body.appendChild(iframe);
  await new Promise<void>((resolve) =>
    iframe!.addEventListener("load", () => resolve(), { once: true }),
  );
  let id = 0;
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; timer: ReturnType<typeof setTimeout> }
  >();
  const listener = (event: MessageEvent) => {
    if (event.origin !== url || event.source !== iframe?.contentWindow || !event.data?.visualTest)
      return;
    const operation = pending.get(event.data.id);
    if (operation) {
      clearTimeout(operation.timer);
      pending.delete(event.data.id);
      operation.resolve(event.data.result);
    }
  };
  window.addEventListener("message", listener);
  cleanupGuest = () => {
    window.removeEventListener("message", listener);
    for (const operation of pending.values()) {
      clearTimeout(operation.timer);
      operation.resolve({ code: "VISUAL_SOURCE_PREVIEW_UNAVAILABLE" });
    }
  };
  const guest: SourceGuest = {
    executeJavaScript: (script) =>
      new Promise((resolve) => {
        const requestId = ++id;
        const timer = setTimeout(() => {
          pending.delete(requestId);
          resolve({ code: "VISUAL_SOURCE_PREVIEW_UNAVAILABLE" });
        }, 5000);
        pending.set(requestId, { resolve, timer });
        iframe!.contentWindow!.postMessage({ visualTest: true, id: requestId, script }, url);
      }),
  };
  const client: SourceClient = {
    readFile: async (_cwd, path) => {
      const file = await request({ action: "read", path });
      return { ...file, bytes: Uint8Array.from(file.bytes) };
    },
    writeFile: (input) => request({ action: "write", ...input }),
    fileCheckpoint: (input) => request({ action: "checkpoint", ...input }),
  };
  const changeSet = buildChangeSet(
    elementTarget("#target", "Selected real app button"),
    { padding: "4", textColor: "accent" },
    visualTokensFromTheme(tokenTheme),
  );
  const selection = await captureSourceSelection(guest, "#target");
  model = new SourceEditModel({
    client,
    cwd,
    changeSet,
    tokens: visualTokensFromTheme(tokenTheme),
    guest,
    selection: Promise.resolve(selection),
    checkpoints: true,
    isCurrent: () => true,
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(<SourceEditSheet model={model!} onClose={closeSheet} />));
  return { guest, client, cwd, model };
}

for (const [theme, width] of [
  ["light", 1280],
  ["dark", 390],
] as const) {
  test(`real themed source review and Vite HMR ${theme} ${width}`, async () => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 900);
    const f = await mount();
    const original = await f.client.readFile(f.cwd, "src/style.css");
    await page
      .getByRole("textbox", { name: "Project stylesheet", exact: true })
      .fill("src/style.css");
    await page.getByRole("button", { name: "Review stylesheet", exact: true }).click();
    await expect.element(page.getByText("Proposed source diff", { exact: true })).toBeVisible();
    await page.screenshot({
      path: `./.vitest-screenshots/review-${theme}-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Apply reviewed CSS", exact: true }).click();
    await expect.poll(() => f.model.getSnapshot().busy).toBe(false);
    const saved = await f.client.readFile(f.cwd, "src/style.css");
    expect(new TextDecoder().decode(saved.bytes)).toContain("padding: 16px");
    // Real file watcher and Vite HMR, with no refresh/restart command.
    await expect
      .poll(async () => {
        await f.model.verify();
        return f.model.getSnapshot().status;
      })
      .toBe("verified");
    await expect
      .element(
        page.getByText(
          "Source saved and selected element styles verified in the current preview.",
          { exact: true },
        ),
      )
      .toBeVisible();
    await page.getByRole("button", { name: "Revert reviewed CSS", exact: true }).click();
    await expect.poll(() => f.model.getSnapshot().status).toBe("reverted");
    const reverted = await f.client.readFile(f.cwd, "src/style.css");
    expect([...reverted.bytes]).toEqual([...original.bytes]);
    const history = await f.client.fileCheckpoint!({
      cwd: f.cwd,
      path: "src/style.css",
      operation: { action: "list" },
    });
    expect(history.status).toBe("listed");
  });
}
test("real guest stale target, gateway denial and current-revision conflicts", async () => {
  fixture.theme = "dark";
  fixture.width = 390;
  await page.viewport(390, 900);
  const f = await mount();
  await page
    .getByRole("textbox", { name: "Project stylesheet", exact: true })
    .fill("src/not-loaded.css");
  await page.getByRole("button", { name: "Review stylesheet", exact: true }).click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  await page.screenshot({
    path: "./.vitest-screenshots/error-dark-390.png",
    fullPage: true,
  });
  await page
    .getByRole("textbox", { name: "Project stylesheet", exact: true })
    .fill("src/style.css");
  await page.getByRole("button", { name: "Review stylesheet", exact: true }).click();
  await expect.poll(() => f.model.getSnapshot().status).toBe("review");
  await request({ action: "newer" });
  await f.model.apply();
  expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_CONFLICT");
  await expect
    .poll(async () => {
      await f.model.review();
      return f.model.getSnapshot().error;
    })
    .toBeNull();
  await f.guest.executeJavaScript(
    "document.querySelector('#target').outerHTML = '<button id=target>Replacement</button>'",
  );
  await f.model.apply();
  expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_TARGET_STALE");
  await request({ action: "deny" });
  await f.model.review();
  expect(f.model.getSnapshot().error).toBe("VISUAL_SOURCE_UNAVAILABLE");
});

import { readFileSync, existsSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { createAmbleStatusBar, statusBarPresentation, type StatusBarItemPort } from "./index";
import type { SharedConnectionInfo } from "../connection-api";

const root = new URL("../../", import.meta.url);

test("presents connect when no host is selected and open when one is", () => {
  expect(statusBarPresentation({ selected: false })).toMatchObject({
    text: "$(plug) Amble: Connect",
    command: "amble.connectStudio",
  });
  expect(statusBarPresentation({ selected: true, label: "Work\nPC" })).toMatchObject({
    text: "$(check) Amble: Work PC",
    command: "amble.openStudio",
  });
});

test("tracks selection, sets the context key and disposes", () => {
  let info: SharedConnectionInfo = { selected: false };
  let notify = () => {};
  const unsubscribe = vi.fn();
  const item: StatusBarItemPort & { shown: number; disposed: number } = {
    text: "",
    tooltip: "",
    command: "",
    shown: 0,
    disposed: 0,
    show() {
      this.shown++;
    },
    dispose() {
      this.disposed++;
    },
  };
  const setContext = vi.fn();
  const bar = createAmbleStatusBar({
    createItem: () => item,
    setContext,
    current: () => info,
    subscribe: (listener) => {
      notify = listener;
      return unsubscribe;
    },
  });
  expect(item.command).toBe("amble.connectStudio");
  expect(setContext).toHaveBeenLastCalledWith("amble.studio.hostSelected", false);
  info = { selected: true, label: "Home" };
  notify();
  expect(item.text).toBe("$(check) Amble: Home");
  expect(item.command).toBe("amble.openStudio");
  expect(setContext).toHaveBeenLastCalledWith("amble.studio.hostSelected", true);
  bar.dispose();
  expect(unsubscribe).toHaveBeenCalled();
  expect(item.disposed).toBe(1);
});

test("every command and walkthrough file referenced by contributions exists", () => {
  const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  const c = pkg.contributes;
  const ids = new Set<string>(c.commands.map((x: { command: string }) => x.command));
  const referenced = new Set<string>();
  const links = (text: string) =>
    [...text.matchAll(/command:([\w.]+)/g)].forEach((m) => referenced.add(m[1]));
  for (const m of Object.values(c.menus).flat() as { command: string }[]) referenced.add(m.command);
  for (const step of c.walkthroughs.flatMap((w: { steps: unknown[] }) => w.steps) as {
    description: string;
    completionEvents?: string[];
    media: { markdown: string };
  }[]) {
    links(step.description);
    for (const e of step.completionEvents ?? []) referenced.add(e.replace("onCommand:", ""));
    expect(existsSync(new URL(step.media.markdown, root))).toBe(true);
  }
  for (const id of referenced) expect(ids.has(id), id).toBe(true);
  expect(pkg.activationEvents).toContain("onStartupFinished");
});

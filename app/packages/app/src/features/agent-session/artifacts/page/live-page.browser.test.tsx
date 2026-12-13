import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import type { ArtifactsAction } from "@getpaseo/protocol/artifacts";
import type { ArtifactsPorts } from "../client";
import { LivePage } from "./live-page";

// Real Chromium: the frames are sandboxed the way they ship.

vi.mock("react-native-unistyles", () => ({
  StyleSheet: { create: (factory: () => unknown) => factory() },
}));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function fakeHost() {
  const data = new Map<string, string>([["count", "4"]]);
  const ports: ArtifactsPorts = {
    supports: () => true,
    supportsPageData: () => true,
    newRequestId: () => "r",
    async request({ action }: { action: ArtifactsAction }) {
      if (action.op === "data.set") data.set(action.key, action.value);
      const entries = [...data].map(([key, value]) => ({ key, value }));
      return action.op === "data.get"
        ? { kind: "data", artifactId: "p", entries }
        : { kind: "data_changed", artifactId: "p" };
    },
  };
  return { ports, data };
}

async function mount(html: string, host: ReturnType<typeof fakeHost>) {
  await i18n.changeLanguage("en");
  container = document.createElement("div");
  container.style.cssText = "width:360px;height:400px;display:flex;flex-direction:column";
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(<LivePage ports={host.ports} artifactId="p" html={html} readOnly={false} />),
  );
}

test("a page saves its data on the host and cannot reach the app or the network", async () => {
  const host = fakeHost();
  const report = `<script>
    (async function () {
      var out = {};
      var n = await amble.storage.get("count");
      await amble.storage.set("count", n + 1);
      try { window.top.document.title; out.app = "reached"; } catch (e) { out.app = "blocked"; }
      try { await fetch("https://example.com/"); out.net = "reached"; } catch (e) { out.net = "blocked"; }
      out.send = typeof amble.send;
      await amble.storage.set("report", out);
    })();
  </script>`;
  await mount(report, host);
  await vi.waitFor(() => expect(host.data.has("report")).toBe(true), { timeout: 5000 });
  expect(host.data.get("count")).toBe("5");
  expect(JSON.parse(host.data.get("report") as string)).toEqual({
    app: "blocked",
    net: "blocked",
    send: "undefined",
  });
});

test("a page cannot navigate away", async () => {
  const host = fakeHost();
  const violations: string[] = [];
  const onMessage = (event: MessageEvent) => {
    if (event.data?.ambleStorage?.key === "after") violations.push("navigated");
  };
  window.addEventListener("message", onMessage);
  await mount(
    `<script>amble.storage.set("before", 1).then(function () {
       location.href = "data:text/html,<script>parent.postMessage({ambleStorage:{id:1,op:'set',key:'after',value:'1'}},'*')<\\/script>";
     })</script>`,
    host,
  );
  await vi.waitFor(() => expect(host.data.has("before")).toBe(true), { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 500));
  window.removeEventListener("message", onMessage);
  expect(host.data.has("after")).toBe(false);
  expect(violations).toEqual([]);
});

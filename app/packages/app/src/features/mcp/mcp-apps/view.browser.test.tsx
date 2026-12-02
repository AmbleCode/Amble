import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { McpAppsBrowser } from "./view.web";
import type { McpAppDocument, McpAppsClient } from "./contracts";
function createFixtureClient(
  list: McpAppsClient["list"],
  read: McpAppsClient["read"],
): McpAppsClient {
  return { list, read };
}

const fixture = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});
const uri = "ui://fixture/table";
const html = `<style>body{font:16px sans-serif}button{padding:12px}td{padding:8px}</style><h2>Quarterly totals</h2><table><tr><td>North</td><td>12</td></tr><tr><td>South</td><td>9</td></tr></table><button id="sort">Sort totals</button><script>
const report = (key,value) => document.body.dataset[key] = String(value);
document.getElementById('sort').onclick=()=>{document.querySelector('table').innerHTML='<tr><td>South</td><td>9</td></tr><tr><td>North</td><td>12</td></tr>';report('sorted',true)};
document.getElementById('sort').click();
try{parent.document.body;report('parent',false)}catch{report('parent',true)}
try{document.cookie;report('cookies',false)}catch{report('cookies',true)}
try{top.location.href='https://invalid.example/escape';report('navigation',false)}catch{report('navigation',true)}
report('electron', typeof window.electron === 'undefined' && typeof require === 'undefined');
fetch('https://invalid.example/credential').then(()=>report('network',false)).catch(()=>report('network',true));
window.addEventListener('message',e=>{if(e.data.id===7)report('denied',e.data.error?.code===-32601)});
parent.postMessage({jsonrpc:'2.0',id:7,method:'tools/call',params:{name:'unsafe'}},'*');
</script>`;
const documentFixture: McpAppDocument = {
  serverName: "fixture",
  toolName: "totals",
  resourceUri: uri,
  mimeType: "text/html;profile=mcp-app",
  html,
  provenance: "tools/list → resources/read",
};

test.each([
  [1280, 800, "dark"],
  [390, 844, "light"],
] as const)(
  "reachable declared UI browser and real sandbox at %s × %s %s",
  async (width, height, theme) => {
    fixture.mode = theme;
    await page.viewport(width, height);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const list = vi.fn(async () => [{ toolName: "totals", resourceUri: uri }]);
    const read = vi.fn(async () => documentFixture);
    const client = createFixtureClient(list, read);
    try {
      await act(async () =>
        root.render(
          <McpAppsBrowser
            client={client}
            serverName="fixture"
            scopeKey="owner:approved"
            supported
            theme={theme}
          />,
        ),
      );
      await page.getByRole("button", { name: "Browse declared UIs" }).click();
      await page.getByRole("button", { name: "Open totals read-only UI" }).click();
      await expect
        .poll(async () => (await commands.inspectMcpApp("totals read-only UI")).sorted)
        .toBe("true");
      for (const key of ["parent", "cookies", "navigation", "electron", "network", "denied"])
        await expect
          .poll(async () => (await commands.inspectMcpApp("totals read-only UI"))[key])
          .toBe("true");
      expect(read).toHaveBeenCalledWith("fixture", "totals", uri, expect.any(AbortSignal));
      expect(host.querySelector("iframe")?.getAttribute("sandbox")).toBe("allow-scripts");
      await page.screenshot({
        path: `../../../../../../../output/docs-research-implementation-20261008/mcp-apps/${width}-${theme}.png`,
      });
      await act(async () =>
        root.render(
          <McpAppsBrowser client={client} serverName="other" scopeKey="owner:other" supported />,
        ),
      );
      expect(host.querySelector("iframe")).toBeNull();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  },
);

test("late resource from previous scope cannot mount and older host preserves fallback", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  let resolve!: (document: McpAppDocument) => void;
  const read = () =>
    new Promise<McpAppDocument>((done) => {
      resolve = done;
    });
  const client = createFixtureClient(async () => [{ toolName: "totals", resourceUri: uri }], read);
  try {
    await act(async () =>
      root.render(<McpAppsBrowser client={client} serverName="fixture" scopeKey="old" supported />),
    );
    await page.getByRole("button", { name: "Browse declared UIs" }).click();
    await page.getByRole("button", { name: "Open totals read-only UI" }).click();
    await act(async () =>
      root.render(
        <McpAppsBrowser client={client} serverName="other" scopeKey="new" supported={false} />,
      ),
    );
    await act(async () => resolve(documentFixture));
    expect(host.querySelector("iframe")).toBeNull();
    expect(host.textContent).toContain("Update this computer");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

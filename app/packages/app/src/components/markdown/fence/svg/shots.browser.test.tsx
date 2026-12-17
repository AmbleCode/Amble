import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { i18n } from "@/i18n/i18next";
import { ToastProvider } from "@/contexts/toast-context";
import { rememberSvgView } from "./view-memory";

void i18n;

const mode = vi.hoisted(() => ({ before: false, dark: false }));

vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (mode.dark ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy(
              {},
              {
                get: (_t, key) =>
                  (factory as (t: unknown, rt: object) => Record<string | symbol, unknown>)(
                    theme(),
                    {},
                  )[key],
              },
            )
          : factory,
      hairlineWidth: 1,
    },
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: unknown, rt: object) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown, rt: object) => object }) => (
        <Component {...mapping?.(theme(), {})} {...uniProps?.(theme(), {})} {...props} />
      ),
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: "light", getTheme: theme, setTheme: () => undefined },
  };
});
const reply = `Here's how a message gets from your phone to the agent:

\`\`\`svg
<svg viewBox="0 0 520 190" font-family="system-ui, sans-serif" font-size="15" text-anchor="middle">
  <defs>
    <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto">
      <path d="M0 0L10 5L0 10z" fill="#64748b"/>
    </marker>
  </defs>
  <rect x="10" y="55" width="140" height="80" rx="14" fill="#e0ecff" stroke="#2563eb" stroke-width="2"/>
  <text x="80" y="90" font-weight="600" fill="#1e3a8a">Your phone</text>
  <text x="80" y="111" font-size="12" fill="#1e3a8a">Amble app</text>
  <rect x="190" y="55" width="140" height="80" rx="14" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
  <text x="260" y="90" font-weight="600" fill="#78350f">Your computer</text>
  <text x="260" y="111" font-size="12" fill="#78350f">Amble host</text>
  <rect x="370" y="55" width="140" height="80" rx="14" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="440" y="90" font-weight="600" fill="#14532d">Agent</text>
  <text x="440" y="111" font-size="12" fill="#14532d">works in your project</text>
  <path d="M150 95H188" stroke="#64748b" stroke-width="2" marker-end="url(#a)"/>
  <path d="M330 95H368" stroke="#64748b" stroke-width="2" marker-end="url(#a)"/>
  <path d="M440 135C440 185 80 185 80 138" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#a)"/>
  <text x="260" y="37" font-size="13" fill="currentColor">The reply comes back the same way</text>
</svg>
\`\`\`

Nothing leaves your computer except the messages themselves.`;

for (const [device, width, height] of [
  ["phone", 390, 780],
  ["desktop", 1100, 720],
] as const) {
  for (const dark of [false, true]) {
    for (const before of [true, false]) {
      const name = `${before ? "before" : "after"}-${device}-${dark ? "dark" : "light"}`;
      test(
        name,
        async () => {
          Object.assign(mode, { before, dark });
          // "Before" is what the integration branch draws for this fence: the plain code block, which
          // is exactly what the fence renders for a drawing the browser could not show.
          const body = reply.slice(reply.indexOf("<svg"), reply.indexOf("</svg>") + 6);
          for (const code of [body, `${body}\n`])
            rememberSvgView(code, before ? "broken" : undefined);
          vi.stubGlobal("React", React);
          vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
          await page.viewport(width, height);
          const { MarkdownRenderer } = await import("@/components/markdown/renderer");
          const { darkTheme, lightTheme } = await import("@/styles/theme");
          const theme = dark ? darkTheme : lightTheme;
          document.body.style.cssText = `margin:0;background:${theme.colors.surface0};color:${theme.colors.foreground};font-family:system-ui,sans-serif`;
          const container = document.createElement("div");
          container.style.cssText = `box-sizing:border-box;width:100%;max-width:${device === "phone" ? 390 : 760}px;margin:0 auto;padding:24px 16px`;
          document.body.append(container);
          const bubble = document.createElement("div");
          bubble.textContent = "Draw me how a message gets to the agent";
          bubble.style.cssText = `margin:0 0 20px auto;width:fit-content;max-width:85%;padding:10px 14px;border-radius:16px;background:${theme.colors.surface2};font-size:15px`;
          container.append(bubble);
          const mount = document.createElement("div");
          container.append(mount);
          const root = createRoot(mount);
          act(() =>
            root.render(
              <QueryClientProvider client={new QueryClient()}>
                <ToastProvider>
                  <MarkdownRenderer text={reply} />
                </ToastProvider>
              </QueryClientProvider>,
            ),
          );
          for (let i = 0; i < 40 && !mount.textContent?.includes("Nothing leaves"); i++) {
            await act(() => new Promise<void>((resolve) => setTimeout(resolve, 250)));
          }
          await act(() => new Promise<void>((resolve) => setTimeout(resolve, 900)));
          const image = mount.querySelector<HTMLImageElement>('[data-testid="svg-picture"]');
          if (before) expect(image).toBeNull();
          else {
            expect(image).not.toBeNull();
            await image!.decode();
          }
          await page.screenshot({ path: `.shots/${name}.png` });
          act(() => root.unmount());
          container.remove();
        },
        60_000,
      );
    }
  }
}

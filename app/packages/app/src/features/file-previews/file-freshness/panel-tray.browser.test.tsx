/**
 * Browser fixture, not composer acceptance: the composer's attachment tray is reproduced from the
 * same public pieces it composes (AttachmentPill + AttachmentLabel with the workspace-file subtitle,
 * in the tray's wrapping row) followed by the real FileFreshnessPanel. Reads are injected.
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import { FileText } from "lucide-react-native";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import type { UserComposerAttachment, WorkspaceFileComposerAttachment } from "@/attachments/types";
import {
  createWorkspaceFileAttachment,
  getWorkspaceFileAttachmentSubtitle,
} from "@/attachments/workspace-file";
import { AttachmentLabel, AttachmentPill } from "@/components/attachment-pill";
import { darkTheme, lightTheme } from "@/styles/theme";
import { FileFreshnessPanel } from "./panel";

// Test-only adapter: lucide-react-native renders through react-native-svg, which this browser
// harness does not draw. lucide-react ships the same icon definitions as web SVG.
vi.mock("lucide-react-native", async () => import("lucide-react"));

const themeState = vi.hoisted(() => ({ dark: false, uiBaseFontSize: 0 }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: dark, lightTheme: light, FONT_SIZE } = await import("@/styles/theme");
  // Mirrors scaleFontSize in appearance/apply.ts: the UI ramp scales; content and code do not.
  const current = () => {
    const theme = themeState.dark ? dark : light;
    if (!themeState.uiBaseFontSize) return theme;
    const r = themeState.uiBaseFontSize / FONT_SIZE.base;
    const fontSize = { ...theme.fontSize };
    for (const step of ["sm", "base", "lg", "xl", "2xl", "3xl", "4xl"] as const)
      fontSize[step] = Math.round(FONT_SIZE[step] * r);
    return { ...theme, fontSize };
  };
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy({}, { get: (_target, key) => factory(current())[key] })
          : factory,
    },
    withUnistyles:
      (Component: React.ComponentType<Record<string, unknown>>) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...props} {...(uniProps ? uniProps(current()) : {})} />
      ),
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { setTheme: () => {}, themeName: "light" },
  };
});

const CAPTURE_DIR = "../../../../../../../output/handoff-capture-ui-polish-20261003/after";
const NOW = new Date(2026, 9, 3, 14, 32).getTime();
const SUMMARY_PATH = "src/features/checkout/order-summary-panel.tsx";
const before = [
  'import { Text, View } from "react-native";',
  'import { formatPrice } from "@/utils/price";',
  "",
  "export function OrderSummaryPanel({ items }: Props) {",
  "  const total = items.reduce((sum, item) => sum + item.price, 0);",
  "  return (",
  "    <View style={styles.panel}>",
  "      <Text style={styles.label}>Total</Text>",
  "      <Text style={styles.value}>{formatPrice(total)}</Text>",
  "    </View>",
  "  );",
  "}",
  "",
].join("\n");
const after = before
  .replace(
    "item.price, 0);",
    "item.price * item.quantity, 0);\n  const shipping = total > 50 ? 0 : 4.99;",
  )
  .replace("{formatPrice(total)}", "{formatPrice(total + shipping)}");

let container: HTMLDivElement;
let root: Root | null = null;
let attachments: UserComposerAttachment[];
let enabled = true;
let disk: Record<string, { kind: string; text: string } | Error>;
const readFile = vi.fn(async (_cwd: string, path: string) => {
  const entry = disk[path];
  if (entry instanceof Error) throw entry;
  const bytes = new TextEncoder().encode(entry.text);
  return { bytes, kind: entry.kind, path, size: bytes.length, mime: "", modifiedAt: "" };
});

beforeAll(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  themeState.dark = false;
  themeState.uiBaseFontSize = 0;
  enabled = true;
  readFile.mockClear();
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container?.remove();
  vi.restoreAllMocks();
});

// Mirrors composer `attachmentTray`: a wrapping row with spacing[2] gaps.
const trayStyle = { flexDirection: "row", flexWrap: "wrap", gap: lightTheme.spacing[2] } as const;
const noop = () => {};
const pillIcons = {
  light: <FileText size={14} color={lightTheme.colors.foregroundMuted} />,
  dark: <FileText size={14} color={darkTheme.colors.foregroundMuted} />,
};

function Tray() {
  return (
    <View style={trayStyle}>
      {attachments.map((item) =>
        item.kind === "workspace_file" ? (
          <AttachmentPill
            key={item.path}
            onOpen={noop}
            onRemove={noop}
            openAccessibilityLabel={item.path}
            removeAccessibilityLabel="Remove file"
          >
            <AttachmentLabel
              icon={pillIcons[themeState.dark ? "dark" : "light"]}
              title={item.path.split("/").pop() ?? item.path}
              subtitle={getWorkspaceFileAttachmentSubtitle(item)}
            />
          </AttachmentPill>
        ) : null,
      )}
      <FileFreshnessPanel
        serverId="host"
        workspaceId="workspace"
        cwd="/approved"
        conversationId="chat"
        draftOwner={draftOwner}
        client={client}
        attachments={attachments}
        onChangeAttachments={onChangeAttachments}
        enabled={enabled}
        compact={window.innerWidth < 720}
      />
    </View>
  );
}
const draftOwner = {};
const client = { readFile } as never;
function onChangeAttachments(
  updater: (items: UserComposerAttachment[]) => UserComposerAttachment[],
) {
  attachments = updater(attachments);
  render();
}
function render() {
  root!.render(<Tray />);
}
async function mount(width: number) {
  const theme = themeState.dark ? darkTheme : lightTheme;
  await page.viewport(width, 900);
  document.body.style.margin = "0";
  document.body.style.background = theme.colors.surface0;
  container = document.createElement("div");
  // The composer caps its content at MAX_CONTENT_WIDTH and insets it on compact screens.
  container.style.width = `${Math.min(width, 820) - 32}px`;
  container.style.padding = "16px";
  container.style.background = theme.colors.surface0;
  document.body.append(container);
  root = createRoot(container);
  await act(async () => render());
}
const rows = () => [
  ...container.querySelectorAll<HTMLElement>('[data-testid="file-freshness-row"]'),
];
async function press(row: number, id: string) {
  await act(async () => {
    rows()[row].querySelector<HTMLElement>(`[data-testid="${id}"]`)?.click();
  });
}
function captured(
  path: string,
  content: string,
  serverId = "host",
): WorkspaceFileComposerAttachment {
  return {
    ...createWorkspaceFileAttachment({ path }),
    capture: { serverId, workspaceId: "workspace", cwd: "/approved", content, capturedAt: NOW },
  };
}

const scenes = [390, 960, 1200].flatMap((width) => [false, true].map((dark) => ({ width, dark })));

test.each(scenes)("tray review at $width px (dark: $dark)", async ({ width, dark }) => {
  themeState.dark = dark;
  disk = {
    [SUMMARY_PATH]: { kind: "text", text: before },
    "src/utils/price.ts": { kind: "text", text: "export const formatPrice = (n: number) => n;\n" },
  };
  attachments = [
    createWorkspaceFileAttachment({ path: SUMMARY_PATH }),
    createWorkspaceFileAttachment({ path: "src/utils/price.ts" }),
    createWorkspaceFileAttachment({ path: "docs/checkout-flow.md" }),
  ];
  await mount(width);
  const collapsedHeight = rows()[0].getBoundingClientRect().height;
  // Steady rows stay a single line beside the pills rather than another card per file.
  expect(collapsedHeight).toBeLessThanOrEqual(width < 720 ? 72 : 40);
  await press(0, "file-freshness-check");
  await press(1, "file-freshness-check");
  disk[SUMMARY_PATH] = { kind: "text", text: after };
  await press(0, "file-freshness-check");
  await press(1, "file-freshness-check");
  await vi.waitFor(() => expect(rows()[0].textContent).toContain("Changed since capture"));
  expect(rows()[1].textContent).toContain("Unchanged at last check");
  expect(rows()[2].textContent).toContain("Path only");
  await press(0, "file-freshness-review");
  const diff = container.querySelector('[data-testid="file-freshness-diff"]')!;
  expect(diff.textContent).toContain("item.quantity");
  expect(container.textContent).toContain("+3");
  for (const row of rows()) expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
  await page.screenshot({
    path: `${CAPTURE_DIR}/file-freshness-tray-${width}${dark ? "-dark" : ""}.png`,
    element: container,
  });
});

test.each([false, true])("compact recovery states (dark: %s)", async (dark) => {
  themeState.dark = dark;
  disk = {
    "src/api/session.ts": new Error("denied /secret token=abc"),
    "assets/brand/logo.png": { kind: "binary", text: "" },
    "src/app.ts": { kind: "text", text: "" },
  };
  attachments = [
    captured("src/api/session.ts", "export const session = 1;\n"),
    createWorkspaceFileAttachment({ path: "assets/brand/logo.png" }),
    captured("src/app.ts", "old", "laptop"),
  ];
  await mount(390);
  await press(0, "file-freshness-check");
  await press(1, "file-freshness-check");
  expect(rows()[0].textContent).toContain("Can't read file");
  expect(rows()[0].textContent).toContain("stays attached");
  expect(rows()[0].textContent).not.toContain("token");
  expect(rows()[1].textContent).toContain("Text can't be captured");
  expect(rows()[2].querySelector('[data-testid="file-freshness-check"]')).not.toBeNull();
  await press(2, "file-freshness-check");
  expect(rows()[2].textContent).toContain("From another workspace");
  expect(rows()[2].querySelector('[data-testid="file-freshness-check"]')).toBeNull();
  await page.screenshot({
    path: `${CAPTURE_DIR}/file-freshness-recovery-390${dark ? "-dark" : ""}.png`,
    element: container,
  });
  enabled = false;
  await act(async () => render());
  expect(container.textContent).toContain("Connect to the computer");
  if (!dark)
    await page.screenshot({
      path: `${CAPTURE_DIR}/file-freshness-disabled-390.png`,
      element: container,
    });
});

test("enlarged interface text (Interface size 20) keeps review controls reachable at 390px", async () => {
  themeState.uiBaseFontSize = 20;
  disk = { [SUMMARY_PATH]: { kind: "text", text: before } };
  attachments = [createWorkspaceFileAttachment({ path: SUMMARY_PATH })];
  await mount(390);
  await press(0, "file-freshness-check");
  disk[SUMMARY_PATH] = { kind: "text", text: after };
  await press(0, "file-freshness-check");
  await vi.waitFor(() => expect(rows()[0].textContent).toContain("Changed since capture"));
  await press(0, "file-freshness-review");
  const bounds = container.getBoundingClientRect();
  for (const id of [
    "file-freshness-review",
    "file-freshness-review-check",
    "file-freshness-refresh",
  ]) {
    const control = container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    const rect = control.getBoundingClientRect();
    expect(rect.left, id).toBeGreaterThanOrEqual(bounds.left - 1);
    expect(rect.right, id).toBeLessThanOrEqual(bounds.right + 1);
    expect(control.scrollWidth, id).toBeLessThanOrEqual(control.clientWidth + 1);
  }
  expect(
    container.querySelector(`[aria-label="${SUMMARY_PATH}, Changed since capture"]`),
  ).not.toBeNull();
  expect(container.querySelector(`[aria-label="Hide changes: ${SUMMARY_PATH}"]`)).not.toBeNull();
  for (const row of rows()) expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
  await page.screenshot({
    path: `${CAPTURE_DIR}/file-freshness-tray-390-text20.png`,
    element: container,
  });
});

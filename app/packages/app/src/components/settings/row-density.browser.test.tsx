// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import {
  SettingsCard,
  SettingsCollapsibleRow,
  SettingsDetailRow,
  SettingsRow,
  SettingsSwitch,
} from "@/components/settings";

vi.mock("lucide-react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("lucide-react-native")>()),
  ChevronRight: ({ size }: { size: number }) => (
    <span data-testid="settings-chevron" style={{ display: "block", width: size, height: size }} />
  ),
}));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function openNothing() {}
function toggleNothing() {}

function mountRows() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <SettingsCard>
        <SettingsRow label="Card row" testID="card-row">
          <Button variant="outline" testID="card-button">
            Download
          </Button>
        </SettingsRow>
        <SettingsRow label="Text only" testID="text-row" />
        <SettingsSwitch
          label="Toggles"
          value={false}
          onValueChange={toggleNothing}
          testID="switch-row"
        />
        <SettingsDetailRow label="Opens a page" onPress={openNothing} testID="detail-row" />
        <SettingsCollapsibleRow label="Group" defaultExpanded testID="group">
          <SettingsRow label="Nested with a button" testID="nested-with-button">
            <Button variant="outline" testID="nested-button">
              Download
            </Button>
          </SettingsRow>
          <SettingsRow label="Nested without a button" testID="nested-without-button" />
        </SettingsCollapsibleRow>
      </SettingsCard>,
    ),
  );
}

function chevronOf(testID: string): DOMRect {
  const chevron = element(testID).querySelector('[data-testid="settings-chevron"]');
  if (!chevron) throw new Error(`Missing chevron in ${testID}`);
  return chevron.getBoundingClientRect();
}

function element(testID: string): HTMLElement {
  const found = document.querySelector(`[data-testid="${testID}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`Nothing rendered as ${testID}`);
  return found;
}

function heightOf(testID: string): number {
  return element(testID).getBoundingClientRect().height;
}

function textNode(rowTestID: string, text: string): HTMLElement {
  const found = [...element(rowTestID).querySelectorAll("div")].find(
    (node) => node.textContent === text && node.children.length === 0,
  );
  if (!found) throw new Error(`No text ${text}`);
  return found;
}

function titleFontSize(rowTestID: string, label: string): number {
  return Number.parseFloat(getComputedStyle(textNode(rowTestID, label)).fontSize);
}

describe("settings row density", () => {
  it("lines up nested rows with and without a button, tighter than card rows", () => {
    mountRows();

    expect(heightOf("nested-with-button")).toBe(heightOf("nested-without-button"));
    expect(heightOf("nested-with-button")).toBeLessThan(heightOf("card-row"));
    expect(heightOf("group-toggle")).toBeGreaterThan(heightOf("nested-without-button"));
  });

  it("lines up text, switch, and opening rows below a row holding a button", () => {
    mountRows();

    expect(heightOf("switch-row")).toBe(heightOf("text-row"));
    expect(heightOf("detail-row")).toBe(heightOf("text-row"));
    expect(heightOf("group-toggle")).toBe(heightOf("text-row"));
    expect(heightOf("card-row")).toBeGreaterThan(heightOf("text-row"));
  });

  it("sizes nested text and controls one step below card rows", () => {
    mountRows();

    expect(heightOf("nested-button")).toBeLessThan(heightOf("card-button"));
    expect(titleFontSize("nested-with-button", "Nested with a button")).toBeLessThan(
      titleFontSize("card-row", "Card row"),
    );
  });

  it("keeps a row with a long summary one line tall on a phone-width card", () => {
    container = document.createElement("div");
    // A 393pt phone less the sheet's side padding.
    container.style.width = "360px";
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root?.render(
        <SettingsCard>
          <SettingsRow label="Text only" testID="text-row" />
          <SettingsCollapsibleRow
            label="Customize settings"
            summary="Auto mode · Medium · 2 features · Add a note for when to use it"
            testID="long-summary"
          >
            <SettingsRow label="Nested" />
          </SettingsCollapsibleRow>
        </SettingsCard>,
      ),
    );

    expect(heightOf("long-summary-toggle")).toBe(heightOf("text-row"));
  });

  it("keeps a short summary beside the chevron on a wide card", () => {
    container = document.createElement("div");
    container.style.width = "680px";
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root?.render(
        <SettingsCard>
          <SettingsDetailRow
            label="Speech to text"
            summary="Local"
            onPress={openNothing}
            testID="short-summary"
          />
        </SettingsCard>,
      ),
    );

    const row = element("short-summary").getBoundingClientRect();
    const summary = textNode("short-summary", "Local").getBoundingClientRect();
    // The summary's margin, the chevron and the row's padding: about 40px.
    expect(row.right - summary.right).toBeLessThan(48);
    expect(titleFontSize("short-summary", "Local")).toBe(
      titleFontSize("short-summary", "Speech to text"),
    );
  });

  it("keeps unhinted label wrappers non-growing so native Yoga does not reserve 75% and crush summaries", () => {
    container = document.createElement("div");
    container.style.width = "360px";
    document.body.appendChild(container);
    root = createRoot(container);
    const modelSummary = "GPT-6.3-Astra-Preview";
    act(() =>
      root?.render(
        <SettingsCard>
          <SettingsDetailRow
            label="Model"
            summary={modelSummary}
            summaryLeading={SUMMARY_GLYPH}
            onPress={openNothing}
            testID="model-row"
          />
          <SettingsDetailRow
            label="Customize agent settings and defaults for new workspaces"
            summary="Local"
            onPress={openNothing}
            testID="long-label-row"
          />
        </SettingsCard>,
      ),
    );

    const rowEl = element("model-row");
    const labelTextEl = textNode("model-row", "Model");
    // Walk from the label text up to the PressRow content wrapper (direct child of the row).
    // A growing label wrapper can reserve the full 75% cap under native Yoga.
    const ancestors: HTMLElement[] = [];
    let current = labelTextEl.parentElement;
    while (current && current !== rowEl) {
      ancestors.push(current);
      current = current.parentElement;
    }
    expect(ancestors.length).toBeGreaterThanOrEqual(2);
    for (const ancestor of ancestors) {
      expect(getComputedStyle(ancestor).flexGrow).toBe("0");
    }

    const rowRect = rowEl.getBoundingClientRect();
    const rail = rowRect.right - Number.parseFloat(getComputedStyle(rowEl).paddingRight);
    const summaryRect = textNode("model-row", modelSummary).getBoundingClientRect();
    const glyphRect = element("summary-glyph").getBoundingClientRect();
    expect(glyphRect.width).toBe(16);
    expect(summaryRect.width).toBeGreaterThan(rowRect.width * 0.35);
    expect(Math.abs(chevronOf("model-row").right - rail)).toBeLessThanOrEqual(4);

    // A long label still wraps inside the 75% cap while keeping the short summary on the rail.
    const longRowEl = element("long-label-row");
    const longRowRect = longRowEl.getBoundingClientRect();
    const longRail =
      longRowRect.right - Number.parseFloat(getComputedStyle(longRowEl).paddingRight);
    const shortSummaryRect = textNode("long-label-row", "Local").getBoundingClientRect();
    expect(shortSummaryRect.width).toBeGreaterThan(20);
    expect(Math.abs(chevronOf("long-label-row").right - longRail)).toBeLessThanOrEqual(4);
  });
});

const SUMMARY_ICON_STYLE = { width: 16, height: 16 } as const;
const SUMMARY_GLYPH = <View style={SUMMARY_ICON_STYLE} testID="summary-glyph" />;

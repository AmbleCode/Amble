import { flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Camera from "lucide-react-native/icons/camera";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Maximize from "lucide-react-native/icons/maximize";
import ResponsiveIcon from "lucide-react-native/icons/maximize";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import Smartphone from "lucide-react-native/icons/smartphone";
import Square from "lucide-react-native/icons/square";
import WandSparkles from "lucide-react-native/icons/wand-sparkles";
import { Button } from "@/components/ui/button";
import type { BrowserViewport } from "@/desktop/browser/store";
import { PreviewDimensionsPicker, usePreviewDimensions } from "./dimensions";
import { PREVIEW_TOOLBAR_CONTROL_HEIGHT, PreviewToolbarRow } from "./toolbar-layout";

const container = document.createElement("div");
container.style.cssText = "width:900px; padding:8px; background:#fafafa;";
document.body.append(container);
const root = createRegistriesRoot(container);

const viewport: BrowserViewport = { mode: "responsive" };
const presets = [
  { id: "responsive", name: "Responsive", width: null, height: null, icon: ResponsiveIcon },
  { id: "phone", name: "iPhone 14", width: 390, height: 844, icon: Smartphone },
];
const noop = () => {};
const wrappingRowStyle = { flexWrap: "wrap" as const };

const CHROME_TEST_IDS = [
  "studio-dimensions",
  "studio-rotate",
  "studio-back",
  "studio-forward",
  "studio-reload",
  "studio-browser-tools",
  "studio-attach-screenshot",
  "studio-stop-preview",
  "studio-diagnose",
  "studio-expand-preview",
];

function IconAction({
  label,
  testID,
  icon,
}: {
  label: string;
  testID: string;
  icon: typeof Camera;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      leftIcon={icon}
      accessibilityLabel={label}
      testID={testID}
      onPress={noop}
    />
  );
}

function Toolbar() {
  const dimensions = usePreviewDimensions({
    scopeKey: "browser",
    viewport,
    presets,
    selectedId: "responsive",
    onSelectPreset: noop,
  });
  return (
    <PreviewToolbarRow testID="preview-controls" style={wrappingRowStyle}>
      <PreviewDimensionsPicker dimensions={dimensions} onChange={noop} label="Preview dimensions" />
      <IconAction label="Back" testID="studio-back" icon={ArrowLeft} />
      <IconAction label="Forward" testID="studio-forward" icon={ArrowRight} />
      <IconAction label="Reload preview" testID="studio-reload" icon={RotateCw} />
      <IconAction label="Browser tools" testID="studio-browser-tools" icon={Ellipsis} />
      <IconAction label="Attach app screenshot" testID="studio-attach-screenshot" icon={Camera} />
      <IconAction label="Stop app" testID="studio-stop-preview" icon={Square} />
      <IconAction label="Ask agent to fix app" testID="studio-diagnose" icon={WandSparkles} />
      <IconAction label="Expand preview" testID="studio-expand-preview" icon={Maximize} />
    </PreviewToolbarRow>
  );
}

function render() {
  flushSync(() => root.render(<Toolbar />));
}

// The shared height is a Unistyles breakpoint value ({ xs, md }); resolve it the way the test
// stub does, from the window width (md starts at 600).
function expectedControlHeight(): number {
  const { xs, md } = PREVIEW_TOOLBAR_CONTROL_HEIGHT as { xs: number; md: number };
  return window.innerWidth >= 600 ? md : xs;
}

function toolbarControls(): HTMLElement[] {
  const row = page.getByTestId("preview-controls").element();
  return CHROME_TEST_IDS.map((testID) => {
    const control = row.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
    expect(control, `toolbar is missing ${testID}`).not.toBeNull();
    return control!;
  });
}

afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
});

test("every preview-toolbar control centers on one rail at the shared control height", () => {
  render();
  const row = page.getByTestId("preview-controls").element();
  expect(getComputedStyle(row).alignItems).toBe("center");
  const controls = toolbarControls();
  const rowCenter = row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
  for (const control of controls) {
    const rect = control.getBoundingClientRect();
    expect(Math.round(rect.height)).toBe(expectedControlHeight());
    expect(Math.abs(rect.top + rect.height / 2 - rowCenter)).toBeLessThanOrEqual(1);
  }
});

test("existing actions keep their accessibility labels", () => {
  render();
  const row = page.getByTestId("preview-controls").element();
  for (const label of [
    "Back",
    "Forward",
    "Reload preview",
    "Browser tools",
    "Attach app screenshot",
    "Stop app",
    "Expand preview",
  ]) {
    expect(row.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
  }
});

test("narrow widths keep the shared height and never overlap controls", () => {
  try {
    container.style.width = "320px";
    render();
    const controls = toolbarControls();
    for (const control of controls) {
      expect(Math.round(control.getBoundingClientRect().height)).toBe(expectedControlHeight());
    }
    for (let i = 0; i < controls.length; i += 1) {
      for (let j = i + 1; j < controls.length; j += 1) {
        const a = controls[i]!.getBoundingClientRect();
        const b = controls[j]!.getBoundingClientRect();
        const overlaps =
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1;
        expect(overlaps).toBe(false);
      }
    }
  } finally {
    container.style.width = "900px";
  }
});

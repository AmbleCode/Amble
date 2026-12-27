import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { StyleSheet, Text, View } from "react-native";
import { page } from "vitest/browser";
import { afterEach, expect, it } from "vitest";
import { LabelShimmer } from "./index.web";

const styles = StyleSheet.create({
  stacked: { flexDirection: "column", alignItems: "flex-start", width: 260 },
  label: { fontSize: 16 },
  secondary: { fontSize: 16, marginLeft: 8 },
  stackedSecondary: { marginLeft: 0 },
});
const MEASUREMENTS = {
  rowSize: { width: 260, height: 40 },
  labelSpan: { x: 0, width: 40 },
  secondarySpan: { x: 0, width: 70 },
};

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

it("lays the highlight exactly over the stacked labels of a phone", async () => {
  await page.viewport(390, 800);
  const secondaryStyle = [styles.secondary, styles.stackedSecondary];
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <View style={styles.stacked}>
        <Text style={styles.label}>Shell</Text>
        <Text style={secondaryStyle}>sleep 600</Text>
        <LabelShimmer
          label="Shell"
          secondaryLabel="sleep 600"
          labelStyle={styles.label}
          secondaryLabelStyle={styles.secondary}
          measurements={MEASUREMENTS}
        />
      </View>,
    ),
  );
  for (const animation of document.getAnimations()) {
    animation.pause();
    animation.currentTime = 0;
  }
  // The window and its text slide by opposite amounts, so the copy stays put.
  for (const text of ["Shell", "sleep 600"]) {
    const [base, highlight] = [...container.querySelectorAll("div")]
      .filter((node) => node.textContent === text && node.childElementCount === 0)
      .map((node) => node.getBoundingClientRect());
    expect(highlight.x).toBeCloseTo(base.x, 0);
    expect(highlight.y).toBeCloseTo(base.y, 0);
  }
  const shots = import.meta.env.VITE_AMBLE_PANE_SHOTS;
  if (shots) await page.screenshot({ path: `${shots}/running-tool-row-phone.png` });
});

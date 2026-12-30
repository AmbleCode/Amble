import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import { resetOrbLeaseForTest, useOrbLease } from "./orb-lease";

const seen = new Map<string, boolean>();
const roots: Root[] = [];

function Probe({ name, size, wants = true }: { name: string; size: number; wants?: boolean }) {
  seen.set(name, useOrbLease(wants, size));
  return null;
}

async function render(probes: { name: string; size: number; wants?: boolean }[]): Promise<Root> {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  await act(async () => {
    root.render(
      createElement(
        "div",
        null,
        ...probes.map((probe) => createElement(Probe, { key: probe.name, ...probe })),
      ),
    );
  });
  return root;
}

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  seen.clear();
  resetOrbLeaseForTest();
});

describe("orb lease", () => {
  test("only the largest orb in the window moves", async () => {
    await render([
      { name: "header", size: 28 },
      { name: "call", size: 132 },
      { name: "avatar", size: 68 },
    ]);
    expect(Object.fromEntries(seen)).toEqual({ header: false, call: true, avatar: false });
  });

  test("an orb that does not want to move never holds the lease", async () => {
    await render([
      { name: "still", size: 200, wants: false },
      { name: "small", size: 40 },
    ]);
    expect(Object.fromEntries(seen)).toEqual({ still: false, small: true });
  });

  test("the lease passes on when the holder goes away", async () => {
    const first = await render([{ name: "big", size: 150 }]);
    await render([{ name: "small", size: 40 }]);
    expect(seen.get("big")).toBe(true);
    expect(seen.get("small")).toBe(false);
    await act(async () => first.unmount());
    expect(seen.get("small")).toBe(true);
  });
});

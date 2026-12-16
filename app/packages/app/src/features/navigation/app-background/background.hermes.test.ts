// Test cases adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// test/background.test.ts at snapshot fdc72271.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: run against Amble's store and layer; per-bot backgrounds and the CSS
// stylesheet cases do not exist here.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/storage/legacy-key-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("react-native", () => ({
  Image: () => null,
  View: () => null,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
}));
vi.mock("react-native-svg", () => ({ default: () => null }));
vi.mock("react-native-unistyles", () => ({ withUnistyles: (component: unknown) => component }));

import {
  BLUR_MAX,
  DEFAULT_BACKGROUND,
  DIM_MAX,
  DIM_MIN,
  applyAnyway,
  applySaferShade,
  backgroundReadability,
  isApplied,
  normalizeBackground,
  saferPick,
  setGradient,
  setKind,
  setPicture,
  setSolid,
  swapGradient,
  withoutPicture,
  type Background,
} from "./background";
import { gradientLine, layerOpacity } from "./layer";
import { createBackgroundStore } from "./store";

const solid = (color: string, mode: "dark" | "light" = "dark"): Background =>
  setKind(setSolid(DEFAULT_BACKGROUND, mode, color), "solid");
const URI = "data:image/jpeg;base64,abc";

function device(raw: string | null = null) {
  let value = raw;
  const storage = {
    getItem: async () => value,
    setItem: async (_name: string, next: string) => {
      value = next;
    },
    removeItem: async () => {
      value = null;
    },
  };
  const open = async () => {
    const store = createBackgroundStore(storage);
    await store.persist.rehydrate();
    return store;
  };
  return { open, raw: () => value };
}

describe("what is read from storage", () => {
  it("is the default for nothing, for text that is not JSON and for the wrong shape", async () => {
    expect((await device().open()).getState().background).toEqual(DEFAULT_BACKGROUND);
    expect((await device("{nope").open()).getState().background).toEqual(DEFAULT_BACKGROUND);
    for (const wrong of ["null", "7", "[]", '"solid"'])
      expect(normalizeBackground(JSON.parse(wrong))).toEqual(DEFAULT_BACKGROUND);
  });

  it("keeps a good pick, and writes a hex in capitals", () => {
    const background = normalizeBackground({
      kind: "solid",
      solid: { dark: { color: "#1a2b3c" }, light: { color: "#ffffff" } },
    });
    expect(background.kind).toBe("solid");
    expect(background.solid.dark.color).toBe("#1A2B3C");
    expect(background.solid.light.color).toBe("#FFFFFF");
  });

  it("takes the default for a bad hex, a bad kind and values of the wrong type", () => {
    const background = normalizeBackground({
      kind: "wallpaper",
      solid: { dark: { color: "red" }, light: { color: "#12345" } },
      gradient: { dark: { from: "#GGGGGG", to: 42, angle: "steep" } },
    });
    expect(background.kind).toBe("none");
    expect(background.solid.dark.color).toBe(DEFAULT_BACKGROUND.solid.dark.color);
    expect(background.solid.light.color).toBe(DEFAULT_BACKGROUND.solid.light.color);
    expect(background.gradient.dark).toEqual(DEFAULT_BACKGROUND.gradient.dark);
  });

  it("holds numbers to their ranges", () => {
    const low = normalizeBackground({
      gradient: { dark: { angle: -50 } },
      picture: { dim: -5, blur: -3, width: -4 },
    });
    expect(low.gradient.dark.angle).toBe(0);
    expect(low.picture).toMatchObject({ dim: DIM_MIN, blur: 0, width: 0 });
    const high = normalizeBackground({
      gradient: { dark: { angle: 999 } },
      picture: { dim: 500, blur: 500 },
    });
    expect(high.gradient.dark.angle).toBe(360);
    expect(high.picture).toMatchObject({ dim: DIM_MAX, blur: BLUR_MAX });
    expect(normalizeBackground({ picture: { dim: Infinity, blur: NaN } }).picture).toMatchObject({
      dim: DEFAULT_BACKGROUND.picture.dim,
      blur: DEFAULT_BACKGROUND.picture.blur,
    });
    expect(normalizeBackground({ picture: { dim: 41.6 } }).picture.dim).toBe(42);
  });

  it('takes "Apply anyway" only as true, and drops it from a pick that reads', () => {
    const bad = { color: "#5A6AC9", acceptedLowContrast: "yes" };
    expect(normalizeBackground({ solid: { dark: bad } }).solid.dark.acceptedLowContrast).toBe(
      false,
    );
    expect(
      normalizeBackground({ solid: { dark: { ...bad, acceptedLowContrast: true } } }).solid.dark
        .acceptedLowContrast,
    ).toBe(true);
    expect(
      normalizeBackground({ solid: { dark: { color: "#1D2540", acceptedLowContrast: true } } })
        .solid.dark.acceptedLowContrast,
    ).toBe(false);
  });

  it("writes the choice, and reads it back", async () => {
    const kept = device();
    const store = await kept.open();
    const picked = solid("#2A1F4D");
    store.getState().update(picked);
    await vi.waitFor(() => expect(kept.raw()).toContain("#2A1F4D"));
    expect((await kept.open()).getState().background).toEqual(picked);
  });
});

describe("Apply anyway", () => {
  const low = () => solid("#5A6AC9");

  it("keeps a low pick as it is and sets the flag for that mode only", () => {
    const background = applyAnyway(low(), "dark");
    expect(background.solid.dark).toEqual({ color: "#5A6AC9", acceptedLowContrast: true });
    expect(background.solid.light.acceptedLowContrast).toBe(false);
  });

  it("sets nothing for a pick that already reads", () => {
    expect(applyAnyway(solid("#0B0D12"), "dark").solid.dark.acceptedLowContrast).toBe(false);
  });

  it("is cleared by a change of color", () => {
    const accepted = applyAnyway(low(), "dark");
    expect(setSolid(accepted, "dark", "#5A6ACA").solid.dark.acceptedLowContrast).toBe(false);
  });

  it("is cleared when the pick reaches 4.5:1, by a safer shade or by choosing a safe color", () => {
    const accepted = applyAnyway(low(), "dark");
    const safer = applySaferShade(accepted, "dark");
    expect(backgroundReadability(safer, "dark")!.worst).toBeGreaterThanOrEqual(4.5);
    expect(safer.solid.dark.acceptedLowContrast).toBe(false);
    expect(setSolid(accepted, "dark", "#0B0D12").solid.dark.acceptedLowContrast).toBe(false);
  });

  it("is cleared for a gradient by a stop or by the angle", () => {
    let background = setKind(
      setGradient(DEFAULT_BACKGROUND, "dark", { from: "#FFFFFF", to: "#EEEEEE" }),
      "gradient",
    );
    background = applyAnyway(background, "dark");
    expect(background.gradient.dark.acceptedLowContrast).toBe(true);
    expect(setGradient(background, "dark", { angle: 90 }).gradient.dark.acceptedLowContrast).toBe(
      false,
    );
    expect(
      setGradient(background, "dark", { to: "#EFEFEF" }).gradient.dark.acceptedLowContrast,
    ).toBe(false);
    expect(swapGradient(background, "dark").gradient.dark.acceptedLowContrast).toBe(false);
    const swapped = swapGradient(
      setGradient(DEFAULT_BACKGROUND, "dark", { from: "#101010", to: "#202020" }),
      "dark",
    );
    expect(swapped.gradient.dark).toMatchObject({ from: "#202020", to: "#101010" });
  });

  it("stays set when the same shade, preset or angle is picked again, and for a swap of equal stops", () => {
    const accepted = applyAnyway(low(), "dark");
    const color = accepted.solid.dark.color;
    expect(setSolid(accepted, "dark", color.toLowerCase()).solid.dark.acceptedLowContrast).toBe(
      true,
    );
    expect(isApplied(setSolid(accepted, "dark", color), "dark")).toBe(true);
    let gradient = setKind(
      setGradient(DEFAULT_BACKGROUND, "dark", { from: "#FFFFFF", to: "#EEEEEE" }),
      "gradient",
    );
    gradient = applyAnyway(gradient, "dark");
    const { from, to, angle } = gradient.gradient.dark;
    expect(
      setGradient(gradient, "dark", { from: from.toLowerCase(), to, angle }).gradient.dark
        .acceptedLowContrast,
    ).toBe(true);
    expect(setGradient(gradient, "dark", { angle }).gradient.dark.acceptedLowContrast).toBe(true);
    expect(isApplied(setGradient(gradient, "dark", { angle }), "dark")).toBe(true);
    const flat = applyAnyway(
      setKind(
        setGradient(DEFAULT_BACKGROUND, "dark", { from: "#FFFFFF", to: "#FFFFFF" }),
        "gradient",
      ),
      "dark",
    );
    expect(flat.gradient.dark.acceptedLowContrast).toBe(true);
    expect(swapGradient(flat, "dark").gradient.dark.acceptedLowContrast).toBe(true);
  });

  it("stays set across a restart, and does not change the pick", async () => {
    const kept = device();
    (await kept.open()).getState().update(applyAnyway(low(), "dark"));
    await vi.waitFor(() => expect(kept.raw()).toContain("#5A6AC9"));
    const after = (await kept.open()).getState().background;
    expect(after.solid.dark).toEqual({ color: "#5A6AC9", acceptedLowContrast: true });
    expect(isApplied(after, "dark")).toBe(true);
  });
});

describe("what is drawn", () => {
  it("is nothing until something is picked", () => {
    expect(isApplied(DEFAULT_BACKGROUND, "dark")).toBe(false);
    expect(isApplied(DEFAULT_BACKGROUND, "light")).toBe(false);
  });

  it("gives each mode its own pick, and leaves out a mode whose pick is only previewed", () => {
    const both = setSolid(solid("#1D2540"), "light", "#E9EDF7");
    expect(isApplied(both, "dark")).toBe(true);
    expect(isApplied(both, "light")).toBe(true);
    const previewed = setSolid(both, "dark", "#5A6AC9");
    expect(isApplied(previewed, "dark")).toBe(false);
    expect(isApplied(previewed, "light")).toBe(true);
  });

  it("only previews a pick that does not read, until it is applied anyway or made safe", () => {
    const low = solid("#5A6AC9");
    expect(isApplied(low, "dark")).toBe(false);
    expect(isApplied(applyAnyway(low, "dark"), "dark")).toBe(true);
    expect(isApplied(applySaferShade(low, "dark"), "dark")).toBe(true);
  });

  it("draws a gradient at its angle", () => {
    const down = gradientLine(180);
    expect(down.y1).toBeCloseTo(0);
    expect(down.y2).toBeCloseTo(1);
    const across = gradientLine(90);
    expect(across.x1).toBeCloseTo(0);
    expect(across.x2).toBeCloseTo(1);
    const corner = gradientLine(135);
    expect(corner.x1).toBeCloseTo(0);
    expect(corner.y1).toBeCloseTo(0);
    expect(corner.x2).toBeCloseTo(1);
    expect(corner.y2).toBeCloseTo(1);
  });

  it("draws a picture faded by its dim, once one is chosen", () => {
    expect(isApplied(setKind(DEFAULT_BACKGROUND, "picture"), "dark")).toBe(false);
    const picture = setKind(setPicture(DEFAULT_BACKGROUND, { uri: URI, dim: 60 }), "picture");
    expect(isApplied(picture, "dark")).toBe(true);
    expect(layerOpacity(picture)).toBeCloseTo(0.4);
  });
});

describe("the safer pick offered", () => {
  it("is a swatch and the ratio it reaches, at 4.5:1 or more", () => {
    const safe = saferPick(solid("#5A6AC9"), "dark")!;
    expect(safe.colors).toHaveLength(1);
    expect(safe.read.worst).toBeGreaterThanOrEqual(4.5);
    const gradient = saferPick(
      setKind(
        setGradient(DEFAULT_BACKGROUND, "light", { from: "#202020", to: "#303030" }),
        "gradient",
      ),
      "light",
    )!;
    expect(gradient.colors).toHaveLength(2);
    expect(gradient.read.worst).toBeGreaterThanOrEqual(4.5);
  });

  it("is nothing for glow or a picture", () => {
    expect(saferPick(setKind(DEFAULT_BACKGROUND, "glow"), "dark")).toBeNull();
    expect(saferPick(setKind(DEFAULT_BACKGROUND, "picture"), "dark")).toBeNull();
  });
});

describe("a picture whose copy is gone", () => {
  it("goes back to none with the picture fields reset, and keeps the solid and gradient picks", () => {
    const picture = setKind(
      setPicture(setSolid(DEFAULT_BACKGROUND, "dark", "#5A6ACA"), { uri: URI, name: "a.png" }),
      "picture",
    );
    const dropped = withoutPicture(picture);
    expect(dropped.kind).toBe("none");
    expect(dropped.picture).toEqual(DEFAULT_BACKGROUND.picture);
    expect(dropped.solid.dark.color).toBe("#5A6ACA");
    expect(withoutPicture(setKind(picture, "solid")).kind).toBe("solid");
  });
});

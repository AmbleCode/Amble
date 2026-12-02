import { describe, expect, it } from "vitest";
import {
  buildLedges,
  fallStep,
  groundTop,
  hopPosition,
  nextWanderPlan,
  overlapsX,
  reachableLedges,
  resolveLedge,
  type Ledge,
} from "./pet-ledges";

const viewport = { width: 1000, height: 800 };
const PET_W = 90;
const PET_H = 96;

describe("buildLedges", () => {
  it("always has the window floor first, spanning the width the pet fits in", () => {
    const [floor] = buildLedges(PET_W, PET_H, viewport, []);
    expect(floor).toEqual({ left: 0, right: 1000 - PET_W, y: 800 });
  });
  it("adds a perch with room to stand on it", () => {
    const ledges = buildLedges(PET_W, PET_H, viewport, [
      { left: 200, right: 700, top: 600, bottom: 700 },
    ]);
    expect(ledges).toHaveLength(2);
    expect(ledges[1]).toEqual({ left: 200, right: 700 - PET_W, y: 600 });
  });
  it("skips perches that are too narrow, lack headroom, or sit on the floor", () => {
    const ledges = buildLedges(PET_W, PET_H, viewport, [
      { left: 200, right: 250, top: 600, bottom: 700 },
      { left: 200, right: 700, top: 40, bottom: 100 },
      { left: 200, right: 700, top: 795, bottom: 800 },
    ]);
    expect(ledges).toHaveLength(1);
  });
});

describe("resolveLedge", () => {
  const floor: Ledge = { left: 0, right: 900, y: 800 };
  const shelf: Ledge = { left: 200, right: 600, y: 500 };
  const ledges = [floor, shelf];
  it("stands on the shelf when over it and above it", () => {
    expect(resolveLedge(ledges, 300, groundTop(shelf, PET_H), PET_H)).toBe(shelf);
    expect(resolveLedge(ledges, 300, 100, PET_H)).toBe(shelf);
  });
  it("falls past a shelf the pet has walked off", () => {
    expect(resolveLedge(ledges, 700, groundTop(shelf, PET_H), PET_H)).toBe(floor);
  });
  it("does not rise onto a shelf from below it", () => {
    expect(resolveLedge(ledges, 300, groundTop(floor, PET_H), PET_H)).toBe(floor);
  });
});

describe("hopping between ledges", () => {
  const floor: Ledge = { left: 0, right: 900, y: 800 };
  const shelf: Ledge = { left: 200, right: 600, y: 500 };
  const apart: Ledge = { left: 700, right: 800, y: 500 };
  it("reaches only overlapping ledges at another height", () => {
    expect(overlapsX(floor, shelf)).toBe(true);
    expect(overlapsX(shelf, apart)).toBe(false);
    expect(reachableLedges([floor, shelf, apart], shelf)).toEqual([floor]);
    expect(reachableLedges([floor, shelf, apart], floor)).toEqual([shelf, apart]);
  });
  it("hops when the dice say so and walks otherwise", () => {
    const hop = nextWanderPlan([floor, shelf], floor, 100, () => 0, 0.3);
    expect(hop.kind).toBe("hop");
    if (hop.kind === "hop") {
      expect(hop.to).toBe(shelf);
      expect(hop.landingX).toBeGreaterThanOrEqual(shelf.left);
      expect(hop.landingX).toBeLessThanOrEqual(shelf.right);
    }
    const walk = nextWanderPlan([floor, shelf], floor, 100, () => 0.9, 0.3);
    expect(walk.kind).toBe("walk");
  });
  it("only walks when there is nowhere to hop", () => {
    const plan = nextWanderPlan([floor], floor, 100, () => 0, 1);
    expect(plan.kind).toBe("walk");
    if (plan.kind === "walk") {
      expect(plan.target).toBeGreaterThanOrEqual(floor.left);
      expect(plan.target).toBeLessThanOrEqual(floor.right);
    }
  });
  it("arcs up mid-hop and lands exactly on the target", () => {
    const from = { x: 0, y: 400 };
    const to = { x: 100, y: 400 };
    expect(hopPosition(from, to, 0)).toEqual(from);
    expect(hopPosition(from, to, 0.5).y).toBeLessThan(400);
    const end = hopPosition(from, to, 1);
    expect(end.x).toBeCloseTo(100);
    expect(end.y).toBeCloseTo(400);
  });
});

describe("fallStep", () => {
  it("speeds up and lands exactly on the ground without overshooting", () => {
    let y = 0;
    let velocity = 0;
    let landed = false;
    for (let i = 0; i < 600 && !landed; i += 1) {
      ({ y, velocity, landed } = fallStep(y, velocity, 300, 16));
      expect(y).toBeLessThanOrEqual(300);
    }
    expect(landed).toBe(true);
    expect(y).toBe(300);
    expect(velocity).toBe(0);
  });
});

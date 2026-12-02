import { describe, expect, it } from "vitest";
import {
  CODEX_STATE_ROWS,
  frameCount,
  petStateForBot,
  rowForState,
  sheetLayout,
} from "./pet-sheet";

describe("sheetLayout", () => {
  it("reads current petdex sheets as 8 columns x 9 rows", () => {
    const layout = sheetLayout(1536, 1872);
    expect(layout.columns).toBe(8);
    expect(layout.rows).toBe(CODEX_STATE_ROWS);
  });
  it("reads older sheets as 9 columns x 8 rows with the legacy order", () => {
    const layout = sheetLayout(1728, 1664);
    expect(layout.columns).toBe(9);
    expect(rowForState("run", layout)).toBe(2);
    expect(rowForState("jump", layout)).toBe(5);
  });
});

describe("rowForState", () => {
  const layout = sheetLayout(1536, 1872);
  it("maps each state onto its petdex row", () => {
    expect(rowForState("idle", layout)).toBe(0);
    expect(rowForState("wave", layout)).toBe(3);
    expect(rowForState("jump", layout)).toBe(4);
    expect(rowForState("failed", layout)).toBe(5);
    expect(rowForState("waiting", layout)).toBe(6);
    expect(rowForState("run", layout)).toBe(7);
    expect(rowForState("review", layout)).toBe(8);
  });
  it("falls back to idle when a sheet has no such row", () => {
    expect(rowForState("waiting", sheetLayout(1728, 1664))).toBe(0);
  });
  it("steps at most six frames and never more than the sheet has", () => {
    expect(frameCount(layout)).toBe(6);
    expect(frameCount({ columns: 3, rows: CODEX_STATE_ROWS })).toBe(3);
  });
});

describe("petStateForBot", () => {
  it("waits for the person before anything else", () => {
    expect(petStateForBot({ status: "running", pendingPermissions: 1 })).toBe("waiting");
  });
  it("shows failure, work and rest from the agent's own status", () => {
    expect(petStateForBot({ status: "error", pendingPermissions: 0 })).toBe("failed");
    expect(petStateForBot({ status: "running", pendingPermissions: 0 })).toBe("run");
    expect(petStateForBot({ status: "initializing", pendingPermissions: 0 })).toBe("run");
    expect(petStateForBot({ status: "idle", pendingPermissions: 0 })).toBe("idle");
    expect(petStateForBot({ status: "closed", pendingPermissions: 0 })).toBe("idle");
    expect(petStateForBot({ status: undefined, pendingPermissions: 0 })).toBe("idle");
  });
});

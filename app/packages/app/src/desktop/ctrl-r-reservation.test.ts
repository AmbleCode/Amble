import { afterEach, describe, expect, it, vi } from "vitest";
import { acquireCtrlRReservation, resetCtrlRReservationForTest } from "./ctrl-r-reservation";

describe("acquireCtrlRReservation", () => {
  afterEach(() => {
    resetCtrlRReservationForTest();
    delete (globalThis as { window?: unknown }).window;
  });

  it("ref-counts focus across composer and terminal so menu Ctrl+R stays reserved until the last releases", () => {
    const setReserveCtrlR = vi.fn().mockResolvedValue(undefined);
    (globalThis as { window?: unknown }).window = {
      ambleDesktop: { menu: { setReserveCtrlR } },
    };

    const releaseFirst = acquireCtrlRReservation();
    expect(setReserveCtrlR).toHaveBeenCalledTimes(1);
    expect(setReserveCtrlR).toHaveBeenLastCalledWith(true);

    const releaseSecond = acquireCtrlRReservation();
    expect(setReserveCtrlR).toHaveBeenCalledTimes(1);

    releaseFirst();
    expect(setReserveCtrlR).toHaveBeenCalledTimes(1);

    // Calling release twice is a no-op.
    releaseFirst();
    expect(setReserveCtrlR).toHaveBeenCalledTimes(1);

    releaseSecond();
    expect(setReserveCtrlR).toHaveBeenCalledTimes(2);
    expect(setReserveCtrlR).toHaveBeenLastCalledWith(false);
  });
});

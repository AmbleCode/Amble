/**
 * The wire carries whole wheel notches, one notch per 100 CSS pixels. A mouse
 * notch reports one large delta and a trackpad reports many small ones, so
 * turning every event into at least one notch overshoots on a trackpad.
 *
 * A new gesture or a large delta moves at once. Small deltas that follow
 * accumulate until they add up to a notch. Self-contained, so the authored
 * native page can embed it.
 */
export function createWheelStepper(nowMs: () => number = Date.now) {
  const NOTCH_PX = 100;
  const WHOLE_NOTCH_PX = 50;
  const MAX_STEPS = 4;
  const GESTURE_IDLE_MS = 250;
  const axis = () => ({ carry: 0, at: -Infinity, sign: 0 });
  const horizontal = axis();
  const vertical = axis();
  const step = (state: ReturnType<typeof axis>, delta: number, mode: number): number => {
    if (!Number.isFinite(delta) || delta === 0) return 0;
    // `deltaMode` 1 counts lines (three to a notch) and 2 counts pages.
    let unit = 1;
    if (mode === 1) unit = NOTCH_PX / 3;
    else if (mode === 2) unit = NOTCH_PX;
    const sign = delta > 0 ? 1 : -1;
    const size = Math.abs(delta * unit);
    const at = nowMs();
    const fresh = sign !== state.sign || at - state.at > GESTURE_IDLE_MS;
    state.at = at;
    state.sign = sign;
    let count: number;
    if (fresh || size >= WHOLE_NOTCH_PX) {
      count = Math.max(1, Math.round(size / NOTCH_PX));
      state.carry = 0;
    } else {
      state.carry += size;
      count = Math.floor(state.carry / NOTCH_PX);
      state.carry -= count * NOTCH_PX;
    }
    return count === 0 ? 0 : -sign * Math.min(MAX_STEPS, count);
  };
  return (deltaX: number, deltaY: number, deltaMode = 0) => ({
    dx: step(horizontal, deltaX, deltaMode),
    dy: step(vertical, deltaY, deltaMode),
  });
}

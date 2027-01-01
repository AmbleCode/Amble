/**
 * Switches for the two watch previews (ADR-0080, ADR-0081).
 *
 * Apple Watch is on unless `LYRE_NATIVE_WATCH_PREVIEW` turns it off: a new install has no way to
 * set a variable. Wear OS stays opt-in. `LYRE_NATIVE_WATCH_PREVIEW=1` predates the Wear preview
 * and enabled both, and keeps that meaning when `LYRE_NATIVE_WEAR_PREVIEW` is absent.
 */
export function watchPreviewEnabled(environment: NodeJS.ProcessEnv): boolean {
  const watch = environment.LYRE_NATIVE_WATCH_PREVIEW;
  return watch === undefined || watch === "1";
}

export function wearPreviewEnabled(environment: NodeJS.ProcessEnv): boolean {
  const wear = environment.LYRE_NATIVE_WEAR_PREVIEW;
  return wear === "1" || (wear === undefined && environment.LYRE_NATIVE_WATCH_PREVIEW === "1");
}

/**
 * Switches for the two watch previews (ADR-0080, ADR-0081).
 *
 * Both are on unless their variable turns them off: a new install has no way to set one.
 */
export function watchPreviewEnabled(environment: NodeJS.ProcessEnv): boolean {
  const watch = environment.LYRE_NATIVE_WATCH_PREVIEW;
  return watch === undefined || watch === "1";
}

export function wearPreviewEnabled(environment: NodeJS.ProcessEnv): boolean {
  const wear = environment.LYRE_NATIVE_WEAR_PREVIEW;
  return wear === undefined || wear === "1";
}

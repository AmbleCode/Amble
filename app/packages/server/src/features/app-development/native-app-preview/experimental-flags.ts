/**
 * Independent experimental switches for the two watch previews (ADR-0080, ADR-0081).
 *
 * `AMBLE_NATIVE_WATCH_PREVIEW` predates the Wear OS preview and enabled both. It keeps that
 * meaning when the Wear-specific switch is absent, so an existing Mac setup does not change.
 * `AMBLE_NATIVE_WEAR_PREVIEW` controls only Wear OS; set it to anything other than "1" (for
 * example "0") to keep Wear off while Apple Watch stays on.
 */
export function watchPreviewEnabled(environment: NodeJS.ProcessEnv): boolean {
  return environment.AMBLE_NATIVE_WATCH_PREVIEW === "1";
}

export function wearPreviewEnabled(environment: NodeJS.ProcessEnv): boolean {
  const wear = environment.AMBLE_NATIVE_WEAR_PREVIEW;
  return wear === "1" || (wear === undefined && watchPreviewEnabled(environment));
}

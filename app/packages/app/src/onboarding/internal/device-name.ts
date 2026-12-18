/** The host's limit on a saved computer name (`displayName` in the daemon config schema). */
export const DEVICE_NAME_MAX_LENGTH = 80;

/**
 * The name as the host will advertise it (server `sanitizeHostDisplayName`): control characters
 * become spaces, runs of whitespace collapse, ends are trimmed and the length is capped. Empty
 * means there is no usable name.
 */
export function normalizeDeviceName(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, DEVICE_NAME_MAX_LENGTH)
  );
}

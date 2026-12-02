/**
 * The stored picture behind each imported pet's `blob:` address on this device.
 *
 * The desktop app's content policy does not let a page fetch a `blob:` address (connect-src has no
 * `blob:`), and that is deliberate. So code that needs an imported sheet's bytes, such as the
 * pop-out pet window, reads the Blob kept here instead of fetching its address. Images may still
 * show a `blob:` address directly (img-src allows it).
 *
 * An entry lives exactly as long as its address: it is added when the address is made and dropped
 * when the address is revoked, so it keeps nothing alive that the address did not already.
 */
const held = new Map<string, Blob>();

export function createPetSheetUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  held.set(url, blob);
  return url;
}

export function revokePetSheetUrl(url: string): void {
  held.delete(url);
  URL.revokeObjectURL(url);
}

/** The picture behind an address made by createPetSheetUrl, or null for any other address. */
export function petSheetBlob(url: string): Blob | null {
  return held.get(url) ?? null;
}

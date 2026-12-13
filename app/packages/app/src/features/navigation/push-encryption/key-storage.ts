/** Web and desktop get no remote pushes, so they keep no keys. */
export const pushEncryptionSupported = false;

export async function readStoredPushKeyRing(): Promise<string | null> {
  return null;
}

export async function writeStoredPushKeyRing(_value: string): Promise<void> {
  throw new Error("Encrypted notifications are available on phones only");
}

export function randomBytes(_count: number): Uint8Array {
  throw new Error("Encrypted notifications are available on phones only");
}

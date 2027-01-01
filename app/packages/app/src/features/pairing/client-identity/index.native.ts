import * as SecureStore from "expo-secure-store";
import { withLegacyKeyFallback } from "../../../storage/legacy-key-fallback";
export { identityRequest } from "./request";
import { createSigningIdentity, identityFromSeed } from "@getpaseo/relay/e2ee";
const name = "amble.client.signing-identity.v1";
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
// An install that already has an identity under the former key keeps it: paired computers know it.
const identities = withLegacyKeyFallback({
  getItem: (key: string) => SecureStore.getItemAsync(key, options),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value, options),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key, options),
});
let pending: Promise<ReturnType<typeof identityFromSeed>> | undefined;
export function installationIdentity() {
  return (pending ??= (async () => {
    try {
      if (!(await SecureStore.isAvailableAsync())) throw new Error();
      const saved = await identities.getItem(name);
      if (saved !== null) return identityFromSeed(saved);
      const key = createSigningIdentity();
      await identities.setItem(name, key.seed);
      if ((await identities.getItem(name)) !== key.seed) throw new Error();
      return key;
    } catch {
      pending = undefined;
      throw new Error("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
    }
  })());
}

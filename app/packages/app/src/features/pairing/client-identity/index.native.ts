import * as SecureStore from "expo-secure-store";
export { identityRequest } from "./request";
import { createSigningIdentity, identityFromSeed } from "@getpaseo/relay/e2ee";
const name = "lyre.client.signing-identity.v1";
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let pending: Promise<ReturnType<typeof identityFromSeed>> | undefined;
export function installationIdentity() {
  return (pending ??= (async () => {
    try {
      if (!(await SecureStore.isAvailableAsync())) throw new Error();
      const saved = await SecureStore.getItemAsync(name, options);
      if (saved !== null) return identityFromSeed(saved);
      const key = createSigningIdentity();
      await SecureStore.setItemAsync(name, key.seed, options);
      if ((await SecureStore.getItemAsync(name, options)) !== key.seed) throw new Error();
      return key;
    } catch {
      pending = undefined;
      throw new Error("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
    }
  })());
}

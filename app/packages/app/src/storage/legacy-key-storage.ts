import AsyncStorage from "@react-native-async-storage/async-storage";
import { withLegacyKeyFallback } from "./legacy-key-fallback";

export {
  previousStorageKeys,
  withLegacyKeyFallback,
  type LegacyKeyStorageBase,
} from "./legacy-key-fallback";

/** AsyncStorage that finds data written under the pre-rename keys. */
const LegacyKeyAsyncStorage = withLegacyKeyFallback(AsyncStorage);
export default LegacyKeyAsyncStorage;

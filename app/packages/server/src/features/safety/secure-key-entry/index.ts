export {
  SecureKeyEntry,
  SECURE_KEYS_ID_PREFIX,
  SECURE_KEYS_METADATA_KEY,
  SECURE_KEYS_PROMPT_NAME,
  type SecureKeyResponder,
} from "./service.js";
export { registerSecureKeyToolInScope } from "./tool.js";
export { createSecureKeyEntry, mayEnterKeys, noteMessageSender } from "./host.js";

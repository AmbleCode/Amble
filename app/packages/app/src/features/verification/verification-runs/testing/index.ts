/** Pure fixtures for consumers' integration tests; no host or provider is started. */
export { verificationFixture, verificationScope } from "../fixtures";
export function verificationMemoryStorage() {
  let raw: string | null = null;
  return {
    getItem: (_key: string) => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
    removeItem: (_key: string) => {
      raw = null;
    },
  };
}

import type { OAuthProvider } from "../oauth-redirect";
export interface WebAccountOAuthPort {
  startProvider(input: {
    provider: OAuthProvider;
    state: string;
    challenge: string;
  }): Promise<string>;
  openBilling?(url: string): Promise<void>;
  cancel(): void;
}
let selected: WebAccountOAuthPort | undefined;
/** Explicit embedding lifetime. Ordinary browser/native owners remain unchanged. */
export function installWebAccountOAuthPort(port: WebAccountOAuthPort): () => void {
  if (selected) throw new Error("ACCOUNT_REQUEST_INVALID");
  selected = port;
  return () => {
    if (selected === port) {
      selected.cancel();
      selected = undefined;
    }
  };
}
export const getWebAccountOAuthPort = () => selected;

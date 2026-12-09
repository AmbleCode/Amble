// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { WindowOpenHandlerResponse, HandlerDetails } from "electron";

interface ExternalUrlOwner {
  open(url: string): Promise<void>;
}

const EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

const asExternalUrl = (input: unknown): URL | undefined => {
  if (typeof input !== "string" || !URL.canParse(input)) return undefined;
  const candidate = new URL(input);
  return EXTERNAL_PROTOCOLS.has(candidate.protocol) ? candidate : undefined;
};

export function createExternalUrlOpener(owner: ExternalUrlOwner) {
  return {
    async open(candidate: unknown): Promise<void> {
      const url = asExternalUrl(candidate);
      if (url === undefined) {
        throw new Error("Only web and mail links can open externally.");
      }
      return owner.open(url.href);
    },

    handleWindowOpen(
      { url, postBody }: HandlerDetails,
      onError: (error: unknown) => void,
    ): WindowOpenHandlerResponse {
      const externalUrl = asExternalUrl(url);
      // A form submission or a non-web pop-up is refused rather than opened inside the app.
      // Mail links open only through `open`, which the app calls itself.
      if (externalUrl && externalUrl.protocol !== "mailto:" && !postBody)
        void owner.open(externalUrl.href).catch(onError);
      return { action: "deny" };
    },
  };
}

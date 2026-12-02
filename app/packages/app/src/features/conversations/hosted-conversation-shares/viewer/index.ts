import { createConversationSharesTransport } from "@getpaseo/client/conversation-shares";
import { publicAccountConfig } from "@/features/account-billing/account/public/index";

/** Public configuration only: constructing the reader does not initialize an account or host. */
export function createSessionLinkViewerClient() {
  const config = publicAccountConfig(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  return {
    async resolve(input: { id: string; secret: string; signal: AbortSignal }) {
      if (!config) throw new Error("SESSION_LINK_SETUP_REQUIRED");
      return createConversationSharesTransport({
        projectUrl: config.url,
        publishableKey: config.key,
      }).resolve(input);
    },
  };
}

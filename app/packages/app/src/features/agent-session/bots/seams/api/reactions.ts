// Reactions on chat messages. Amble shows them in the chat itself; a shared screen lists none.
import type {
  ListReactionsParams,
  ReactionPage,
} from "../../upstream/base/mobile/src/api/generated/model";

export async function listReactions(
  _organizationId: string,
  _params: ListReactionsParams,
): Promise<ReactionPage> {
  return { reactions: [], nextCursor: null };
}

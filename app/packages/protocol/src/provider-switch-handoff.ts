/**
 * The history a provider switch carries to the new provider. It is context for that provider, not
 * something the person attached, so hosts do not store it on the message and clients do not show
 * it. A chat history the person attaches themselves does not start this way.
 */
export const PROVIDER_SWITCH_HANDOFF_OPENING =
  "<chat-history-summary>\nChat history from this Paseo conversation before switching from ";

export function isProviderSwitchHandoff(attachment: object): boolean {
  return (
    "contextKind" in attachment &&
    attachment.contextKind === "chat_history" &&
    "text" in attachment &&
    typeof attachment.text === "string" &&
    attachment.text.startsWith(PROVIDER_SWITCH_HANDOFF_OPENING)
  );
}

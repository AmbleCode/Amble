/** Host-attributed prompt provenance. Clients cannot supply the principal or sender. */
export interface PromptNotificationSource {
  principalId: string;
  clientId: string;
  queued?: boolean;
}

export function promptNotificationSource(input: {
  clientId: string;
  principalId?: string;
  developer?: { principalId: string };
}): PromptNotificationSource {
  return {
    clientId: input.clientId,
    principalId: input.principalId ?? input.developer?.principalId ?? "owner",
  };
}

export function isOwnPrompt(
  sources: readonly PromptNotificationSource[],
  principalId: string,
  clientId: string,
): boolean {
  return sources.some(
    (source) => source.principalId === principalId && source.clientId === clientId,
  );
}

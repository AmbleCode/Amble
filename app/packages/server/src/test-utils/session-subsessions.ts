/**
 * Several Session tests build the object by hand with `Object.create(Session.prototype)`. Session now
 * composes sub-sessions in its constructor, so those fixtures need inert stand-ins for the ones the
 * test is not about; otherwise dispatch reads a member that was never built.
 */
const INERT_SUBSESSION = {
  dispatch: () => undefined,
  isResponse: () => false,
  allowed: () => true,
};

const COMPOSED_SUBSESSIONS = [
  "songSession",
  "remoteModelsSession",
  "nativePreviewSession",
  "aiGatewaySession",
] as const;

export function withInertSubsessions<T extends object>(session: T): T {
  const target = session as Record<string, unknown>;
  for (const key of COMPOSED_SUBSESSIONS) {
    if (target[key] === undefined) target[key] = { ...INERT_SUBSESSION };
  }
  return session;
}

/**
 * Unrelated feature capabilities stay denied unless a fixture explicitly admits them: any
 * `allows*` probe the status payload reads that the fixture did not name answers `false`.
 */
export function createServerInfoSessionStub<T extends object>(overrides: T) {
  const known = {
    getHostSourceId: () => "host",
    allowsBotPages: () => false,
    allowsBotCapability: () => false,
    allowsScheduleRunCancellation: () => false,
    allowsCloudCheckpoints: () => false,
    supports: () => true,
    ...overrides,
  };
  return new Proxy(known, {
    get(target, property, receiver) {
      if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
      if (typeof property === "string" && property.startsWith("allows")) return () => false;
      return undefined;
    },
  }) as typeof known;
}

/** The status payload takes the connection, not the bare session; it reads only `session` and `authMethod`. */
export function createServerInfoConnectionStub<T extends object>(overrides: T) {
  return { session: createServerInfoSessionStub(overrides) };
}

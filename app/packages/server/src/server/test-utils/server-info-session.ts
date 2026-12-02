/**
 * Unrelated feature capabilities stay denied unless a fixture explicitly admits them: any
 * `allows*` probe the status payload reads that the fixture did not name answers `false`.
 */
export function createServerInfoSessionStub<T extends object>(overrides: T) {
  const known = {
    getHostSourceId: () => "host",
    allowsSongPages: () => false,
    allowsSongCapability: () => false,
    allowsScheduleRunCancellation: () => false,
    allowsCloudCheckpoints: () => false,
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

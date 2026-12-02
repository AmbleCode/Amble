// The relay service is not part of this repository, so the profile that needs a local relay
// cannot run here.
export interface LocalAmbleRelay {
  readonly endpoint: string;
  readonly port: number;
  start(): Promise<void>;
  stop(): Promise<void>;
  close(): Promise<void>;
}

export async function startLocalAmbleRelay(): Promise<LocalAmbleRelay> {
  throw new Error("E2E_RELAY_UNAVAILABLE: this repository does not include a relay service");
}

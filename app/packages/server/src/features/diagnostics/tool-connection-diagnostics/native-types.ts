import type { NativeMcpState } from "@getpaseo/protocol/tool-connection-diagnostics";

/** An already loaded native connection. Identity is never serialized or inferred from a name. */
export interface NativeMcpSession {
  runtime: object;
  sessionId: string;
  current(): boolean;
  read(name: string, assertCurrent: () => void, signal: AbortSignal): Promise<NativeMcpState>;
  reconnect?(name: string, assertCurrent: () => void, signal: AbortSignal): Promise<void>;
}
export interface NativeMcpBinding {
  provider: string;
  current(): boolean;
  read(assertCurrent: () => void, signal: AbortSignal): Promise<NativeMcpState>;
  reconnect?(assertCurrent: () => void, signal: AbortSignal): Promise<void>;
}

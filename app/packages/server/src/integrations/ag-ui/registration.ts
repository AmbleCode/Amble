import type { ProviderRegistration, ProviderStatus } from "@getpaseo/plugin/server/provider";
import type { Logger } from "pino";
import { createAgUiConfigStore, savedEndpoint, type AgUiSavedProvider } from "./config.js";
import { createAgUiCredentialStore } from "./credential-store.js";
import { createAgUiConnection, type AgUiConnectionOptions } from "./connection.js";
import type { AddressResolver } from "./endpoint-policy.js";
import { AG_UI_DIAGNOSTIC_CODES, AgUiError, type AgUiDiagnosticCode } from "./errors.js";
import { createGuardedFetch, type AgUiLimits } from "./guarded-fetch.js";

export interface AgUiRegistrationOptions {
  paseoHome: string;
  logger: Logger;
  resolver?: AddressResolver;
  limits?: Partial<AgUiLimits>;
  connection?: Partial<Pick<AgUiConnectionOptions, "limits" | "bounds" | "createAgent">>;
  /** How long a connection test result is reused. */
  probeTtlMs?: number;
  probeTimeoutMs?: number;
  now?: () => number;
}

const PROBE_OK_MS = 10 * 60_000;
const PROBE_FAIL_MS = 60_000;

/** The disclosure sentence every surface that names this provider carries (ADR-0005 Tier 2). */
export function remoteAgentDisclosure(hostPort: string): string {
  return `This Bot runs on an agent at ${hostPort}. Amble sends it your conversation, including tool results. Amble cannot see or limit what the agent does on its own.`;
}

function checkSaved(saved: AgUiSavedProvider): { url: string; hostPort: string } {
  const { endpoint } = savedEndpoint(saved);
  if (saved.confirmedUrl !== endpoint.url) {
    throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.DISCLOSURE_UNCONFIRMED);
  }
  return { url: endpoint.url, hostPort: endpoint.hostPort };
}

export type AgUiProbeOutcome = "ok" | AgUiDiagnosticCode;

/** What the host knows about a provider without touching the network. */
export interface AgUiProviderAvailability {
  availability: "untested" | "available" | "unavailable";
  code: AgUiDiagnosticCode | null;
}

export interface AgUiProviderSet {
  registrations: ProviderRegistration[];
  /** The connection test, run now and never from the cache. Its result becomes the provider's status. */
  test(id: string): Promise<AgUiProbeOutcome>;
  /** The last test result or the config diagnostic. No network. */
  peek(id: string): AgUiProviderAvailability;
}

export function createAgUiRegistrations(options: AgUiRegistrationOptions): ProviderRegistration[] {
  return createAgUiProviderSet(options).registrations;
}

/**
 * One plugin-provider registration per saved AG-UI provider. Reads the Owner's host-private
 * config; a provider that fails validation stays listed as unavailable with its diagnostic
 * code and never reaches the network. Other providers are not affected.
 */
export function createAgUiProviderSet(options: AgUiRegistrationOptions): AgUiProviderSet {
  const store = createAgUiConfigStore(options.paseoHome);
  const credentials = createAgUiCredentialStore(options.paseoHome);
  const now = options.now ?? Date.now;
  const registrations: ProviderRegistration[] = [];
  const handles = new Map<
    string,
    { test(): Promise<AgUiProbeOutcome>; peek(): AgUiProviderAvailability }
  >();

  for (const [id, saved] of Object.entries(store.read())) {
    let checked: { url: string; hostPort: string } | undefined;
    let configCode: AgUiDiagnosticCode | undefined;
    try {
      checked = checkSaved(saved);
    } catch (error) {
      configCode = error instanceof AgUiError ? error.code : AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID;
    }
    const host = checked?.hostPort ?? "an unconfirmed address";
    const header = saved.header ?? "Authorization";
    const credentialHeader = () => {
      const token = credentials.read(id);
      if (!token) return null;
      return {
        name: header,
        value: header.toLowerCase() === "authorization" ? `Bearer ${token}` : token,
      };
    };
    const build = (probe: boolean): AgUiConnectionOptions => {
      if (!checked) throw new AgUiError(configCode ?? AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      return {
        providerId: id,
        label: saved.label,
        ...(saved.frameworkLabel ? { frameworkLabel: saved.frameworkLabel } : {}),
        url: checked.url,
        fetch: createGuardedFetch({
          url: checked.url,
          credentialHeader,
          // Read from the file on every connect: taking the confirmation back stops the next one.
          privateNetworkHostPort: () => store.read()[id]?.privateNetworkHost,
          resolver: options.resolver,
          limits: probe
            ? { ...options.limits, connectTimeoutMs: options.probeTimeoutMs ?? 5000 }
            : options.limits,
        }),
        ...options.connection,
      };
    };

    let cached:
      | { at: number; ttl: number; status: ProviderStatus; code: AgUiProbeOutcome }
      | undefined;
    const runProbe = async (): Promise<AgUiProbeOutcome> => {
      const result = await probeEndpoint(build(true), options.probeTimeoutMs ?? 5000);
      const status: ProviderStatus =
        result === "ok"
          ? { available: true, diagnostic: remoteAgentDisclosure(host) }
          : { available: false, diagnostic: result };
      cached = {
        at: now(),
        ttl: result === "ok" ? PROBE_OK_MS : PROBE_FAIL_MS,
        status,
        code: result,
      };
      return result;
    };
    handles.set(id, {
      async test() {
        if (!checked) return configCode ?? AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID;
        return runProbe();
      },
      peek() {
        if (!checked) {
          return {
            availability: "unavailable",
            code: configCode ?? AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID,
          };
        }
        if (!cached) return { availability: "untested", code: null };
        return cached.code === "ok"
          ? { availability: "available", code: null }
          : { availability: "unavailable", code: cached.code };
      },
    });
    registrations.push({
      id,
      label: saved.label,
      description: remoteAgentDisclosure(host),
      requiresConfiguration: false,
      async status(): Promise<ProviderStatus> {
        if (!checked) {
          return {
            available: false,
            diagnostic: configCode ?? AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID,
          };
        }
        if (cached && now() - cached.at < (options.probeTtlMs ?? cached.ttl)) return cached.status;
        await runProbe();
        return cached!.status;
      },
      async connect() {
        const connection = build(false);
        options.logger.info({ provider: id, host }, "Opening AG-UI provider connection");
        return createAgUiConnection(connection);
      },
    });
  }
  return {
    registrations,
    test: async (id) => {
      const handle = handles.get(id);
      if (!handle) throw new AgUiError(AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID);
      return handle.test();
    },
    peek: (id) =>
      handles.get(id)?.peek() ?? {
        availability: "unavailable",
        code: AG_UI_DIAGNOSTIC_CODES.CONFIG_INVALID,
      },
  };
}

/**
 * Connection test: one fixed one-line message, no user content, a short deadline. Ready only
 * if the endpoint answers with a valid AG-UI stream.
 */
export async function probeEndpoint(
  connection: AgUiConnectionOptions,
  timeoutMs: number,
): Promise<"ok" | AgUiDiagnosticCode> {
  const { HttpAgent } = await import("@ag-ui/client");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  const agent = connection.createAgent
    ? undefined
    : new HttpAgent({ url: connection.url, fetch: connection.fetch });
  const source = connection.createAgent?.({ url: connection.url, fetch: connection.fetch });
  const input = {
    threadId: "probe",
    runId: "probe",
    messages: [{ id: "probe", role: "user", content: "ping" }],
    tools: [],
    context: [],
    forwardedProps: {},
  };
  try {
    return await new Promise<"ok" | AgUiDiagnosticCode>((resolve) => {
      const observable = source ? source.run(input) : agent!.run(input as never);
      const subscription = (observable as ReturnType<NonNullable<typeof source>["run"]>).subscribe({
        next: (event) => {
          const type = (event as { type?: unknown } | null)?.type;
          resolve(typeof type === "string" ? "ok" : AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR);
        },
        error: (error) =>
          resolve(error instanceof AgUiError ? error.code : AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR),
        complete: () => resolve(AG_UI_DIAGNOSTIC_CODES.PROTOCOL_ERROR),
      });
      controller.signal.addEventListener(
        "abort",
        () => {
          subscription.unsubscribe();
          resolve(AG_UI_DIAGNOSTIC_CODES.TIMEOUT);
        },
        { once: true },
      );
    });
  } finally {
    clearTimeout(timer);
    agent?.abortController.abort();
    source?.abort();
  }
}

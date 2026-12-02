import { z } from "zod";

// COMPAT(agUiProviders, ADR-0183): the Owner's AG-UI agent endpoints. Optional and Owner-only. A host
// without the feature advertises no flag and receives no request; a client without it never sends
// one. The key goes in one direction only: `set_key` carries it to the host, and no response, view,
// event or error carries it back. A view names the host and port, never the full address.

export const AG_UI_PROVIDER_ID_PATTERN = /^ag-ui-[a-z0-9][a-z0-9-]{0,47}$/;
export const AG_UI_MAX_PROVIDERS = 20;
export const AG_UI_MAX_KEY = 8192;

export const AgUiProviderIdSchema = z.string().regex(AG_UI_PROVIDER_ID_PATTERN);

export const AgUiProvidersRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("save"),
    id: AgUiProviderIdSchema,
    label: z.string().trim().min(1).max(80),
    /** https to a public host or loopback. Omit on an existing endpoint to keep its saved address. */
    url: z.string().min(1).max(2048).optional(),
    frameworkLabel: z.string().trim().max(40).optional(),
    /** The header that carries the key. Omit for Authorization with a Bearer value. */
    header: z.string().max(64).optional(),
    /** The Owner's confirmation that the conversation leaves this computer. Send only when checked. */
    confirmDisclosure: z.boolean().optional(),
    /**
     * true: the Owner confirmed this exact host:port is on their own network. false: take it back.
     * Omit to keep an earlier confirmation while the host and port are unchanged.
     */
    confirmPrivateNetwork: z.boolean().optional(),
  }),
  /** Write-only. Printable ASCII, no spaces. Replaces any saved key. */
  z.strictObject({
    action: z.literal("set_key"),
    id: AgUiProviderIdSchema,
    key: z.string().min(1).max(AG_UI_MAX_KEY),
  }),
  z.strictObject({ action: z.literal("clear_key"), id: AgUiProviderIdSchema }),
  z.strictObject({ action: z.literal("remove"), id: AgUiProviderIdSchema }),
  /** The connection test: one fixed message, no conversation, a short deadline. */
  z.strictObject({ action: z.literal("test"), id: AgUiProviderIdSchema }),
]);

export const AgUiProviderViewSchema = z.object({
  id: AgUiProviderIdSchema,
  label: z.string().max(80),
  /** Host and port only. Never the path, query or any key. */
  host: z.string().max(300),
  frameworkLabel: z.string().max(40).optional(),
  header: z.string().max(64).optional(),
  hasCredential: z.boolean(),
  disclosureConfirmed: z.boolean(),
  privateNetworkConfirmed: z.boolean(),
  /** untested until a connection test has run; never available from saved config alone. */
  availability: z.enum(["untested", "available", "unavailable"]),
  /** A stable AGUI_* diagnostic code when unavailable; null otherwise. */
  code: z.string().max(80).nullable(),
});

export const AgUiProvidersResultSchema = z.object({
  type: z.literal("providers"),
  providers: z.array(AgUiProviderViewSchema).max(AG_UI_MAX_PROVIDERS),
  /** Set by a `test`: the endpoint tested and its outcome, "ok" or a diagnostic code. */
  tested: z.object({ id: AgUiProviderIdSchema, outcome: z.string().max(80) }).optional(),
});

export type AgUiProvidersRequest = z.infer<typeof AgUiProvidersRequestSchema>;
export type AgUiProviderViewWire = z.infer<typeof AgUiProviderViewSchema>;
export type AgUiProvidersResult = z.infer<typeof AgUiProvidersResultSchema>;

export const AgUiProvidersSessionRequestSchema = z.strictObject({
  type: z.literal("agui.providers.manage.request"),
  requestId: z.string().min(1).max(200),
  request: AgUiProvidersRequestSchema,
});
export const AgUiProvidersSessionResponseSchema = z.strictObject({
  type: z.literal("agui.providers.manage.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: AgUiProvidersResultSchema.nullable(),
    /** An AGUI_* diagnostic code, or AGUI_UNAVAILABLE. Never carries a key, an address or remote text. */
    error: z.string().max(80).nullable(),
  }),
});

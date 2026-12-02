# AI gateway (user-owned)

Probes an OpenAI-compatible gateway the user runs, so Amble can offer its models as a
custom provider without bundling or hosting the gateway. The code assumes only the OpenAI `/v1/models` shape.

`probeAiGateway` normalizes the address to an OpenAI base URL (`/v1` appended unless
already present), requests `/models` with an optional bearer key, and returns
`reachable | unauthorized | unreachable` plus a deduplicated model list. It never throws:
an unreachable or unparseable gateway is a rendered result. Bounds: http/https only, no
redirects, 10s timeout, 2 MiB body cap, 2000-model cap with a truncation flag. A key that
cannot be sent as an HTTP header is rejected before any request; supplied keys are
redacted from transport exceptions.

Gateway model rows carry more than identity. The probe parses `context_length`,
`max_input_tokens`, `max_output_tokens` and `capabilities.{tool_calling,reasoning,thinking}`
into an internal detail type for the provider (positive integers only). The RPC response
strips models back to `{ id, ownedBy }`, so the wire contract stays the protocol schema.

The host performs the request through `server/ai-gateway/session.ts`; the RPC pair
`aigateway.probe.request` / `aigateway.probe.response` requires `daemon.manage`. The host
advertises `server_info.features.aiGateway`.

Amble stores no upstream provider credential and mirrors no catalog: routing, free-tier
availability, provider terms, key custody and gateway updates stay with the operator.

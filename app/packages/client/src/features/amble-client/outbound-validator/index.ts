import type { OutboundValidationResult } from "../../../daemon-protocol-codec.js";

type OutboundMessageValidator =
  typeof import("@getpaseo/protocol/validation/ws-outbound").validateWSOutboundMessage;

// Keep the full, unchanged protocol validator in an async Metro chunk. Share only
// module loading: each connection still owns its deadline, transport and auth.
let validator: OutboundMessageValidator | undefined;
let loading: Promise<OutboundMessageValidator> | undefined;

/** The pending load, or undefined once the validator is ready (so reconnects stay synchronous). */
export function loadOutboundValidator(): Promise<unknown> | undefined {
  if (validator) return undefined;
  loading ??= import("@getpaseo/protocol/validation/ws-outbound").then(
    ({ validateWSOutboundMessage }) => {
      validator = validateWSOutboundMessage;
      return validateWSOutboundMessage;
    },
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

/** A message that arrives without a loaded validator is refused, never passed on unchecked. */
export function validateOutboundMessage(input: unknown): OutboundValidationResult {
  if (!validator) return { success: false, error: { message: "Outbound validator unavailable" } };
  return validator(input);
}

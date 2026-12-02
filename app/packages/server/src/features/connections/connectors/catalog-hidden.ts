/**
 * Catalogue entries left off the app list for the time being (owner decision 2026-11-29): no
 * connection to the app has been validated and no known good example shows that Amble's sign-in
 * would work. Their definitions stay in the catalogue, so a saved connection keeps working and
 * stays removable. To list an app again, delete its row here and update the evidence record in
 * docs/research/connector-evidence-20261129.md.
 */
export type HiddenConnectorReason =
  /** The vendor, or an admin in the vendor's settings, has to approve the client first. */
  | "client-approval"
  /** The vendor needs a callback address that Amble's sign-in does not use. */
  | "callback-address"
  /** Only hosted web assistants, with their own callback addresses, are documented. */
  | "web-assistants-only"
  /** The documented sign-in for the listed address is not the one the entry offers. */
  | "sign-in-mismatch"
  /** Nothing reviewed shows a client connecting to the listed address. */
  | "no-evidence";

export const HIDDEN_CONNECTORS: Readonly<Record<string, HiddenConnectorReason>> = {
  avoma: "web-assistants-only",
  "cockroachdb-cloud": "client-approval",
  figma: "client-approval",
  greenhouse: "client-approval",
  hibob: "client-approval",
  hygraph: "sign-in-mismatch",
  "incident-io": "client-approval",
  meetgeek: "web-assistants-only",
  mintlify: "client-approval",
  semrush: "client-approval",
  slack: "callback-address",
  vimeo: "web-assistants-only",
  "zoho-projects": "no-evidence",
};

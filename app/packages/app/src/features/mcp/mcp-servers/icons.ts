// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { McpServerTransport } from "./paste-transport";

/**
 * Which glyph a row leads with. A program on this computer and a URL somewhere else are
 * different things and should not look the same, so the choice is a named mapping rather
 * than an inline conditional: it is the one thing a reviewer needs to be able to check
 * without rendering, and the browser fixtures cannot draw a glyph to confirm it.
 */
export type McpRowIconName = "terminal" | "globe";

export function transportIconName(transport: McpServerTransport): McpRowIconName {
  return transport === "stdio" ? "terminal" : "globe";
}

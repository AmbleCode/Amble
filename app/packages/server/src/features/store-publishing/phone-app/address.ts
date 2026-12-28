import { isIP } from "node:net";

export type AddressCheck = "open" | "sign_in" | "not_ready" | "unreachable";

/** A public https address with a host name. Local and numeric addresses are not requested. */
export function publicAppAddress(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname;
    if (isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".")) return null;
    if (/\.(local|localhost|internal|lan|home\.arpa)$/i.test(host)) return null;
    url.search = "";
    url.hash = "";
    const address = url.toString();
    if (address.length > 500) return null;
    return address.endsWith("/") ? address : `${address}/`;
  } catch {
    return null;
  }
}

/** Asks for the page script the way a signed-out phone would. */
export async function checkAddress(
  address: string,
  request: typeof fetch = fetch,
): Promise<AddressCheck> {
  try {
    const response = await request(new URL("amble-phone.js", address), {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    const text = response.ok ? (await response.text()).slice(0, 200) : "";
    if (text.includes("amble-phone")) return "open";
    if ([301, 302, 303, 307, 308, 401, 403].includes(response.status)) return "sign_in";
    return "not_ready";
  } catch {
    return "unreachable";
  }
}

import { Buffer } from "buffer";
export function publicAccountConfig(url?: string, key?: string) {
  if (!url || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) || !key || key.length > 8192)
    return null;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return { url, key };
  try {
    const parts = key.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(),
    );
    if (payload.role === "anon" && payload.ref === new URL(url).hostname.split(".")[0])
      return { url, key };
  } catch {
    /* Only public project credentials belong in a mobile build. */
  }
  return null;
}

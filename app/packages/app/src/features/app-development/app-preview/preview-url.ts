import { resolveWorkspaceScriptLink } from "@/utils/workspace-script-links";

/** The URL a started preview service answers on, or an error naming the missing port. */
export function requirePreviewUrl(input: Parameters<typeof resolveWorkspaceScriptLink>[0]): string {
  const url = resolveWorkspaceScriptLink(input)?.url;
  if (!url) throw new Error("PREVIEW_URL_UNAVAILABLE: Check the app service port and retry.");
  return url;
}

import { Buffer } from "buffer";
import type { ProjectIcon } from "@getpaseo/protocol/messages";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { LocalProjectIconStore } from "./local-icon-store";

export function readIconUpload(bytes: Uint8Array): ProjectIcon {
  const data = Buffer.from(bytes);
  if (!data.length || data.length > 512 * 1024) throw new Error("PROJECT_ICON_SIZE");
  let mimeType: string;
  if (data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    mimeType = "image/png";
  else if (data[0] === 255 && data[1] === 216 && data[2] === 255) mimeType = "image/jpeg";
  else if (/^GIF8[79]a$/.test(data.subarray(0, 6).toString())) mimeType = "image/gif";
  else if (data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP")
    mimeType = "image/webp";
  else if (data[0] === 0 && data[1] === 0 && data[2] === 1 && data[3] === 0)
    mimeType = "image/x-icon";
  else throw new Error("PROJECT_ICON_FORMAT");
  return { mimeType, data: data.toString("base64") };
}

export async function saveLocalIconChoice(input: {
  serverId: string;
  projectId: string;
  localServerId: string | null;
  icon: ProjectIcon | null;
  client: Pick<DaemonClient, "setProjectIcon"> | null;
  store: Pick<LocalProjectIconStore, "set">;
}) {
  if (input.serverId === input.localServerId) {
    if (!input.client) throw new Error("PROJECT_ICON_HOST_UNAVAILABLE");
    await input.client.setProjectIcon(
      input.projectId,
      input.icon ? { type: "upload", data: input.icon.data } : { type: "automatic" },
    );
    // The host's icon is authoritative on its own computer and for its viewers.
    await input.store.set(input.serverId, input.projectId, null);
  } else {
    await input.store.set(input.serverId, input.projectId, input.icon);
  }
}

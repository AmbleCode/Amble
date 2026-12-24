import { ipcMain, type IpcMainInvokeEvent } from "electron";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { openFileMediaGateway } from "./gateway.js";

const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("open"),
    size: z.number().int().nonnegative().safe(),
    mimeType: z.string().regex(/^video\/(mp4|x-m4v|quicktime|webm|ogg)$/),
  }),
  z.object({ action: z.literal("close"), id: z.string().uuid() }),
  z.object({
    action: z.literal("reply"),
    id: z.string().uuid(),
    requestId: z.string().uuid(),
    bytes: z
      .instanceof(Uint8Array)
      .refine((b) => b.length <= 192 * 1024)
      .nullable(),
  }),
]);
export function registerFileMediaIpc(trusted: (event: IpcMainInvokeEvent) => boolean) {
  type Gateway = Awaited<ReturnType<typeof openFileMediaGateway>>;
  const sources = new Map<
    string,
    { owner: number; gateway: Gateway; pending: Map<string, (bytes: Uint8Array | null) => void> }
  >();
  const observed = new Set<number>();
  const opening = new Map<number, number>();
  const generations = new Map<number, number>();
  let disposed = false;
  const retire = (id: string) => {
    const source = sources.get(id);
    if (!source) return;
    sources.delete(id);
    source.gateway.close();
    for (const finish of source.pending.values()) finish(null);
    source.pending.clear();
  };
  const retireOwner = (owner: number) => {
    for (const [id, source] of sources) if (source.owner === owner) retire(id);
  };
  ipcMain.handle("amble:file-media", async (event, input: unknown) => {
    if (disposed || !trusted(event)) throw new Error("DOWNLOAD_DENIED");
    const parsed = command.safeParse(input);
    if (!parsed.success) throw new Error("DOWNLOAD_DENIED");
    const request = parsed.data;
    const owner = event.sender.id;
    if (request.action !== "open") {
      const source = sources.get(request.id);
      if (!source || source.owner !== owner) throw new Error("DOWNLOAD_DENIED");
      if (request.action === "close") {
        retire(request.id);
        return;
      }
      const finish = source.pending.get(request.requestId);
      if (!finish) throw new Error("DOWNLOAD_DENIED");
      finish(request.bytes);
      return;
    }
    if (
      [...sources.values()].filter((source) => source.owner === owner).length +
        (opening.get(owner) ?? 0) >=
      4
    )
      throw new Error("DOWNLOAD_LIMIT");
    if (!observed.has(owner)) {
      observed.add(owner);
      event.sender.once("destroyed", () => {
        generations.set(owner, (generations.get(owner) ?? 0) + 1);
        retireOwner(owner);
        observed.delete(owner);
      });
      event.sender.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
        if (mainFrame && !inPlace) {
          generations.set(owner, (generations.get(owner) ?? 0) + 1);
          retireOwner(owner);
        }
      });
    }
    const generation = generations.get(owner) ?? 0;
    opening.set(owner, (opening.get(owner) ?? 0) + 1);
    try {
      const pending = new Map<string, (bytes: Uint8Array | null) => void>();
      let gatewayId = "";
      const gateway = await openFileMediaGateway({
        ...request,
        read: (offset, length) =>
          new Promise((resolve, reject) => {
            if (event.sender.isDestroyed() || pending.size >= 4) {
              reject(new Error("DOWNLOAD_DENIED"));
              return;
            }
            const requestId = randomUUID();
            const timer = setTimeout(() => finish(null), 30_000);
            const finish = (bytes: Uint8Array | null) => {
              clearTimeout(timer);
              pending.delete(requestId);
              if (bytes) {
                resolve(bytes);
                return;
              }
              reject(new Error("DOWNLOAD_DENIED"));
            };
            pending.set(requestId, finish);
            event.sender.send("amble:file-media-read", {
              id: gatewayId,
              requestId,
              offset,
              length,
            });
          }),
      });
      gatewayId = gateway.id;
      if (
        disposed ||
        event.sender.isDestroyed() ||
        (generations.get(owner) ?? 0) !== generation ||
        !trusted(event)
      ) {
        gateway.close();
        throw new Error("DOWNLOAD_DENIED");
      }
      sources.set(gateway.id, { owner, gateway, pending });
      return { id: gateway.id, uri: gateway.uri };
    } finally {
      opening.set(owner, (opening.get(owner) ?? 1) - 1);
    }
  });
  return () => {
    disposed = true;
    ipcMain.removeHandler("amble:file-media");
    for (const id of sources.keys()) retire(id);
  };
}

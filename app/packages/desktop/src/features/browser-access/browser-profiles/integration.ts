import { z } from "zod";
import { BROWSER_PROFILE_COLORS } from "../../browser-profile.js";
import { BrowserProfilesError, type BrowserProfilesResponse } from "./contracts.js";
import type { BrowserProfilesManager } from "./manager.js";

export const BROWSER_PROFILES_CHANNEL = "paseo:browser:profiles";
const id = z.string().min(1).max(64);
const name = z.string().min(1).max(128);
const color = z.enum(BROWSER_PROFILE_COLORS);
const requestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("resolve"), profileId: id }),
  z.strictObject({ action: z.literal("create"), name, color: color.optional() }),
  z.strictObject({ action: z.literal("rename"), profileId: id, name, color: color.optional() }),
  z.strictObject({
    action: z.literal("clone"),
    profileId: id,
    name,
    confirmCookiesOnly: z.literal(true),
  }),
  z.strictObject({ action: z.literal("delete"), profileId: id, confirm: z.literal(true) }),
  z.strictObject({ action: z.literal("clear-data"), profileId: id, confirm: z.literal(true) }),
  z.strictObject({ action: z.literal("review-import"), profileId: id }),
  z.strictObject({
    action: z.literal("apply-import"),
    token: z.string().uuid(),
    domains: z.array(z.string().max(253)).min(1).max(5000),
    confirmReplace: z.literal(true),
  }),
]);

export interface ProfilesCaller {
  id: number;
}
export interface BrowserProfilesIpcOptions<Event> {
  ipcMain: {
    handle(
      channel: string,
      handler: (event: Event, raw: unknown) => Promise<BrowserProfilesResponse>,
    ): void;
    removeHandler(channel: string): void;
  };
  manager: BrowserProfilesManager;
  /** Assert trusted TOP frame, local device settings owner window and current authority. */
  requireCaller(event: Event): ProfilesCaller;
  chooseCookieFile(event: Event): Promise<string | null>;
  readCookieFile(path: string): Promise<string>;
}

export function installBrowserProfilesIpc<Event>(
  options: BrowserProfilesIpcOptions<Event>,
): () => void {
  options.ipcMain.handle(BROWSER_PROFILES_CHANNEL, async (event, raw) => {
    try {
      // Authorization precedes validation, file dialogs, metadata and session access.
      const caller = options.requireCaller(event);
      const parsed = requestSchema.safeParse(raw);
      if (!parsed.success)
        return {
          ok: false,
          code: "BROWSER_PROFILE_REQUEST_INVALID",
          message: "This browser profile request is invalid.",
        };
      const request = parsed.data;
      const manager = options.manager;
      const authorize = () => {
        options.requireCaller(event);
      };
      const dispatch = async (): Promise<BrowserProfilesResponse> => {
        switch (request.action) {
          case "list":
            return { ok: true, data: { kind: "profiles", profiles: manager.list() } };
          case "resolve":
            return {
              ok: true,
              data: { kind: "profile", profile: manager.getProfile(request.profileId) },
            };
          case "create":
            return {
              ok: true,
              data: {
                kind: "profile",
                profile: await manager.create(request.name, request.color, authorize),
              },
            };
          case "rename":
            return {
              ok: true,
              data: {
                kind: "profile",
                profile: await manager.rename(
                  request.profileId,
                  request.name,
                  request.color,
                  authorize,
                ),
              },
            };
          case "clone":
            return {
              ok: true,
              data: {
                kind: "profile",
                ...(await manager.clone(request.profileId, request.name, authorize)),
              },
            };
          case "delete":
            await manager.delete(request.profileId, authorize);
            return { ok: true, data: { kind: "deleted", profileId: request.profileId } };
          case "clear-data":
            await manager.clearData(request.profileId, authorize);
            return { ok: true, data: { kind: "cleared", profileId: request.profileId } };
          case "review-import": {
            manager.getProfile(request.profileId);
            const path = await options.chooseCookieFile(event);
            options.requireCaller(event);
            if (path === null) return { ok: true, data: { kind: "cancelled" } };
            const text = await options.readCookieFile(path);
            options.requireCaller(event);
            return {
              ok: true,
              data: {
                kind: "review",
                review: manager.reviewImport(caller.id, request.profileId, text),
              },
            };
          }
          case "apply-import":
            return {
              ok: true,
              data: {
                kind: "imported",
                count: await manager.applyImport(
                  caller.id,
                  request.token,
                  request.domains,
                  authorize,
                ),
                domains: request.domains,
              },
            };
        }
      };
      const result = await dispatch();
      // Native storage/dialog/inspector awaits may outlive window admission.
      // Never return metadata or mutation success to a withdrawn caller.
      authorize();
      return result;
    } catch (error) {
      try {
        options.requireCaller(event);
      } catch {
        return {
          ok: false,
          code: "BROWSER_PROFILE_CALLER_DENIED",
          message: "Browser profile access is unavailable from this window.",
        };
      }
      if (error instanceof BrowserProfilesError)
        return { ok: false, code: error.code, message: error.message };
      // No raw exception, source content, file path or cookie value crosses IPC.
      return {
        ok: false,
        code: "BROWSER_PROFILE_OPERATION_FAILED",
        message: "Browser profile access or operation failed. Check access and try again.",
      };
    }
  });
  return () => options.ipcMain.removeHandler(BROWSER_PROFILES_CHANNEL);
}

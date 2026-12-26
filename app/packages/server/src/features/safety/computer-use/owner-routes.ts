import { Router, type Response } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { discoverInstalledApps } from "./app-discovery.js";
import {
  AMBLE_CONTROL_MODES,
  MAX_ALLOWED_APPS,
  MAX_APP_NAME_LENGTH,
  normalizeComputerUseSettings,
  widensAmbleControl,
  type ComputerUseSettings,
} from "./settings.js";
import type { ComputerUseService } from "./service.js";
import type { BotComputerAccess, BotComputerChoice } from "./bot-access.js";
import type { TalkMode, TalkService } from "./talk.js";

const SetComputerUseSchema = z
  .object({
    enabled: z.boolean(),
    appAllowlist: z
      .array(z.string().max(MAX_APP_NAME_LENGTH))
      .max(MAX_ALLOWED_APPS * 2)
      .optional(),
    ambleControl: z
      .object({
        enabled: z.boolean(),
        mode: z.enum(AMBLE_CONTROL_MODES),
        bots: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const SetBotSchema = z
  .object({ agentId: z.string().min(1).max(160), enabled: z.boolean() })
  .strict();

const TalkRequestSchema = z
  .object({
    command: z.string().max(2100),
    app: z.string().max(120),
    mode: z.enum(["dry-run", "live"]),
  })
  .strict();

const TalkConfirmSchema = z
  .object({ token: z.string().min(1).max(120), approve: z.boolean() })
  .strict();
const SetRemoteDesktopSchema = z.object({ enabled: z.boolean() }).strict();

export const COMPUTER_USE_BOT_SAVE_FAILED = "COMPUTER_USE_BOT_SAVE_FAILED";
export const COMPUTER_USE_BOT_LIST_FAILED = "COMPUTER_USE_BOT_LIST_FAILED";
export const COMPUTER_USE_REQUEST_INVALID = "COMPUTER_USE_REQUEST_INVALID";
export const COMPUTER_USE_APP_LIST_FAILED = "COMPUTER_USE_APP_LIST_FAILED";
/**
 * A write that would give an agent more reach over Amble, refused while an agent is acting on
 * Amble. The agent could otherwise click through Settings and widen its own access.
 */
export const COMPUTER_USE_AMBLE_CONTROL_ACTIVE = "COMPUTER_USE_AMBLE_CONTROL_ACTIVE";

export interface ComputerUseRouteDependencies {
  service: ComputerUseService;
  /** Persists the host-owned settings. Called only from this local route. */
  saveSettings: (settings: ComputerUseSettings) => void;
  /** Installed applications for the browse picker. Defaults to scanning this computer. */
  listInstalledApps?: () => Promise<string[]>;
  /** The per-Bot switch for this Windows computer (ADR-0398). */
  bots: BotComputerAccess;
  /** The Bots that need that switch, with their names. */
  listBotChoices: (switchedOn: readonly string[]) => Promise<BotComputerChoice[]>;
  /**
   * Called after a Bot is switched off, so a card it left open is withdrawn instead of staying
   * answerable. The next request from that Bot is refused before it reaches the prompt.
   */
  onBotSwitchedOff?: (agentId: string) => void;
  /** Talk, it clicks; absent on a composition without it. */
  talk?: TalkService;
  /** Agent control of this computer through remote desktop (ADR-0165); the same local-owner rule applies. */
  remoteDesktop?: {
    enabled(): boolean;
    /** False when this computer's desktop engine cannot apply agent input. */
    available(): boolean;
    save(enabled: boolean): void;
  };
  /** Hide this computer's screen during a person's Remote Desktop session; off unless the owner turns it on. */
  privacyCurtain?: {
    enabled(): boolean;
    /** False when this computer's desktop engine cannot cover the screen (not macOS, or no helper). */
    available(): boolean;
    save(enabled: boolean): void;
  };
}

/**
 * Host-local owner route for the computer-use switch and app allowlist.
 *
 * `requirePreviewLocalOwner` rejects every TCP peer before this route's handler
 * runs, so a paired client cannot grant itself desktop control. A client sees
 * only the read-only projection in `server_info.features.computerUse`.
 */
export function createComputerUseRoutes(dependencies: ComputerUseRouteDependencies) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json(dependencies.service.status());
  });
  router.get("/apps", async (_req, res) => {
    try {
      const apps = await (dependencies.listInstalledApps ?? discoverInstalledApps)();
      res.json({ apps });
    } catch {
      res.status(500).json({ code: COMPUTER_USE_APP_LIST_FAILED });
    }
  });
  const sendBots = async (res: Response, botAgentIds: string[]) => {
    const choices = await dependencies.listBotChoices(botAgentIds);
    res.json({
      supported: dependencies.bots.supported,
      bots: choices.map((choice) => ({
        agentId: choice.agentId,
        name: choice.name,
        enabled: botAgentIds.includes(choice.agentId),
      })),
    });
  };
  router.get("/bots", async (_req, res) => {
    try {
      await sendBots(res, await dependencies.bots.list());
    } catch {
      res.status(500).json({ code: COMPUTER_USE_BOT_LIST_FAILED });
    }
  });
  const refuseWhileAmbleControlled = (res: Response): boolean => {
    if (!dependencies.service.isAmbleUnderControl()) return false;
    res.status(409).json({ code: COMPUTER_USE_AMBLE_CONTROL_ACTIVE });
    return true;
  };
  router.post("/bots", (req, res) => {
    const parsed = SetBotSchema.safeParse(req.body);
    if (!parsed.success || !dependencies.bots.supported) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    if (parsed.data.enabled && refuseWhileAmbleControlled(res)) return;
    void dependencies.bots
      .set(parsed.data.agentId, parsed.data.enabled)
      .then((botAgentIds) => {
        if (!parsed.data.enabled) dependencies.onBotSwitchedOff?.(parsed.data.agentId);
        return sendBots(res, botAgentIds);
      })
      .catch(() => res.status(500).json({ code: COMPUTER_USE_BOT_SAVE_FAILED }));
  });
  router.post("/talk", (req, res, next) => {
    const parsed = TalkRequestSchema.safeParse(req.body);
    if (!parsed.success || !dependencies.talk) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    const talk = dependencies.talk;
    void (async () => {
      try {
        const result = await talk.request({
          command: parsed.data.command,
          app: parsed.data.app,
          mode: parsed.data.mode as TalkMode,
        });
        res.json(result);
      } catch (error) {
        next(error);
      }
    })();
  });
  router.post("/talk/confirm", (req, res, next) => {
    const parsed = TalkConfirmSchema.safeParse(req.body);
    if (!parsed.success || !dependencies.talk) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    const talk = dependencies.talk;
    void (async () => {
      try {
        res.json(await talk.confirm(parsed.data.token, parsed.data.approve));
      } catch (error) {
        next(error);
      }
    })();
  });
  router.post("/talk/stop", (_req, res, next) => {
    if (!dependencies.talk) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    const talk = dependencies.talk;
    void (async () => {
      try {
        res.json(await talk.stop());
      } catch (error) {
        next(error);
      }
    })();
  });
  const sendRemoteDesktop = (res: Response) => {
    const remoteDesktop = dependencies.remoteDesktop;
    if (!remoteDesktop) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    res.json({ enabled: remoteDesktop.enabled(), available: remoteDesktop.available() });
  };
  router.get("/remote-desktop", (_req, res) => sendRemoteDesktop(res));
  router.post("/remote-desktop", (req, res) => {
    const parsed = SetRemoteDesktopSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    if (parsed.data.enabled && refuseWhileAmbleControlled(res)) return;
    dependencies.remoteDesktop?.save(parsed.data.enabled);
    sendRemoteDesktop(res);
  });
  const sendPrivacyCurtain = (res: Response) => {
    const privacyCurtain = dependencies.privacyCurtain;
    if (!privacyCurtain) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    res.json({ enabled: privacyCurtain.enabled(), available: privacyCurtain.available() });
  };
  router.get("/privacy-curtain", (_req, res) => sendPrivacyCurtain(res));
  router.post("/privacy-curtain", (req, res) => {
    const parsed = SetRemoteDesktopSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    dependencies.privacyCurtain?.save(parsed.data.enabled);
    sendPrivacyCurtain(res);
  });
  router.post("/", (req, res) => {
    const parsed = SetComputerUseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: COMPUTER_USE_REQUEST_INVALID });
      return;
    }
    const current = dependencies.service.status();
    // An older client does not send the Amble switch; keep what the owner chose.
    const settings = normalizeComputerUseSettings({
      ...parsed.data,
      // An older client does not send `bots`; keep what the owner chose.
      ambleControl: parsed.data.ambleControl
        ? { bots: current.ambleControl.bots, ...parsed.data.ambleControl }
        : current.ambleControl,
    });
    const before = normalizeComputerUseSettings(current);
    if (
      widensAmbleControl(before, settings, (name) => dependencies.service.isAmbleAppName(name)) &&
      refuseWhileAmbleControlled(res)
    ) {
      return;
    }
    dependencies.saveSettings(settings);
    res.json(dependencies.service.status());
  });
  return router;
}

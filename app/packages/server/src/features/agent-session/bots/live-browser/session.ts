import { z } from "zod";
import {
  LIVE_FRAME_MAX_BYTES,
  LiveBrowserError,
  type LiveBrowserAccess,
  type LiveBrowserChannelPort,
  type LiveBrowserControlState,
  type LiveBrowserStream,
  type LiveFrame,
  type LiveInputEvent,
} from "./contracts.js";
import type { LiveBrowserControl } from "./control.js";
import type { TakeoverAccess } from "./takeover-access.js";

const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const Coord = z.number().finite().min(0).max(10000);
const InputSchema: z.ZodType<LiveInputEvent> = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("mouse"),
    action: z.enum(["move", "down", "up"]),
    x: Coord,
    y: Coord,
    button: z.enum(["left", "right", "middle"]).optional(),
  }),
  z.strictObject({
    type: z.literal("wheel"),
    x: Coord,
    y: Coord,
    deltaX: z.number().finite().min(-10000).max(10000),
    deltaY: z.number().finite().min(-10000).max(10000),
  }),
  z.strictObject({
    type: z.literal("key"),
    action: z.enum(["down", "up"]),
    key: z.string().min(1).max(32),
    code: z.string().min(1).max(32),
  }),
  z.strictObject({ type: z.literal("text"), text: z.string().min(1).max(4096) }),
]);
const MAX_BASE64 = Math.ceil((LIVE_FRAME_MAX_BYTES * 4) / 3);
const BotSchema = z.strictObject({ botId: Id });

interface Live {
  botId: string;
  sessionId: string;
  principalId: string;
  stream: LiveBrowserStream | null;
  pending: LiveFrame | null;
}

export interface LiveBrowserSessionPorts {
  control: LiveBrowserControl;
  channel: LiveBrowserChannelPort;
  /** True when the exact bot tab still has its explicit Bot computer grant and is not paused. */
  grantActive(botId: string): Promise<boolean>;
  /** The computer's switch for other devices. Absent = always allowed. */
  takeover?: Pick<TakeoverAccess, "allowed" | "set">;
}

/**
 * Passive screenshots for everyone with Owner access; one interactive stream per bot, only for
 * the person who holds control. Every call re-checks Owner access first and the grant after.
 */
export class LiveBrowserSessionService {
  private readonly live = new Map<string, Live>();
  private takeoverUpdate = Promise.resolve();

  constructor(private readonly ports: LiveBrowserSessionPorts) {}

  get interactive(): boolean {
    return this.ports.channel.interactive === true;
  }

  state(access: LiveBrowserAccess, input: unknown): LiveBrowserControlState {
    this.assertOwner(access);
    return this.ports.control.get(this.parse(input));
  }

  async screenshot(
    access: LiveBrowserAccess,
    input: unknown,
    signal?: AbortSignal,
  ): Promise<LiveFrame> {
    this.assertOwner(access);
    const botId = this.parse(input);
    await this.assertGrant(botId);
    const frame = await this.ports.channel.screenshot(botId, signal);
    this.assertFrame(frame);
    return frame;
  }

  async take(access: LiveBrowserAccess, sessionId: string, input: unknown) {
    this.assertOwner(access);
    const botId = this.parse(input);
    await this.assertTakeoverFrom(access);
    await this.assertGrant(botId);
    const { control } = this.ports;
    const state = await control.take(
      botId,
      access.principalId,
      sessionId,
      access.fromOtherDevice?.() === true,
      () => this.assertTakeoverFrom(access),
    );
    const epoch = control.epoch(botId);
    try {
      if (!control.holdsSession(botId, sessionId))
        throw new LiveBrowserError("BOT_LIVE_NOT_HOLDER");
      if (this.interactive) await this.openStream(botId, sessionId, access.principalId);
      await this.assertTakeoverFrom(access);
    } catch (error) {
      if (control.holdsSession(botId, sessionId)) {
        if (error instanceof LiveBrowserError && error.code === "BOT_LIVE_TAKEOVER_OFF") {
          await this.revoke(botId, epoch);
        } else {
          await control.release(botId, access.principalId, epoch).catch(() => undefined);
        }
      }
      throw error instanceof LiveBrowserError
        ? error
        : new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
    }
    return state;
  }

  /** Whether this computer lets its Bots be taken over from other devices. */
  takeoverAllowed(): Promise<boolean> {
    return this.ports.takeover?.allowed() ?? Promise.resolve(true);
  }

  /** The Owner's switch. Turning it off ends every hold another device has, at once. */
  setTakeoverAllowed(
    access: LiveBrowserAccess,
    allowed: boolean,
    beforeEnd?: (botId: string) => Promise<unknown>,
  ): Promise<void> {
    const previous = this.takeoverUpdate;
    const update = (async () => {
      await previous;
      this.assertOwner(access);
      if (!access.manageTakeoverAccess?.()) throw new LiveBrowserError("BOT_LIVE_DENIED");
      if (!this.ports.takeover) throw new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
      await this.ports.takeover.set(allowed);
      if (allowed) return;
      await Promise.all(
        this.ports.control.remoteHolds().map(async ({ botId, epoch }) => {
          const revocation = this.revoke(botId, epoch);
          await Promise.all([revocation, beforeEnd?.(botId).catch(() => undefined)]);
        }),
      );
    })();
    this.takeoverUpdate = update.catch(() => undefined);
    return update;
  }

  async release(access: LiveBrowserAccess, input: unknown, expectedGeneration?: number) {
    this.assertOwner(access);
    const botId = this.parse(input);
    const state = await this.ports.control.release(botId, access.principalId, expectedGeneration);
    // An overtaken hand-back leaves the newer hold, and its stream, alone.
    if (state.holder !== "human") this.closeLive(botId);
    return state;
  }

  /** Returns the newest unacked frame, or null when none is pending. Re-checks authority. */
  async pullFrame(access: LiveBrowserAccess, sessionId: string, input: unknown) {
    const live = await this.holderSession(access, sessionId, input);
    const frame = live.pending;
    live.pending = null;
    return frame;
  }

  async ack(access: LiveBrowserAccess, sessionId: string, input: unknown, frameId: number) {
    const live = await this.holderSession(access, sessionId, input);
    live.stream?.ack(frameId);
  }

  async input(access: LiveBrowserAccess, sessionId: string, input: unknown, event: unknown) {
    const live = await this.holderSession(access, sessionId, input);
    const parsed = InputSchema.safeParse(event);
    if (!parsed.success) throw new LiveBrowserError("BOT_LIVE_INVALID");
    live.stream?.input(parsed.data);
  }

  /** Grant revoked, bot paused or role downgraded. Closes the stream and ends the hold. */
  async revoke(botId: string, expectedEpoch?: number): Promise<void> {
    if (expectedEpoch !== undefined && this.ports.control.epoch(botId) !== expectedEpoch) return;
    this.closeLive(botId);
    await this.ports.control.interrupt(botId, expectedEpoch);
  }

  /** Connection or session closed. */
  async closeSession(sessionId: string): Promise<void> {
    for (const live of Array.from(this.live.values()))
      if (live.sessionId === sessionId) this.closeLive(live.botId);
    // Hold-only channels have no stream: the control still ends the connection's holds.
    await this.ports.control.interruptSession(sessionId);
  }

  /** Why capture is stopped for this bot's stream, if it is. */
  paused(botId: string): "secret" | null {
    return this.live.get(botId)?.stream?.paused?.() ?? null;
  }

  private async holderSession(access: LiveBrowserAccess, sessionId: string, input: unknown) {
    this.assertOwner(access);
    const botId = this.parse(input);
    await this.assertTakeoverFrom(access);
    const live = this.live.get(botId);
    const state = this.ports.control.get(botId);
    if (
      !live ||
      live.sessionId !== sessionId ||
      live.principalId !== access.principalId ||
      state.holder !== "human" ||
      state.heldBy !== access.principalId
    )
      throw new LiveBrowserError("BOT_LIVE_NOT_HOLDER");
    if (!(await this.ports.grantActive(botId).catch(() => false))) {
      await this.revoke(botId);
      throw new LiveBrowserError("BOT_LIVE_REVOKED");
    }
    await this.assertTakeoverFrom(access);
    // The stream may have been replaced or closed while the grant check awaited.
    if (this.live.get(botId) !== live) throw new LiveBrowserError("BOT_LIVE_REVOKED");
    return live;
  }

  private async openStream(botId: string, sessionId: string, principalId: string) {
    this.closeLive(botId);
    const entry: Live = { botId, sessionId, principalId, stream: null, pending: null };
    this.live.set(botId, entry);
    try {
      const stream = await this.ports.channel.openStream(botId, {
        onFrame: (frame) => {
          if (this.live.get(botId) === entry && frame.dataBase64.length <= MAX_BASE64)
            entry.pending = frame;
        },
        onClose: () => {
          if (this.live.get(botId) === entry) void this.revoke(botId);
        },
      });
      if (this.live.get(botId) !== entry) {
        stream.close();
        throw new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
      }
      entry.stream = stream;
    } catch (error) {
      if (this.live.get(botId) === entry) this.live.delete(botId);
      throw error;
    }
  }

  private closeLive(botId: string): void {
    const live = this.live.get(botId);
    if (!live) return;
    this.live.delete(botId);
    live.pending = null;
    try {
      live.stream?.close();
    } catch {
      // Closing must not block revocation.
    }
  }

  private assertOwner(access: LiveBrowserAccess): void {
    if (!access.ownerAllowed()) throw new LiveBrowserError("BOT_LIVE_DENIED");
  }

  private async assertTakeoverFrom(access: LiveBrowserAccess): Promise<void> {
    if (access.fromOtherDevice?.() && !(await this.takeoverAllowed()))
      throw new LiveBrowserError("BOT_LIVE_TAKEOVER_OFF");
  }

  private parse(input: unknown): string {
    const parsed = BotSchema.safeParse(input);
    if (!parsed.success) throw new LiveBrowserError("BOT_LIVE_INVALID");
    return parsed.data.botId;
  }

  private async assertGrant(botId: string): Promise<void> {
    if (!(await this.ports.grantActive(botId).catch(() => false)))
      throw new LiveBrowserError("BOT_LIVE_REVOKED");
  }

  private assertFrame(frame: LiveFrame): void {
    if (frame.dataBase64.length > MAX_BASE64) throw new LiveBrowserError("BOT_LIVE_UNAVAILABLE");
  }
}

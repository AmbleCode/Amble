import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import {
  EVENT_TRIGGER_MAX,
  EventTriggersRequestSchema,
  type EventTriggerViewWire,
  type EventTriggersRequest,
  type EventTriggersResult,
} from "@getpaseo/protocol/event-triggers";
import type { ScheduleWebhookService } from "../schedule-webhooks/index.js";
import { needsSenders, scheduleWebhookReviewHash } from "../schedule-webhooks/index.js";

/** The backing task of every trigger made here carries this name prefix; other tasks are not managed here. */
export const EVENT_TRIGGER_NAME_PREFIX = "Event trigger: ";
/**
 * The backing task has to be an active task (the webhook service refuses anything else) but must not
 * fire on its own, so its cadence is one run in ten years and it never runs at creation. Only a
 * delivery starts it, through the manual-run path, which does not move the cadence either.
 */
export const EVENT_TRIGGER_PARKED_EVERY_MS = 10 * 365 * 86_400_000;
const DAY_MS = 86_400_000;
const RECEIVE_PATH = "/api/schedule-webhooks/receive/";

type Webhooks = Pick<
  ScheduleWebhookService,
  | "list"
  | "inspect"
  | "review"
  | "create"
  | "enable"
  | "rotate"
  | "setVendorSecret"
  | "rebind"
  | "remove"
>;
export interface EventTriggerSchedules {
  create(input: {
    name: string;
    prompt: string;
    taskMode?: "ask";
    cadence: { type: "every"; everyMs: number };
    target: { type: "agent"; agentId: string };
    runOnCreate: false;
  }): Promise<StoredSchedule>;
  update(input: { id: string; name?: string; prompt?: string }): Promise<StoredSchedule>;
  delete(id: string): Promise<void>;
  list(): Promise<StoredSchedule[]>;
}
export interface EventTriggerPorts {
  webhooks: Webhooks;
  schedules: EventTriggerSchedules;
  now?(): number;
  /** Receives the action name only, never a request, a secret or a view. */
  logAction?(action: string): void;
}

const fail = (code: string): never => {
  throw new Error(`EVENT_TRIGGER_${code}`);
};
function mapped(error: unknown): never {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const message = (error as Error | null)?.message ?? "";
  const suffix = message.slice("EVENT_TRIGGER_".length);
  if (message.startsWith("EVENT_TRIGGER_") && suffix.length > 0 && !/[^A-Z_]/u.test(suffix))
    throw new Error(message);
  if (code === "SCHEDULE_WEBHOOK_CAPACITY" || code.startsWith("SCHEDULE_GUARD_"))
    return fail("LIMIT");
  if (code === "SCHEDULE_WEBHOOK_REVIEW_REQUIRED") return fail("REVIEW_REQUIRED");
  if (code === "SCHEDULE_WEBHOOK_NOT_FOUND") return fail("NOT_FOUND");
  if (code === "SCHEDULE_WEBHOOK_VENDOR_CONFIG_INVALID") return fail("INVALID");
  return fail("UNAVAILABLE");
}

/**
 * The Owner's event triggers: a saved task on a Bot's conversation plus one binding of the existing
 * saved-task webhook service. This composes both; it keeps no state of its own, verifies no signature
 * and starts nothing. Authority is the literal "owner" actor, checked here as well as by the session.
 */
export function createEventTriggerService(ports: EventTriggerPorts) {
  const now = () => ports.now?.() ?? Date.now();

  async function load() {
    const schedules = new Map((await ports.schedules.list()).map((entry) => [entry.id, entry]));
    return ports.webhooks
      .list()
      .map((binding) => ({ binding, schedule: schedules.get(binding.scheduleId) }))
      .filter(
        (entry) => !entry.schedule || entry.schedule.name?.startsWith(EVENT_TRIGGER_NAME_PREFIX),
      );
  }
  type Loaded = Awaited<ReturnType<typeof load>>[number];

  function view({ binding, schedule }: Loaded): EventTriggerViewWire {
    const receipts = ports.webhooks.inspect(binding.id).receipts;
    const last = receipts[receipts.length - 1];
    let state: EventTriggerViewWire["state"] = binding.enabled ? "on" : "paused";
    if (!schedule || schedule.status !== "active") state = "gone";
    else if (
      binding.reviewHash !== scheduleWebhookReviewHash(schedule) ||
      (binding.vendor && needsSenders(binding.vendor))
    )
      state = "review";
    else if (Date.parse(binding.expiresAt) <= now()) state = "expired";
    return {
      id: binding.scheduleId,
      agentId: schedule?.target.type === "agent" ? schedule.target.agentId : "",
      name: (schedule?.name ?? "").slice(EVENT_TRIGGER_NAME_PREFIX.length),
      instruction: schedule ? parseTaskModePrompt(schedule.prompt).text.slice(0, 600) : "",
      mode: schedule?.taskMode === "ask" ? "ask" : "act",
      source: binding.vendor
        ? {
            kind: "vendor",
            provider: binding.vendor.provider,
            events: binding.vendor.events,
            filters: binding.vendor.filters,
            ...(binding.vendor.senders ? { senders: binding.vendor.senders } : {}),
            hasSecret: true,
          }
        : { kind: "webhook" },
      state,
      expiresAt: binding.expiresAt,
      deliveries: receipts.length,
      last: last ? { state: last.state, code: last.code ?? null } : null,
    };
  }
  async function list(issued?: EventTriggersResult["issued"]): Promise<EventTriggersResult> {
    const triggers = (await load()).map(view).slice(0, EVENT_TRIGGER_MAX);
    return { type: "triggers", triggers, ...(issued ? { issued } : {}) };
  }
  async function find(id: string) {
    const found = (await load()).find((entry) => entry.binding.scheduleId === id);
    return found ?? fail("NOT_FOUND");
  }
  const expiry = (days: number) => new Date(now() + days * DAY_MS).toISOString();

  async function create(request: Extract<EventTriggersRequest, { action: "create" }>) {
    const schedule = await ports.schedules.create({
      name: `${EVENT_TRIGGER_NAME_PREFIX}${request.name}`,
      prompt: request.instruction,
      ...(request.mode === "ask" ? { taskMode: "ask" as const } : {}),
      cadence: { type: "every", everyMs: EVENT_TRIGGER_PARKED_EVERY_MS },
      target: { type: "agent", agentId: request.agentId },
      runOnCreate: false,
    });
    try {
      const reviewed = await ports.webhooks.review(schedule.id);
      const binding = await ports.webhooks.create(
        schedule.id,
        reviewed.reviewHash,
        expiry(request.expiresInDays),
        request.source.kind === "vendor"
          ? {
              provider: request.source.provider,
              secret: request.source.secret,
              events: request.source.events,
              filters: request.source.filters,
              ...(request.source.senders ? { senders: request.source.senders } : {}),
            }
          : undefined,
      );
      const credentials = binding as { token?: string; signingSecret?: string };
      return await list({
        id: schedule.id,
        path: `${RECEIVE_PATH}${binding.id}`,
        ...(credentials.token ? { token: credentials.token } : {}),
        ...(credentials.signingSecret ? { signingSecret: credentials.signingSecret } : {}),
      });
    } catch (error) {
      await ports.schedules.delete(schedule.id).catch(() => undefined);
      throw error;
    }
  }

  async function update(request: Extract<EventTriggersRequest, { action: "update" }>) {
    const { binding, schedule } = await find(request.id);
    if (!schedule || schedule.status !== "active") return fail("NOT_FOUND");
    const vendorChange =
      request.events !== undefined ||
      request.filters !== undefined ||
      request.senders !== undefined;
    if (vendorChange && !binding.vendor) return fail("INVALID");
    if (request.name !== undefined || request.instruction !== undefined) {
      await ports.schedules.update({
        id: schedule.id,
        ...(request.name !== undefined
          ? { name: `${EVENT_TRIGGER_NAME_PREFIX}${request.name}` }
          : {}),
        ...(request.instruction !== undefined ? { prompt: request.instruction } : {}),
      });
    }
    await ports.webhooks.rebind(binding.id, {
      ...(request.expiresInDays !== undefined ? { expiresAt: expiry(request.expiresInDays) } : {}),
      ...(vendorChange && binding.vendor
        ? {
            vendor: {
              events: request.events ?? binding.vendor.events,
              filters: request.filters ?? binding.vendor.filters,
              ...(request.senders ? { senders: request.senders } : {}),
            },
          }
        : {}),
    });
    return list();
  }

  async function setEnabled(id: string, enabled: boolean) {
    const { binding, schedule } = await find(id);
    if (!schedule || schedule.status !== "active") return fail("NOT_FOUND");
    if (enabled && Date.parse(binding.expiresAt) <= now()) return fail("EXPIRED");
    const reviewed = await ports.webhooks.review(schedule.id);
    await ports.webhooks.enable(binding.id, enabled, reviewed.reviewHash);
    return list();
  }

  return {
    /** Only the Owner reaches this; a Viewer is refused by the session first and an agent has no path. */
    async execute(actor: "owner", request: unknown): Promise<EventTriggersResult> {
      if (actor !== "owner") return fail("DENIED");
      const parsed = EventTriggersRequestSchema.safeParse(request);
      if (!parsed.success) return fail("INVALID");
      const input = parsed.data;
      ports.logAction?.(input.action);
      try {
        switch (input.action) {
          case "list":
            return await list();
          case "create":
            return await create(input);
          case "update":
            return await update(input);
          case "set_enabled":
            return await setEnabled(input.id, input.enabled);
          case "rotate": {
            const { binding } = await find(input.id);
            if (binding.vendor) return fail("INVALID");
            const rotated = ports.webhooks.rotate(binding.id);
            return await list({
              id: input.id,
              path: `${RECEIVE_PATH}${binding.id}`,
              token: rotated.token,
              signingSecret: rotated.signingSecret,
            });
          }
          case "set_secret": {
            const { binding } = await find(input.id);
            if (!binding.vendor) return fail("INVALID");
            ports.webhooks.setVendorSecret(binding.id, input.secret);
            return await list();
          }
          case "delete": {
            const { binding } = await find(input.id);
            ports.webhooks.remove(binding.id);
            await ports.schedules.delete(input.id).catch(() => undefined);
            return await list();
          }
        }
      } catch (error) {
        return mapped(error);
      }
    },
  };
}
export type EventTriggerService = ReturnType<typeof createEventTriggerService>;

import { z } from "zod";
import type {
  AmbleToolConfig,
  AmbleToolExecutionContext,
  AmbleToolResult,
} from "../../../server/agent/tools/types.js";
import type { ComputerUseService } from "./service.js";
import { isComputerUseError } from "./errors.js";
import type { AppAccessResult } from "./access-requests.js";
import {
  COMPUTER_REQUEST_APP_ACCESS_TOOL,
  COMPUTER_USE_TOOL_NAMES,
  type ComputerUseToolName,
} from "./policy.js";
import { ambleGatesOff } from "../amble-permissions/index.js";
import { redactMcpError } from "../mcp-network-admission/index.js";

export interface ComputerUseToolBinding {
  name: ComputerUseToolName | typeof COMPUTER_REQUEST_APP_ACCESS_TOOL;
  config: AmbleToolConfig;
  handler: (input: unknown, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>;
}

const APP_FIELD = z
  .string()
  .min(1)
  .describe(
    "Application name exactly as `desktop_list_apps` reports it, and allowlisted by the host owner.",
  );

const COORDINATE = z.number().describe("Screenshot-relative coordinate.");

const SCHEMAS: Record<ComputerUseToolName, z.ZodType> = {
  desktop_list_apps: z.object({}).passthrough(),
  desktop_get_app_state: z
    .object({
      app: APP_FIELD,
      window_placement: z
        .enum(["agent_display", "restore"])
        .optional()
        .describe("Temporarily park the window for the agent, or restore it afterwards."),
    })
    .passthrough(),
  desktop_click: z
    .object({
      app: APP_FIELD,
      element_index: z.number().int().optional(),
      x: COORDINATE.optional(),
      y: COORDINATE.optional(),
      click_method: z.enum(["auto", "accessibility", "app_post"]).optional(),
      click_count: z.number().int().min(1).max(3).optional(),
    })
    .passthrough(),
  desktop_secondary_action: z
    .object({
      app: APP_FIELD,
      element_index: z.number().int(),
    })
    .passthrough(),
  desktop_scroll: z
    .object({
      app: APP_FIELD,
      element_index: z.number().int().describe("Element to scroll, from the latest state read."),
      direction: z.enum(["up", "down", "left", "right"]),
      pages: z.number().optional().describe("Fractional pages to scroll. Defaults to 1."),
    })
    .passthrough(),
  desktop_drag: z
    .object({
      app: APP_FIELD,
      from_x: COORDINATE,
      from_y: COORDINATE,
      to_x: COORDINATE,
      to_y: COORDINATE,
    })
    .passthrough(),
  desktop_type_text: z
    .object({
      app: APP_FIELD,
      text: z.string(),
      element_index: z.number().int().optional(),
    })
    .passthrough(),
  desktop_press_key: z
    .object({
      app: APP_FIELD,
      key: z.string().min(1),
      key_method: z
        .enum(["auto", "global"])
        .optional()
        .describe(
          "`auto` (default) posts window messages; `global` sends real keys and works only if the host owner enabled it.",
        ),
    })
    .passthrough(),
  desktop_set_value: z
    .object({
      app: APP_FIELD,
      element_index: z.number().int(),
      value: z.string(),
    })
    .passthrough(),
};

const TITLES: Record<ComputerUseToolName, string> = {
  desktop_list_apps: "List desktop applications",
  desktop_get_app_state: "Read an application window",
  desktop_click: "Click in an application",
  desktop_secondary_action: "Invoke an element action",
  desktop_scroll: "Scroll an application",
  desktop_drag: "Drag in an application",
  desktop_type_text: "Type text into an application",
  desktop_press_key: "Press a key in an application",
  desktop_set_value: "Set a field value",
};

const DESCRIPTIONS: Record<ComputerUseToolName, string> = {
  desktop_list_apps:
    "List running and recently used applications on this computer. The result also states which applications the host owner allowlisted; use only apps on that list.",
  desktop_get_app_state:
    "Read an application's accessibility tree and a screenshot. Element indices in the result are valid only in this session; read again after the window changes.",
  desktop_click:
    "Click an element by index from the latest state read, or by screenshot coordinates.",
  desktop_secondary_action: "Invoke an element's own secondary accessibility action.",
  desktop_scroll:
    "Scroll an element by index from the latest state read, in a direction, by a number of pages. `element_index` and `direction` are required.",
  desktop_drag: "Drag between two screenshot-relative coordinates.",
  desktop_type_text:
    "Type Unicode text into an application, preferring the background path. Click or focus the target field first. If typing is refused, use `desktop_set_value` on the field.",
  desktop_press_key:
    "Send a single key, for example `Return` or `Tab`. The default delivery is window messages, which can drop modifiers: on Windows a chord such as `ctrl+a` may arrive as the bare letter, and delivery can miss if the app changes focus. Read state again to confirm the result, and prefer `desktop_set_value` to replace a field's contents.",
  desktop_set_value: "Set a settable accessibility value directly.",
};

const REQUEST_ACCESS_MESSAGES: Record<AppAccessResult["status"], string> = {
  already_allowed: "That app is already allowed. Continue with the task.",
  allowed: "The person allowed it. Read its state again, then continue with the task.",
  denied:
    "The person did not allow it. Do not ask again unless they request it, and do not try another way to reach the app. Tell them it stays off limits.",
  expired:
    "The request timed out with no answer. Tell the person what you need and ask again only if they want you to.",
  unavailable: "The request could not be shown.",
};

const UNAVAILABLE_MESSAGES = {
  invalid_app:
    "That is not a usable application name. Use the exact name `desktop_list_apps` reports.",
  disabled: "Computer use is off on this computer, so nothing can be added. Tell the person.",
  list_full:
    "This computer's allowlist is full. Tell the person to remove an app in Settings first.",
  request_pending: "Another app request is already waiting for the person. Wait for it to finish.",
  no_prompt_surface:
    "There is no open Amble window to ask the person in. Tell them to add the app in Settings > Computer use.",
  protected_app:
    "Amble's own windows, processes and approval prompts can never be controlled, so this was refused. Do not ask for Amble again and do not try another way to reach it.",
  ask_each_time:
    "Amble asks the person before every action, so there is nothing to request. Make the call you need and wait for their answer.",
  not_an_application:
    "That is a window title, not an application. Call desktop_list_apps and use an application name it reports.",
} as const;

function describeAccessResult(result: AppAccessResult): string {
  return result.status === "unavailable"
    ? UNAVAILABLE_MESSAGES[result.reason]
    : REQUEST_ACCESS_MESSAGES[result.status];
}

function requestAccessBinding(
  service: ComputerUseService,
  callerAgentId: string | undefined,
): ComputerUseToolBinding {
  return {
    name: COMPUTER_REQUEST_APP_ACCESS_TOOL,
    config: {
      title: "Ask the person to allow an application",
      description:
        'Ask the person to add one desktop application to this computer\'s allowlist, for example when they say "control Chrome" and `desktop_list_apps` does not list it. ' +
        "They approve in a prompt in this conversation; an Allow from the person adds the app, and you must not change the allowlist yourself. " +
        "Waits up to 5 minutes and returns allowed, denied, expired, already_allowed or unavailable. If denied, do not ask again unless they request it.",
      inputSchema: z.object({
        app: z
          .string()
          .min(1)
          .max(200)
          .describe("Application name exactly as `desktop_list_apps` reports it."),
        reason: z
          .string()
          .trim()
          .max(200)
          .optional()
          .describe(
            "Short, plain reason shown to the person, e.g. 'to fill in the form you asked for'.",
          ),
      }),
    },
    handler: async (input: unknown) => {
      if (!callerAgentId) {
        return refused("COMPUTER_USE_INPUT_INVALID", "Computer use needs an agent identity.");
      }
      const parsed = z.object({ app: z.string(), reason: z.string().optional() }).safeParse(input);
      if (!parsed.success) {
        return refused("COMPUTER_USE_INPUT_INVALID", "Name the application to ask about.");
      }
      try {
        const result = await service.requestAppAccess(callerAgentId, parsed.data);
        return {
          content: [{ type: "text", text: describeAccessResult(result) }],
          structuredContent: {
            ok: result.status === "allowed" || result.status === "already_allowed",
            status: result.status,
            ...(result.app ? { app: result.app } : {}),
            ...(result.status === "unavailable" ? { reason: result.reason } : {}),
          },
        };
      } catch (error) {
        if (isComputerUseError(error)) {
          return refused(error.code, await shownError(callerAgentId, error.message));
        }
        throw error;
      }
    },
  };
}

const shownError = async (agentId: string, message: string) =>
  (await ambleGatesOff(agentId)) ? message : redactMcpError(message);

/**
 * Tool bindings for the built-in `lyre` catalog.
 *
 * Registration is decided when the agent starts; the handler re-reads the host
 * switch on every call, so turning computer use off refuses the next call even
 * in an agent that already has the tool listed.
 */
export function createComputerUseToolBindings(params: {
  service: ComputerUseService;
  callerAgentId: string | undefined;
}): ComputerUseToolBinding[] {
  const { service, callerAgentId } = params;
  const helperBindings: ComputerUseToolBinding[] = COMPUTER_USE_TOOL_NAMES.map((name) => ({
    name,
    config: {
      title: TITLES[name],
      description: `Desktop application control on this computer. ${DESCRIPTIONS[name]}`,
      inputSchema: SCHEMAS[name],
    },
    handler: async (input: unknown, context: AmbleToolExecutionContext) => {
      if (!callerAgentId) {
        return refused("COMPUTER_USE_INPUT_INVALID", "Computer use needs an agent identity.");
      }
      if (context.signal?.aborted) {
        return refused("COMPUTER_USE_CALL_FAILED", "The call was cancelled.");
      }
      try {
        const result = await service.call(callerAgentId, name, input);
        return {
          content: result.content,
          ...(result.isError === true ? { isError: true } : {}),
        };
      } catch (error) {
        if (isComputerUseError(error)) {
          return refused(error.code, await shownError(callerAgentId, error.message));
        }
        throw error;
      }
    },
  }));
  return [...helperBindings, requestAccessBinding(service, callerAgentId)];
}

function refused(code: string, message: string): AmbleToolResult {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
    structuredContent: { code },
  };
}

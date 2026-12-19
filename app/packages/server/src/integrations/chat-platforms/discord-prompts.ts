import { Actions, Button, Card, CardText, type Thread } from "chat";
import {
  CHANNEL_CODE_DIAGNOSTICS,
  approvalNotice,
  scopeForAction,
  settledCardText,
  type ChannelPromptInbox,
  type ChannelPromptSurface,
} from "../../features/chat-agents/channel-prompts/index.js";
import { DISCORD_APPROVAL_TEXT } from "./approval-text.js";

export const DISCORD_CODE_ACTION = "amble-code";
export const DISCORD_APPROVE_ACTION = "amble-ok";
export const DISCORD_APPROVE_SESSION_ACTION = "amble-ok-s";
export const DISCORD_APPROVE_ALWAYS_ACTION = "amble-ok-a";
export const DISCORD_DENY_ACTION = "amble-no";
const MODAL_PREFIX = "amble-code-modal";
/** The SDK joins action id and value with a newline in a component custom id. */
const CUSTOM_ID_DELIMITER = "\n";
const EPHEMERAL = 64;

/**
 * Discord prompts for one chat turn: a card with a button that opens a modal (the code never
 * goes through a channel message), or Approve/Deny buttons. The SDK adapter defers every
 * component interaction before our code could show a modal, so answers are taken by
 * `createDiscordInteractionHook`, which runs first and consumes only Amble's own ids.
 */
export function createDiscordPromptSurface(options: {
  thread: Pick<Thread, "post">;
  capabilities?: { code: boolean; approval: boolean };
}): ChannelPromptSurface {
  const sent = new Map<
    string,
    { delete(): Promise<void>; edit?(content: unknown): Promise<unknown> }
  >();
  const post = async (token: string, card: ReturnType<typeof Card>) => {
    const message = await options.thread.post(card);
    sent.set(
      token,
      message as { delete(): Promise<void>; edit?(content: unknown): Promise<unknown> },
    );
  };
  return {
    capabilities: options.capabilities ?? { code: true, approval: true },
    showsWhole: DISCORD_APPROVAL_TEXT.shows!,
    async sendText(value) {
      // A plain message before the card; mention syntax is defused so nobody is notified.
      // In a code block: spoilers, links and other markup would hide or change characters.
      await options.thread.post(DISCORD_APPROVAL_TEXT.literal!(value.replaceAll("@", "@\u200b")));
    },
    async sendCodePrompt({ token, label }) {
      await post(
        token,
        Card({
          title: "One-time code needed",
          children: [
            CardText(
              `${label}\nOnly you can answer. The code goes into a private form, not the chat, and the agent never sees it.`,
            ),
            Actions([Button({ id: DISCORD_CODE_ACTION, label: "Enter code", value: token })]),
          ],
        }),
      );
    },
    async sendApprovalPrompt({ token, title, detail, scopes, denyOnly }) {
      await post(
        token,
        Card({
          title,
          children: [
            CardText(
              detail ? DISCORD_APPROVAL_TEXT.literal!(detail) : "The agent is asking to continue.",
            ),
            Actions([
              ...(denyOnly
                ? []
                : [
                    Button({
                      id: DISCORD_APPROVE_ACTION,
                      label: "Approve once",
                      style: "primary",
                      value: token,
                    }),
                  ]),
              ...(!denyOnly && scopes.includes("session")
                ? [
                    Button({
                      id: DISCORD_APPROVE_SESSION_ACTION,
                      label: "Approve for session",
                      value: token,
                    }),
                  ]
                : []),
              ...(!denyOnly && scopes.includes("always")
                ? [
                    Button({
                      id: DISCORD_APPROVE_ALWAYS_ACTION,
                      label: "Always approve",
                      value: token,
                    }),
                  ]
                : []),
              Button({ id: DISCORD_DENY_ACTION, label: "Deny", style: "danger", value: token }),
            ]),
          ],
        }),
      );
    },
    async withdraw(token, _reason, outcome) {
      const message = sent.get(token);
      sent.delete(token);
      if (!message) return;
      // Rewrite the card into one settled line with no buttons; delete it only if it cannot be edited.
      if (outcome && message.edit) {
        const edited = await message
          .edit(
            Card({
              title: "Request settled",
              children: [CardText(settledCardText(outcome.kind, outcome.status))],
            }),
          )
          .then(
            () => true,
            () => false,
          );
        if (edited) return;
      }
      await message.delete();
    },
  };
}

/** The slice of a discord.js interaction the hook uses. */
export interface DiscordInteractionLike {
  user: { id: string };
  channelId: string | null;
  /** Absent or null in a direct message. */
  guildId?: string | null;
  customId?: string;
  isButton?(): boolean;
  isModalSubmit?(): boolean;
  reply(options: { content: string; flags?: number }): Promise<unknown>;
  deferReply?(options: { flags?: number }): Promise<unknown>;
  editReply?(options: { content: string }): Promise<unknown>;
  showModal?(modal: unknown): Promise<unknown>;
  fields?: { getTextInputValue(id: string): string };
}

function split(customId: string): { action: string; value: string } {
  const index = customId.indexOf(CUSTOM_ID_DELIMITER);
  return index < 0
    ? { action: customId, value: "" }
    : { action: customId.slice(0, index), value: customId.slice(index + 1) };
}

const MODAL_NOTICES: Partial<Record<string, string>> = {
  accepted: "Thanks. The code was used.",
  invalid_code: "That does not look like a code. Press the button again to retry.",
  failed: "I could not use that code on the page.",
  wrong_author: "This prompt is not yours.",
};

export const DISCORD_STALE_NOTICE =
  "That request has ended, or it is from before Amble restarted. Nothing was used. Ask the agent again if you still need it.";

/**
 * Returns true when the interaction was Amble's (and was answered). Order matters: the
 * allowlist and channel are checked before anything the person typed is read, then the broker
 * binds the answer to the turn's author.
 */
export function createDiscordInteractionHook(deps: {
  prompts: ChannelPromptInbox;
  allowedUserIds: readonly string[];
  allowedChannelIds: readonly string[];
  /** The connection's access policy (ADR-0202); falls back to the two lists when absent. */
  admits?: (userId: string, channelId: string, chatKind: "dm" | "group") => boolean;
  onDiagnostic?: (code: string) => void;
}): (interaction: DiscordInteractionLike) => Promise<boolean> {
  const ephemeral = (interaction: DiscordInteractionLike, content: string) =>
    interaction.reply({ content, flags: EPHEMERAL }).then(
      () => undefined,
      () => undefined,
    );
  const DISCORD_BUTTON_ACTIONS = new Set<string>([
    DISCORD_CODE_ACTION,
    DISCORD_APPROVE_ACTION,
    DISCORD_APPROVE_SESSION_ACTION,
    DISCORD_APPROVE_ALWAYS_ACTION,
    DISCORD_DENY_ACTION,
  ]);
  const isPermitted = (userId: string, channelId: string, guildId: string | null | undefined) =>
    deps.admits
      ? deps.admits(userId, channelId, guildId ? "group" : "dm")
      : deps.allowedUserIds.includes(userId) && deps.allowedChannelIds.includes(channelId);
  async function openCodeModal(
    interaction: DiscordInteractionLike,
    token: string,
    channelId: string,
    userId: string,
  ) {
    const live = deps.prompts.liveCodeTokenFor({ platform: "discord", channelId, userId });
    if (!deps.prompts.isLive(token)) {
      deps.onDiagnostic?.(CHANNEL_CODE_DIAGNOSTICS.requestEnded);
      await ephemeral(interaction, DISCORD_STALE_NOTICE);
    } else if (live !== token) await ephemeral(interaction, "This prompt is not yours.");
    else
      await interaction
        .showModal?.({
          custom_id: `${MODAL_PREFIX}${CUSTOM_ID_DELIMITER}${token}`,
          title: "One-time code",
          components: [
            {
              type: 1,
              components: [
                {
                  type: 4,
                  custom_id: "code",
                  label: "Code",
                  style: 1,
                  min_length: 1,
                  max_length: 32,
                  required: true,
                },
              ],
            },
          ],
        })
        .catch(() => undefined);
  }
  async function answerApproval(
    interaction: DiscordInteractionLike,
    action: string,
    token: string,
    userId: string,
  ) {
    const approveScope = scopeForAction(action, {
      once: DISCORD_APPROVE_ACTION,
      session: DISCORD_APPROVE_SESSION_ACTION,
      always: DISCORD_APPROVE_ALWAYS_ACTION,
    });
    const outcome = deps.prompts.decide({
      token,
      platform: "discord",
      userId,
      approve: approveScope !== undefined,
      ...(approveScope ? { scope: approveScope } : {}),
    });
    let notice = DISCORD_STALE_NOTICE;
    if (outcome === "accepted") notice = approvalNotice(approveScope);
    else if (outcome === "wrong_author") notice = "This request is not yours.";
    await ephemeral(interaction, notice);
  }
  async function submitModal(interaction: DiscordInteractionLike, token: string, userId: string) {
    // Defer first: filling the page can take longer than Discord's 3 seconds.
    await interaction.deferReply?.({ flags: EPHEMERAL }).catch(() => undefined);
    let content = DISCORD_STALE_NOTICE;
    try {
      const code = interaction.fields?.getTextInputValue("code") ?? "";
      const outcome = await deps.prompts.submitCode({
        token,
        platform: "discord",
        userId,
        code,
      });
      content = MODAL_NOTICES[outcome] ?? DISCORD_STALE_NOTICE;
    } catch {
      content = "I could not use that code.";
    }
    await (interaction.editReply?.({ content }) ?? ephemeral(interaction, content)).catch(
      () => undefined,
    );
  }
  return async (interaction) => {
    const isModal = interaction.isModalSubmit?.() === true;
    const isButton = interaction.isButton?.() === true;
    if (!isModal && !isButton) return false;
    const { action, value: token } = split(interaction.customId ?? "");
    const modalToken = isModal && action === MODAL_PREFIX ? token : undefined;
    const buttonAction = isButton && DISCORD_BUTTON_ACTIONS.has(action) ? action : undefined;
    if (!modalToken && !buttonAction) return false;

    const userId = interaction.user.id;
    const channelId = interaction.channelId ?? "";
    // Authorise before parse: nothing below reads the typed value until this passes.
    if (!isPermitted(userId, channelId, interaction.guildId)) {
      deps.onDiagnostic?.(CHANNEL_CODE_DIAGNOSTICS.senderNotAllowed);
      await ephemeral(interaction, "You are not allowed to answer this.");
      return true;
    }
    if (buttonAction === DISCORD_CODE_ACTION)
      await openCodeModal(interaction, token, channelId, userId);
    else if (buttonAction) await answerApproval(interaction, buttonAction, token, userId);
    // Modal submit.
    else await submitModal(interaction, modalToken!, userId);
    return true;
  };
}

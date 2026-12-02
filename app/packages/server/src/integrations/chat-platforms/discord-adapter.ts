import { DiscordAdapter, type DiscordAdapterConfig } from "@chat-adapter/discord";
import type { Interaction } from "discord.js";
import type { DiscordInteractionLike } from "./discord-prompts.js";

/**
 * The SDK's Gateway path calls `deferUpdate()` on every component interaction before any
 * handler runs, and a modal can only be the first response to an interaction. This subclass
 * offers each interaction to Amble's hook first; the hook consumes only Amble's own prompt ids
 * and everything else falls through to the SDK unchanged.
 */
export class AmbleDiscordAdapter extends DiscordAdapter {
  private readonly ambleHook: (interaction: DiscordInteractionLike) => Promise<boolean>;

  constructor(
    config: DiscordAdapterConfig,
    hook: (interaction: DiscordInteractionLike) => Promise<boolean>,
  ) {
    super(config);
    this.ambleHook = hook;
  }

  protected override async handleGatewayInteraction(interaction: Interaction): Promise<void> {
    const handled = await this.ambleHook(interaction as unknown as DiscordInteractionLike).catch(
      () => false,
    );
    if (handled) return;
    await super.handleGatewayInteraction(interaction);
  }
}

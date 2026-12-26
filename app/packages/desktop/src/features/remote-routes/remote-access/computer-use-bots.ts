import { z } from "zod";

/** Agent control of this computer through remote desktop, over the same owner call (ADR-0165). */
export const ComputerUseRemoteDesktopRequestSchema = z.union([
  z.object({ readRemoteDesktop: z.literal(true) }).strict(),
  z.object({ remoteDesktopEnabled: z.boolean() }).strict(),
]);

/** Hide this computer's screen during a person's Remote Desktop session, over the same owner call. */
export const ComputerUsePrivacyCurtainRequestSchema = z.union([
  z.object({ readPrivacyCurtain: z.literal(true) }).strict(),
  z.object({ privacyCurtainEnabled: z.boolean() }).strict(),
]);

/** The Bot switch for this Windows computer, sent over the computer-use owner call (ADR-0398). */
export const ComputerUseBotsRequestSchema = z.union([
  z.object({ listBots: z.literal(true) }).strict(),
  z.object({ agentId: z.string().min(1).max(160), botEnabled: z.boolean() }).strict(),
]);

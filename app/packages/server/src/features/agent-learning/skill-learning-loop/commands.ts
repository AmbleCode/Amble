import { z } from "zod";
import {
  ModelSchema,
  SourceSchema,
  fail,
  type LearningAccess,
  type ProposalReceipt,
} from "./contracts.js";
import type { SkillLearningLoopService } from "./service.js";
import { assertAccess } from "./service.js";

const CommandSchema = z.strictObject({
  text: z.string().min(1).max(1000),
  source: SourceSchema,
  learner: ModelSchema,
  consentId: z.string().min(1).max(200),
});
/** Composer/CLI supplies the explicit source selection and owner-reviewed disclosure admission.
 * Parsing a slash command never manufactures a source grant, provider choice or consent. */
export async function executeLearningCommand(
  service: SkillLearningLoopService,
  access: LearningAccess,
  input: unknown,
): Promise<ProposalReceipt[]> {
  await assertAccess(access);
  const parsed = CommandSchema.safeParse(input);
  if (!parsed.success) fail("INVALID");
  const { text, ...review } = parsed.data;
  const match = /^\/(learn|refine)(?:\s+([\s\S]*))?$/u.exec(text.trim());
  if (!match) fail("INVALID");
  const request = { ...review, focus: match[2] ?? "" };
  if (match[1] === "learn") return service.learn(access, request);
  return service.refine(access, request);
}

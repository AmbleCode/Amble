import type { ProviderSubagentDescriptorPayload } from "@getpaseo/protocol/messages";

/**
 * Reads the model a provider child actually ran on, if the host reported one.
 *
 * A provider may accept the model it was asked for and still run a different one, so the requested
 * model is not evidence. Clients display nothing rather than implying a model they cannot verify:
 * `null` here means "the host did not say", which is different from "the host said there is none".
 *
 * Only the typed, turn-bound native report supplies this fact. Missing reports, including
 * descriptors from older hosts, remain unavailable. Subtitle parsing cannot establish it.
 */
export function providerSubagentEffectiveModel(
  descriptor: ProviderSubagentDescriptorPayload | null | undefined,
): string | null {
  return descriptor?.reportedModel?.modelId ?? null;
}

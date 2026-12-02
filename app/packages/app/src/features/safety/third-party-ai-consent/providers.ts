/**
 * The third-party AI services this product routes user data to on the user's behalf.
 *
 * Guideline 5.1.2(i) requires a disclosure that names each provider and explicit
 * permission before the first share. This registry describes the existing named
 * managed service (hosted voice; hosted AI models are no longer offered). Configured BYOK, routed models and other recipients need
 * separate destination/consent qualification before Store distribution; these
 * switches do not establish permission for an unknown recipient.
 */
export type ThirdPartyAiProviderId = "managed-voice";

export interface ThirdPartyAiProvider {
  id: ThirdPartyAiProviderId;
  /** The company that receives the data. The disclosure must name it, not a category. */
  vendor: string;
  /** The in-product feature name, so the user recognises what they are enabling. */
  productLabel: string;
  /** Plain-language label for what leaves the device. */
  dataLabel: string;
  /** Plain-language statement of what the vendor does with it. */
  purpose: string;
}

export const THIRD_PARTY_AI_PROVIDERS: readonly ThirdPartyAiProvider[] = [
  {
    id: "managed-voice",
    vendor: "Groq",
    productLabel: "Voice",
    dataLabel: "the audio you record with dictation or voice mode",
    purpose: "transcribe your speech into text",
  },
] as const;

export function thirdPartyAiProvider(id: ThirdPartyAiProviderId): ThirdPartyAiProvider {
  const provider = THIRD_PARTY_AI_PROVIDERS.find((entry) => entry.id === id);
  if (!provider) throw new Error(`Unknown third-party AI provider: ${id}`);
  return provider;
}

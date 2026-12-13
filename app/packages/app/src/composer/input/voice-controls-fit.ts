import { TOOLBAR_CONTROL_GAPS, TOOLBAR_DISC_SIZES } from "@/components/ui/control-geometry";
import type { ControlSizing } from "@/components/ui/control-sizing";

export interface VoiceControlsFitInput {
  /** Measured width of the composer button row; 0 until the first layout. */
  rowWidth: number;
  sizing: ControlSizing;
  /** Both a dictation and a realtime voice-mode button would be shown. */
  hasMultipleVoiceOptions: boolean;
  /** The row renders the shared toolbar (not a separate setup row). */
  shared: boolean;
  /** The usage indicator sits in this row, ahead of the voice controls. */
  hasUsageInRow: boolean;
  /** Attachment control present on the left. */
  hasAttachment: boolean;
}

// Agent controls keep at least this many toolbar controls' worth of room before voice grows.
const MINIMUM_AGENT_CONTROLS = 3;

/**
 * The narrowest row that still fits every control uncollapsed: attachment and the agent
 * controls' floor on the left, then dictation, voice mode and Send (plus usage) on the right.
 * Below it the two voice buttons fold into one menu so Send and the agent controls keep
 * their targets.
 */
export function minimumVoiceControlsRowWidth(input: VoiceControlsFitInput): number {
  const step = TOOLBAR_DISC_SIZES[input.sizing] + TOOLBAR_CONTROL_GAPS[input.sizing];
  const left = (input.hasAttachment ? 1 : 0) + MINIMUM_AGENT_CONTROLS;
  const right = 3 + (input.hasUsageInRow ? 1 : 0);
  return (left + right) * step;
}

export function shouldCondenseVoiceControls(input: VoiceControlsFitInput): boolean {
  if (!input.hasMultipleVoiceOptions || !input.shared || input.rowWidth <= 0) return false;
  return input.rowWidth < minimumVoiceControlsRowWidth(input);
}

/**
 * Voice mode sits beside dictation only while Stop holds the trailing disc. While Send does, the
 * row would paint two trailing actions and push the dictation and context controls sideways; the
 * empty composer brings voice mode back on the disc itself.
 */
export function showsInlineVoiceMode(trailingAction: string): boolean {
  return trailingAction === "active";
}

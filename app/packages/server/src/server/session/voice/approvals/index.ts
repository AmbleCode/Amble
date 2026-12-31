/**
 * One car call's spoken approvals: the computer reads the call agent's pending request out,
 * then matches the next thing the person says to that request and no other.
 */
import type pino from "pino";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../agent/agent-sdk-types.js";
import {
  describeVoiceRequest,
  isExplicitAnswer,
  matchVoiceAnswer,
  type VoiceRequest,
} from "./request.js";

/** How long after it was read a request can be answered by voice. */
export const VOICE_ANSWER_WINDOW_MS = 20_000;
/** Speech that starts this soon after the car spoke is taken for its own echo. */
export const VOICE_ECHO_GUARD_MS = 500;

export interface VoiceApprovalSource {
  pending(agentId: string): AgentPermissionRequest[];
  subscribe(agentId: string, onChange: () => void): () => void;
  /** Applies the same checks as an answer tapped on the phone; throws when one refuses. */
  respond(agentId: string, requestId: string, response: AgentPermissionResponse): Promise<void>;
}

export interface VoiceApprovalsOptions {
  agentId: string;
  allowByVoice: boolean;
  source: VoiceApprovalSource;
  /** Speaks a line in the call. Resolves true only when the phone played all of it. */
  say(text: string): Promise<boolean>;
  logger: pino.Logger;
}

interface Announced {
  request: VoiceRequest;
  reading: boolean;
  openedAt: number;
  /** The read-out was cut short or not played: only refusing is left. */
  heard: boolean;
}

export class VoiceApprovals {
  private current: Announced | null = null;
  private readonly announced = new Set<string>();
  private speaking = 0;
  private quietSince = 0;
  private unsubscribe: (() => void) | null = null;
  private disposed = false;

  constructor(private readonly options: VoiceApprovalsOptions) {}

  start(): void {
    this.unsubscribe = this.options.source.subscribe(this.options.agentId, () => this.sync());
    this.sync();
  }

  dispose(): void {
    this.disposed = true;
    this.current = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** A request is being read: the microphone is hearing the car, not the person. */
  get reading(): boolean {
    return this.current?.reading === true;
  }

  /** Marks other speech in the call; nothing that starts during it can answer. */
  beginSpeech(): () => void {
    this.speaking += 1;
    return () => {
      this.speaking -= 1;
      this.quietSince = Date.now();
    };
  }

  /**
   * What to do with a finished utterance that began at `startedAt`: "pass" sends it to the
   * agent as usual, "consume" keeps it from the agent, whether or not it answered anything.
   */
  async handleTranscript(text: string, startedAt: number | null): Promise<"pass" | "consume"> {
    this.sync();
    const entry = this.current;
    const explicit = isExplicitAnswer(text);
    if (!entry) {
      if (!explicit) return "pass";
      void this.speak("No request is waiting for a voice answer.");
      return "consume";
    }
    const quiet = Math.max(entry.openedAt, this.quietSince) + VOICE_ECHO_GUARD_MS;
    if (entry.reading || this.speaking > 0 || startedAt === null || startedAt < quiet)
      return "consume";
    if (startedAt > entry.openedAt + VOICE_ANSWER_WINDOW_MS) {
      if (!explicit) return "pass";
      void this.speak("The time to answer by voice has passed. Check your iPhone.");
      return "consume";
    }
    const answer = matchVoiceAnswer(text, entry.request);
    if (!answer) return "consume";
    let response: AgentPermissionResponse | null | undefined = entry.request.deny;
    let done = "Denied.";
    if (answer.kind === "allow") {
      response = entry.heard ? entry.request.allow : null;
      done = "Allowed once.";
    } else if (answer.kind === "option") {
      response = entry.heard ? entry.request.options[answer.index]?.response : null;
      done = "Answered.";
    }
    if (!response) {
      void this.speak("That cannot be done by voice. Check your iPhone.");
      return "consume";
    }
    // Used once: a repeat of the phrase finds nothing to answer.
    this.current = null;
    try {
      await this.options.source.respond(this.options.agentId, entry.request.requestId, response);
    } catch (error) {
      this.options.logger.warn({ err: error }, "A spoken answer was refused");
      done = "That could not be answered by voice. Check your iPhone.";
    }
    void this.speak(done);
    return "consume";
  }

  /** Follows the pending requests: drops a replaced or answered one, reads a new one. */
  private sync(): void {
    if (this.disposed) return;
    const request = describeVoiceRequest(this.options.source.pending(this.options.agentId), {
      allowByVoice: this.options.allowByVoice,
    });
    if (request?.fingerprint === this.current?.request.fingerprint) return;
    this.current = null;
    if (!request || this.announced.has(request.fingerprint)) return;
    this.announced.add(request.fingerprint);
    void this.announce(request);
  }

  private async announce(request: VoiceRequest): Promise<void> {
    const entry: Announced = { request, reading: true, openedAt: 0, heard: false };
    this.current = entry;
    const heard = await this.speak(request.spoken);
    entry.heard = heard;
    entry.openedAt = Date.now();
    entry.reading = false;
  }

  private async speak(text: string): Promise<boolean> {
    if (this.disposed) return false;
    const end = this.beginSpeech();
    try {
      return await this.options.say(text);
    } catch (error) {
      this.options.logger.warn({ err: error }, "Could not speak in the car call");
      return false;
    } finally {
      end();
    }
  }
}

import { normalizeStreamText, type StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

/**
 * Host-side ownership of injected keys and pointer buttons.
 *
 * Several authorized sessions can hold input at once (ADR-0031 allows one
 * native stream per screen, and an app session can run beside a desktop one).
 * OS input state is global, so a single unbind, helper failure or dropped
 * connection must not lift a key or button another session still holds. This
 * ledger owns which session pressed what and decides when the OS actually sees
 * a release: the release is forwarded only when the last owner lets go.
 *
 * It is pure bookkeeping. Nothing here touches the OS, so both the Windows and
 * the macOS sink share one tested rule and neither can drift into its own.
 */

export interface KeyIdentity {
  key: string;
  code?: string;
  /**
   * Canonical OS-key identity from the platform's own table. A legacy viewer
   * sends `key: "a"` and a current one sends `key: "a", code: "KeyA"`; both are
   * the same key on the target OS, so both must resolve to one held entry or one
   * session's release would leave the other's key down. Omitting it falls back
   * to the code-then-name identity.
   */
  native?: string;
}

export type PointerButton = "left" | "middle" | "right";

/**
 * What one accepted input event asks the OS to do, after ownership is applied.
 *
 * `event` is the command to write to the helper, and it is present on `forward`
 * and on an ownership-suppressed `suppress`. Both ledgers in the path refcount:
 * the host stops an event reaching the OS while another session owns it, but the
 * owner transition still has to reach the helper, or its own table keeps a stale
 * owner and the real owner's release would never produce a key-up. An unmatched
 * `suppress` carries nothing: this host never pressed it.
 */
export type OwnedInput =
  | { kind: "forward"; event?: StreamInputEvent }
  | { kind: "suppress"; event?: StreamInputEvent };

interface HeldKey {
  identity: KeyIdentity;
  owners: Set<string>;
}

/** A button press, absolute or relative. A relative one has no point: its release moves nothing. */
type ButtonEvent = StreamInputEvent & { kind: "pointer" | "pointer-relative" };

interface HeldButton {
  /** Last point the owning session reported, so a release lands where it pressed. */
  event: ButtonEvent;
  owners: Set<string>;
}

export function keyIdentity(identity: KeyIdentity): string {
  if (identity.native) return identity.native;
  return identity.code ? `code:${identity.code}` : `key:${identity.key}`;
}

export function keyEvent(identity: KeyIdentity, down: boolean): StreamInputEvent {
  return {
    kind: "key",
    key: identity.key,
    ...(identity.code !== undefined ? { code: identity.code } : {}),
    down,
  };
}

/** Pointer button held by this session, refreshed as it moves. */
function buttonOf(event: ButtonEvent): PointerButton {
  return event.button ?? "left";
}

/** A released button, keeping the point and the space the press was mapped in. */
function buttonRelease(event: ButtonEvent, button: PointerButton): StreamInputEvent {
  if (event.kind === "pointer-relative")
    return { kind: "pointer-relative", dx: 0, dy: 0, button, down: false };
  return {
    kind: "pointer",
    x: event.x,
    y: event.y,
    button,
    ...(event.space !== undefined ? { space: event.space } : {}),
    down: false,
  };
}

/**
 * Refcounted key and button ownership per session.
 *
 * Repeated downs for an already-held key are one ownership entry but still
 * reach the OS, because a viewer forwards auto-repeat and the remote surface
 * expects that cadence.
 */
export class InputOwnership {
  private readonly keys = new Map<string, HeldKey>();
  private readonly buttons = new Map<PointerButton, HeldButton>();

  /** Ownership for one key event: forward the press, or release the last owner. */
  applyKey(sessionId: string, identity: KeyIdentity, down: boolean): OwnedInput {
    const id = keyIdentity(identity);
    if (down) {
      const held = this.keys.get(id);
      if (held) {
        // One physical press: the first keydown owns it, a repeat does not.
        held.owners.add(sessionId);
        return { kind: "forward", event: keyEvent(held.identity, true) };
      }
      this.keys.set(id, { identity, owners: new Set([sessionId]) });
      return { kind: "forward", event: keyEvent(identity, true) };
    }
    const held = this.keys.get(id);
    if (!held) {
      // Nothing of ours is down. Forwarding an unmatched release would lift a
      // key the remote OS still holds for a reason we do not own.
      return { kind: "suppress" };
    }
    held.owners.delete(sessionId);
    // Another owner still holds the key, so no key-up reaches the OS. The owner
    // transition still has to reach the helper, or its own table would keep this
    // session's stale hold and never produce a key-up when the last owner
    // releases either.
    if (held.owners.size > 0) return { kind: "suppress", event: keyEvent(held.identity, false) };
    this.keys.delete(id);
    return { kind: "forward", event: keyEvent(held.identity, false) };
  }

  applyPointer(sessionId: string, event: ButtonEvent, down: boolean): OwnedInput {
    const button = buttonOf(event);
    if (down) {
      const held = this.buttons.get(button) ?? { event, owners: new Set<string>() };
      held.owners.add(sessionId);
      // Keep the most recent press/move position for this button so an unbind
      // releases at the pointer rather than at the screen origin.
      held.event = event;
      this.buttons.set(button, held);
      return { kind: "forward" };
    }
    const held = this.buttons.get(button);
    if (!held) return { kind: "suppress" };
    held.event = event;
    held.owners.delete(sessionId);
    const release = buttonRelease(held.event, button);
    if (held.owners.size > 0) return { kind: "suppress", event: release };
    this.buttons.delete(button);
    return { kind: "forward", event: release };
  }

  /** Refreshes the stored release point for buttons this session holds. */
  notePointer(sessionId: string, event: StreamInputEvent & { kind: "pointer" }): void {
    const button = buttonOf(event);
    const held = this.buttons.get(button);
    if (held?.owners.has(sessionId)) held.event = event;
  }

  /**
   * Everything one session still holds, in press order, as the releases the OS
   * needs. Sessions with no ownership contribute nothing, so a rebind or a
   * second `endSession` cannot touch input it never pressed.
   */
  releasesFor(sessionId: string): StreamInputEvent[] {
    const releases: StreamInputEvent[] = [];
    for (const [button, held] of this.buttons) {
      if (!held.owners.delete(sessionId) || held.owners.size > 0) continue;
      this.buttons.delete(button);
      releases.push(buttonRelease(held.event, button));
    }
    for (const [id, held] of this.keys) {
      if (!held.owners.delete(sessionId) || held.owners.size > 0) continue;
      this.keys.delete(id);
      releases.push(keyEvent(held.identity, false));
    }
    return releases;
  }

  /** Sessions currently owning any key or button. */
  owners(): string[] {
    const sessions = new Set<string>();
    for (const held of this.keys.values()) for (const owner of held.owners) sessions.add(owner);
    for (const held of this.buttons.values()) for (const owner of held.owners) sessions.add(owner);
    return [...sessions];
  }

  reset(): void {
    this.keys.clear();
    this.buttons.clear();
  }
}

/** What the host decided to do with one accepted input event. */
export type HostInputPolicy =
  | { kind: "write"; event: StreamInputEvent }
  | { kind: "drop" }
  | { kind: "deny"; code: "STREAM_INPUT_DENIED" };

/**
 * The host half of the input policy, shared by both sinks so they cannot drift.
 *
 * Keys and buttons are refcounted: a press is forwarded, and a release reaches
 * the OS only for the last owner while still reaching the helper either way, so
 * the helper's own table learns the same transition. Committed text is
 * re-validated here, because an event that reached the sink without passing the
 * wire contract must insert nothing rather than a partial string.
 */
export function applyHostInputPolicy(
  ownership: InputOwnership,
  sessionId: string,
  event: StreamInputEvent,
  canonicalKey: (event: { key: string; code?: string }) => string,
): HostInputPolicy {
  if (event.kind === "key") {
    const owned = ownership.applyKey(
      sessionId,
      {
        key: event.key,
        ...(event.code !== undefined ? { code: event.code } : {}),
        native: canonicalKey(event),
      },
      event.down !== false,
    );
    if (owned.event) return { kind: "write", event: owned.event };
    return owned.kind === "forward" ? { kind: "write", event } : { kind: "drop" };
  }
  if (event.kind === "text") {
    const text = normalizeStreamText(event.text);
    if (text === null) return { kind: "deny", code: "STREAM_INPUT_DENIED" };
    return { kind: "write", event: { kind: "text", text } };
  }
  if (event.kind === "pointer" && event.down === undefined) {
    ownership.notePointer(sessionId, event);
    return { kind: "write", event };
  }
  if (event.kind === "pointer-relative" && event.down === undefined)
    return { kind: "write", event };
  if (event.kind === "pointer" || event.kind === "pointer-relative") {
    const owned = ownership.applyPointer(sessionId, event, event.down === true);
    if (owned.event) return { kind: "write", event: owned.event };
    return owned.kind === "forward" ? { kind: "write", event } : { kind: "drop" };
  }
  return { kind: "write", event };
}

/**
 * Per-session binding generation.
 *
 * Capture topology can call `endSession` or a newer `startSession` while an
 * older `startSession` is still awaiting helper launch. Each session's
 * generation is bumped on every `start` and every `end`, and a caller captures
 * its generation before awaiting: if the value moved while it waited, its bind
 * is stale and must not be written, which is what stops a retired or older
 * pending start from recreating an ended session or overwriting newer geometry.
 *
 * Tokens come from one monotonic counter, and the counter is never reset. A
 * retired session's tombstone may be dropped, because no token is ever reused;
 * resetting the counter on close would hand the next start token 1 again and let
 * an older pending start holding token 1 look current.
 */
export class BindingGenerations {
  private readonly current = new Map<string, number>();
  private counter = 0;

  start(sessionId: string): number {
    const next = ++this.counter;
    this.current.set(sessionId, next);
    return next;
  }

  /** Invalidates the session: any in-flight start from before now is stale. */
  retire(sessionId: string): void {
    this.current.delete(sessionId);
    this.counter++;
  }

  /** True only while `generation` is still the session's newest one. */
  isCurrent(sessionId: string, generation: number): boolean {
    return this.current.get(sessionId) === generation;
  }

  /** Forgets every fence; used when the sink itself is torn down. */
  clear(): void {
    this.current.clear();
  }
}

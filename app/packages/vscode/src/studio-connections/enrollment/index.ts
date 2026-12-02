/**
 * Explicit owner enrollment for the extension.
 *
 * This is the existing owner policy, not a new one. It follows
 * `app/packages/app/src/features/remote-routes/remote-access/client/enrollment-client.ts` and
 * the identity step in `client-identity`:
 *
 * - The pasted text is parsed with the protocol's own parsers. A pairing URL goes
 *   through `parseOwnerInvitation`, which accepts the `#offer=` form and the raw
 *   JSON; an owner LAN enrollment goes through `OwnerEnrollmentInvitationSchema`.
 * - One enrollment at a time per service (`OWNER_ENROLLMENT_BUSY`).
 * - The identity proof uses the real `performIdentityOperation` from
 *   `@getpaseo/relay/e2ee`: it runs the challenge over the pinned encrypted
 *   transport, validates the host's challenge context against the operation, the
 *   authority digest and the install's stable public key, then sends the frame
 *   with a signature from that install key. Operation `owner.enroll`, the pasted
 *   code as authority. It is not hand-written.
 * - The enroll frame is `{ type: 'lyre.owner.enroll', code, deviceModel }`.
 * - The reply must match the owner's schema exactly, and:
 *   - a `developer` scope in the reply is refused, so a developer code wrapped in
 *     an owner invitation never enrolls as an owner;
 *   - the granted permissions must equal the invitation's set exactly, because
 *     the host derives the grant kind from its own record.
 * - The credential reaches SecretStorage only through
 *   `connectionsService.savePairedHost`. The pairing code is discarded: it is
 *   never stored, logged or returned.
 *
 * The deadline covers the whole operation, including reading the install key and
 * opening the channel. Dispose and abort are re-checked after every await, so a
 * late reply cannot persist a grant into a disposed service or a withdrawn
 * workspace.
 *
 * Account enrollment is deliberately absent: owner pairing from pasted text only,
 * with no account path and no ambient migration from another store.
 */
import { performIdentityOperation } from "@getpaseo/relay/e2ee";
import { OwnerEnrollmentInvitationSchema } from "@getpaseo/protocol/owner-lan";
import { RemotePermissionsSchema } from "@getpaseo/protocol/remote-access";
import { parseOwnerInvitation } from "@getpaseo/protocol/connection-offer";
import { DeveloperScopeSchema } from "@getpaseo/protocol/developer-access";
import { z } from "zod";
import { studioConnectionError } from "../errors";
import type { SavePairedHostInput, SavedStudioRoute, StudioOwnerOffer } from "../records";
import type { StudioConnectionsService } from "../service";

/** The reply the owner enrollment flow accepts. Mirrors the owner's own schema. */
const OwnerEnrollmentReplySchema = z
  .object({
    principalId: z.string().min(1).max(200),
    label: z.string().max(80),
    credential: z.string().min(1).max(128),
    permissions: RemotePermissionsSchema,
    developer: DeveloperScopeSchema.optional(),
  })
  .strict();

/** The install's stable device key. Never regenerated and never read from disk. */
export interface InstallationIdentity {
  readonly seed: string;
  readonly publicKey: string;
}

/** One bounded request/response over the pinned encrypted channel. */
export interface EnrollmentExchange {
  /** Sends one frame. The channel is already open. */
  send(data: string): void;
  /**
   * Sends one frame and resolves the host's reply.
   *
   * Rejects when `signal` aborts, when `deadlineMs` elapses, or when the reply is
   * larger than `maxResponseChars`. In every case the channel is closed, so no
   * request is left pending.
   */
  request(frame: unknown, maxResponseChars: number): Promise<unknown>;
  close(): void;
}

export interface StudioEnrollmentDependencies {
  readonly connections: StudioConnectionsService;
  /**
   * The install's device key, read from SecretStorage only. The parent's UI-free
   * existing generator creates it once; this module never generates, rotates or
   * persists one.
   */
  readonly installationIdentity: () => Promise<InstallationIdentity>;
  /**
   * Opens the pinned, already-encrypted channel for the invitation's offer, and
   * resolves only once the channel is actually open. The bounded native
   * exchange is parent-owned, so this module never wraps or re-bounds it.
   */
  readonly openChannel: (
    offer: StudioOwnerOffer,
    signal?: AbortSignal,
  ) => Promise<EnrollmentExchange>;
  /** Re-read before the pasted code is used and again before the credential is stored. */
  readonly isTrusted: () => boolean;
  /** Product/device label the host shows for this client. */
  readonly deviceModel: () => string;
  /** Whole-operation deadline, including key read, channel open and admission. */
  readonly deadlineMs?: number;
  /** Maximum accepted reply size, matching the owner's own exchange bound. */
  readonly maxResponseChars?: number;
  /**
   * The identity proof. Defaults to the real `performIdentityOperation`, which
   * exchanges the challenge over the pinned encrypted transport, checks the
   * host's challenge context against the operation, authority and install key,
   * and attaches a signature from that install key. Overridable only so the
   * step can be exercised without a live host; production must leave it unset.
   */
  readonly performIdentity?: typeof performIdentityOperation;
}

export interface EnrollOwnerInput {
  /** Exactly what the person pasted: a pairing URL, invitation JSON, or owner LAN JSON. */
  readonly pasted: string;
  readonly label?: string;
  readonly signal?: AbortSignal;
}

export interface StudioEnrollmentService {
  /** Enrolls from an explicitly pasted owner invitation and saves the record. */
  enrollOwner(input: EnrollOwnerInput): Promise<SavedStudioRoute>;
  dispose(): void;
}

const DEFAULT_DEADLINE_MS = 30_000;
const DEFAULT_MAX_RESPONSE_CHARS = 65_536;
const MAX_PASTED_CHARS = 8192;
/** Marks that the operation lost the race to the abort signal. */
const ABORTED = Symbol("studio enrollment aborted");

export function createStudioEnrollmentService(
  deps: StudioEnrollmentDependencies,
): StudioEnrollmentService {
  let enrolling = false;
  let disposed = false;
  /** In-flight operations, so dispose cancels them instead of just flagging it. */
  const active = new Set<AbortController>();

  return {
    async enrollOwner(input): Promise<SavedStudioRoute> {
      if (disposed) {
        throw studioConnectionError("AMBLE_STUDIO_CONNECTION_DISPOSED", { operation: "save" });
      }
      if (enrolling) {
        throw Object.assign(new Error("OWNER_ENROLLMENT_BUSY"), { code: "OWNER_ENROLLMENT_BUSY" });
      }
      enrolling = true;

      // One deadline for the whole operation, and one abort that races every
      // await inside it.
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      input.signal?.addEventListener("abort", onAbort, { once: true });
      // An already-aborted caller signal must stop the operation before the
      // install key is read or a channel is opened.
      if (input.signal?.aborted === true) controller.abort();
      const deadline = deps.deadlineMs ?? DEFAULT_DEADLINE_MS;
      active.add(controller);
      const timer = setTimeout(() => controller.abort(), deadline);
      timer.unref?.();

      let channel: EnrollmentExchange | undefined;
      /** Re-checked after every await: a late reply must not persist a grant. */
      const stillValid = (): void => {
        if (disposed || controller.signal.aborted) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_DISPOSED", { operation: "save" });
        }
        if (deps.isTrusted() !== true) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_UNTRUSTED", { operation: "save" });
        }
      };
      // A pending request on a stalled socket must not hold the operation open, so
      // abort resolves the shared promise, and closes the channel underneath it. It
      // never rejects, so a late abort can never surface as an unhandled rejection.
      let resolveOnAbort: ((value: typeof ABORTED) => void) | undefined;
      const aborted = new Promise<typeof ABORTED>((resolve) => {
        resolveOnAbort = resolve;
      });
      const onAbortCloses = () => {
        try {
          channel?.close();
        } catch {
          /* Already closed. */
        }
      };
      const onAbortStops = () => resolveOnAbort?.(ABORTED);
      controller.signal.addEventListener("abort", onAbortCloses, { once: true });
      controller.signal.addEventListener("abort", onAbortStops, { once: true });
      const race = async <T>(work: Promise<T>): Promise<T> => {
        stillValid();
        const winner = await Promise.race([work, aborted]);
        if (winner === ABORTED) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_DISPOSED", { operation: "save" });
        }
        return winner;
      };
      const stop = (): void => {
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", onAbort);
        controller.signal.removeEventListener("abort", onAbortCloses);
        controller.signal.removeEventListener("abort", onAbortStops);
        active.delete(controller);
      };

      try {
        const raw = input.pasted.trim();
        if (!raw || raw.length > MAX_PASTED_CHARS) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_INVALID_INPUT", {
            operation: "save",
          });
        }
        const invitation = parsePasted(raw);
        stillValid();

        const identity = await race(deps.installationIdentity());
        stillValid();

        // A channel that resolves after the deadline is closed instead of being
        // adopted, so a port that ignores the signal cannot leak a live channel.
        const opening = deps.openChannel(invitation.offer, controller.signal);
        opening.then(
          (late) => {
            if (controller.signal.aborted || disposed) {
              try {
                late.close();
              } catch {
                /* Already closed. */
              }
            }
            return undefined;
          },
          () => undefined,
        );
        channel = await race(opening);
        stillValid();

        const proveIdentity = deps.performIdentity ?? performIdentityOperation;
        const reply = await race(
          proveIdentity(
            async (frame) =>
              channel!.request(frame, deps.maxResponseChars ?? DEFAULT_MAX_RESPONSE_CHARS),
            { seed: identity.seed, publicKey: identity.publicKey },
            invitation.offer.serverId,
            "owner.enroll",
            invitation.code,
            {
              type: "lyre.owner.enroll",
              code: invitation.code,
              deviceModel: deps.deviceModel(),
            },
          ),
        );
        stillValid();

        const parsed = OwnerEnrollmentReplySchema.safeParse(reply);
        if (!parsed.success) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED", {
            operation: "save",
          });
        }
        const grant = parsed.data;
        // The host decides the grant kind. A developer scope in an owner reply is
        // refused even when the permission sets happen to match.
        if (grant.developer) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_SCOPE_DENIED", {
            operation: "save",
            grantedPermissions: grant.permissions,
          });
        }
        // The grant must equal what the invitation claimed, exactly.
        if (
          JSON.stringify([...grant.permissions].sort()) !==
          JSON.stringify([...invitation.permissions].sort())
        ) {
          throw studioConnectionError("AMBLE_STUDIO_CONNECTION_SCOPE_DENIED", {
            operation: "save",
            grantedPermissions: grant.permissions,
          });
        }

        // Trust is re-read immediately before the credential is stored.
        stillValid();
        const save: SavePairedHostInput = {
          label: input.label ?? grant.label ?? `Paired ${invitation.offer.serverId}`,
          offer: invitation.offer,
          credential: grant.credential,
          permissions: grant.permissions,
        };
        const record = await race(deps.connections.savePairedHost(save));
        stillValid();
        return record;
      } finally {
        stop();
        try {
          channel?.close();
        } catch {
          /* Already closed. */
        }
        // The pasted code is not retained past this scope.
        enrolling = false;
      }
    },
    dispose(): void {
      // Cancels in-flight work rather than only flagging it, so a pending reply
      // is released. `stillValid` still refuses a reply that arrives afterwards.
      disposed = true;
      for (const pending of active) pending.abort();
      active.clear();
    },
  };
}

/**
 * Parses what the person pasted, using the protocol's own parsers.
 *
 * A pairing URL or invitation JSON goes through `parseOwnerInvitation`, which
 * accepts the `https://…#offer=<base64url>` form, a `relay:` URI and raw JSON.
 * An owner LAN enrollment is JSON and goes through the owner LAN union.
 */
function parsePasted(raw: string): ReturnType<typeof OwnerEnrollmentInvitationSchema.parse> {
  const invalid = (): never => {
    throw studioConnectionError("AMBLE_STUDIO_CONNECTION_INVALID_INPUT", { operation: "save" });
  };
  try {
    // The protocol parser owns the URL, `#offer=` fragment, `relay:` URI and raw
    // JSON forms, so the extension accepts exactly what the product advertises.
    const fromLink = OwnerEnrollmentInvitationSchema.safeParse(parseOwnerInvitation(raw));
    if (fromLink.success) return fromLink.data;
  } catch {
    // The relay/link parser intentionally rejects the owner LAN kind. Its
    // rejection must not prevent the separate strict LAN JSON validation.
  }
  try {
    // An owner LAN enrollment is JSON and carries its own kind.
    return OwnerEnrollmentInvitationSchema.parse(JSON.parse(raw) as unknown);
  } catch {
    // A malformed paste is refused before any network call.
    return invalid();
  }
}

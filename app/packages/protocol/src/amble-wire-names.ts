/**
 * COMPAT(ambleWireNames): added in 0.2.10. Session message types that carry an earlier product
 * name, and the Amble spelling each one also has on the wire.
 *
 * Code still speaks the earlier names; only the connection edges translate. A host and a client
 * use the Amble spelling when both advertise it (`features.ambleWireNames`,
 * `CLIENT_CAPS.ambleWireNames`), so a 0.2.9 peer sees exactly what it did before. Remove the
 * earlier spellings on the date in `app/scripts/old-names.json`.
 */
export const EARLIER_MESSAGE_TYPES = [
  "create_paseo_worktree_request",
  "create_paseo_worktree_response",
  "lyre.host-directory.register.v1",
  "lyre.identity.challenge",
  "lyre.identity.denied",
  "lyre.manager-peer.admitted",
  "lyre.manager-peer.challenge",
  "lyre.manager-peer.denied",
  "lyre.manager-peer.execute",
  "lyre.manager-peer.execution",
  "lyre.manager-peer.proof",
  "lyre.manager-peer.result",
  "lyre.manager-peer.review",
  "lyre.native.frame",
  "lyre.native.frame.same",
  "lyre.native.idle-status",
  "lyre.native.input",
  "lyre.native.input.ack",
  "lyre.native.keep-running",
  "lyre.native.keep-running.ack",
  "lyre.native.open",
  "lyre.native.opened",
  "lyre.native.stream.ack",
  "lyre.native.stream.start",
  "lyre.native.stream.state",
  "lyre.native.stream.stop",
  "lyre.native.video.close",
  "lyre.native.video.closed",
  "lyre.native.video.ended",
  "lyre.native.video.open",
  "lyre.native.video.opened",
  "lyre.native.video.signal",
  "lyre.native.video.signal.ack",
  "lyre.owner.account",
  "lyre.owner.manage",
  "lyre.owner.managed",
  "lyre.owner.preview-offer",
  "lyre.owner.preview-unavailable",
  "lyre.owner.ready",
  "lyre.preview.associate",
  "lyre.preview.associated",
  "lyre.preview.auth.begin",
  "lyre.preview.auth.cancel",
  "lyre.preview.auth.complete",
  "lyre.preview.auth.status",
  "lyre.preview.build.chunk",
  "lyre.preview.build.files",
  "lyre.preview.credit",
  "lyre.preview.denied",
  "lyre.preview.diagnostics",
  "lyre.preview.render.close",
  "lyre.preview.render.closed",
  "lyre.preview.render.frame",
  "lyre.preview.render.input",
  "lyre.preview.render.input.ack",
  "lyre.preview.render.open",
  "lyre.preview.render.opened",
  "lyre.preview.render.video",
  "lyre.preview.render.video.ack",
  "lyre.preview.restore",
  "lyre.preview.restored",
  "lyre.preview.source-changed",
  "lyre.routing.list.get.request",
  "lyre.routing.list.get.response",
  "lyre.routing.list.save.request",
  "lyre.routing.list.save.response",
  "lyre.routing.usage.get.request",
  "lyre.routing.usage.get.response",
  "lyre.stream.close",
  "lyre.stream.connect",
  "lyre.stream.denied",
  "lyre.stream.input",
  "lyre.stream.open",
  "lyre.stream.revoked",
  "lyre.stream.signal",
  "lyre.stream.status",
  "lyre.studio-local.ready",
  "paseo_worktree_archive_request",
  "paseo_worktree_archive_response",
  "paseo_worktree_list_request",
  "paseo_worktree_list_response",
] as const;

function ambleSpelling(type: string): string {
  return type.replace("lyre.", "amble.").replace("paseo_", "amble_");
}

const TO_AMBLE = new Map<string, string>(
  EARLIER_MESSAGE_TYPES.map((type) => [type, ambleSpelling(type)]),
);
const FROM_AMBLE = new Map<string, string>(
  EARLIER_MESSAGE_TYPES.map((type) => [ambleSpelling(type), type]),
);

/** Renames the message's type, inside the session envelope if there is one. */
function rename<T>(message: T, names: ReadonlyMap<string, string>): T {
  if (typeof message !== "object" || message === null) return message;
  const { type, message: inner } = message as { type?: unknown; message?: unknown };
  if (type === "session") {
    const renamed = rename(inner, names);
    return renamed === inner ? message : { ...message, message: renamed };
  }
  const next = typeof type === "string" ? names.get(type) : undefined;
  return next === undefined ? message : { ...message, type: next };
}

/** For anything received: the Amble spelling becomes the one the code speaks. */
export function fromAmbleWire<T>(message: T): T {
  return rename(message, FROM_AMBLE);
}

/** For a peer that advertised the Amble names. */
export function toAmbleWire<T>(message: T): T {
  return rename(message, TO_AMBLE);
}

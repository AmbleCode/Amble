/**
 * Whether a connection arrived over this computer's pipe or Unix socket. A missing peer address
 * does not say so: Node also reports none for a TCP socket whose peer has already gone. The
 * handle is checked instead of the server, because extra TCP listeners hand their sockets to the
 * main server. A closed socket has no handle and is not local.
 */
export function isLocalIpcSocket(socket: object): boolean {
  const { remoteAddress, _handle } = socket as {
    remoteAddress?: string;
    _handle?: { constructor?: { name?: string } } | null;
  };
  return remoteAddress === undefined && _handle?.constructor?.name === "Pipe";
}

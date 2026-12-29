import { connect, type Socket } from "node:net";

type Connected = (error: Error | null, socket?: Socket) => void;

/**
 * A `ws` connection factory that looks up the owner endpoint for each attempt: a restarted
 * Windows host has a new pipe name. Node's HTTP client accepts the socket through the callback
 * when the factory returns nothing.
 */
export function dialCurrentEndpoint(socketPath: () => Promise<string>): typeof connect {
  const dial = (_options: unknown, connected: Connected): undefined => {
    socketPath().then(
      (path) => connected(null, connect(path)),
      (error: Error) => connected(error),
    );
  };
  return dial as unknown as typeof connect;
}

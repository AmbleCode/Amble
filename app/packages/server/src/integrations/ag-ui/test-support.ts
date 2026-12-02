import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { ProviderConnection, ProviderEvent } from "@getpaseo/plugin/server/provider";

export interface SeenRequest {
  headers: IncomingMessage["headers"];
  body: Record<string, unknown>;
}

export interface FakeAgUi {
  url: string;
  requests: SeenRequest[];
  /** Resolves true once a client dropped the connection mid-stream. */
  aborted: Promise<boolean>;
  close(): Promise<void>;
}

export type FakeHandler = (
  request: SeenRequest,
  response: ServerResponse,
  index: number,
) => void | Promise<void>;

export const sse = (event: Record<string, unknown>): string => `data: ${JSON.stringify(event)}\n\n`;

export function startSseHeaders(response: ServerResponse): void {
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
}

export async function startFakeAgUi(handler: FakeHandler): Promise<FakeAgUi> {
  const requests: SeenRequest[] = [];
  let markAborted: (value: boolean) => void = () => undefined;
  const aborted = new Promise<boolean>((resolve) => {
    markAborted = resolve;
  });
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const seen: SeenRequest = {
        headers: req.headers,
        body: JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"),
      };
      requests.push(seen);
      res.on("close", () => {
        if (!res.writableEnded) markAborted(true);
      });
      void handler(seen, res, requests.length - 1);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}/agent`,
    requests,
    aborted,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export function collect(connection: ProviderConnection) {
  const events: ProviderEvent[] = [];
  const off = connection.onEvent((event) => events.push(event));
  const waitFor = async (
    predicate: (event: ProviderEvent) => boolean,
    timeoutMs = 4000,
  ): Promise<ProviderEvent> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = events.find(predicate);
      if (found) return found;
      if (Date.now() > deadline) throw new Error("timed out waiting for provider event");
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  return { events, waitFor, off };
}

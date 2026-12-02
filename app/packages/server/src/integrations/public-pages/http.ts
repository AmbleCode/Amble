import { request as httpRequest, type RequestOptions } from "node:http";
import { request as httpsRequest } from "node:https";
import { PublicPageError, type PublicPageTarget } from "./policy.js";

export interface PublicPageResponse {
  status: number;
  headers: Readonly<Record<string, string | string[] | undefined>>;
  body: AsyncIterable<Uint8Array>;
  close(): void;
}
export type PublicPageTransport = (
  target: PublicPageTarget,
  signal: AbortSignal,
) => Promise<PublicPageResponse>;

/** No ambient proxy, cookie jar, authorization, cache, pool or second DNS lookup. */
export const requestPublicPage: PublicPageTransport = (target, signal) =>
  new Promise((resolve, reject) => {
    const options: RequestOptions = {
      method: "GET",
      agent: false,
      signal,
      maxHeaderSize: 16 * 1024,
      headers: {
        Accept: "text/html, text/plain;q=0.9",
        "Accept-Encoding": "identity",
        "User-Agent": "Amble-Public-Page-Reader/1",
      },
      lookup: (_hostname, lookupOptions, callback) => {
        callback(
          null,
          lookupOptions.all ? [{ address: target.address, family: 4 }] : target.address,
          4,
        );
      },
    };
    // Keep the original hostname for Host, TLS SNI and certificate validation.
    const request = (target.url.protocol === "https:" ? httpsRequest : httpRequest)(
      target.url,
      options,
      (response) => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: response,
          close: () => {
            response.destroy();
            request.destroy();
          },
        });
      },
    );
    request.once("error", () =>
      reject(
        new PublicPageError(
          signal.aborted ? "SONG_RESEARCH_CANCELLED" : "SONG_RESEARCH_UNAVAILABLE",
        ),
      ),
    );
    request.end();
  });

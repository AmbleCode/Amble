import { fetch as expoFetch } from "expo/fetch";

// Native global fetch buffers responses; Expo fetch exposes a bounded streaming reader.
export function registryFetch(url: string, init: RequestInit): Promise<Response> {
  return expoFetch(url, {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    headers: { accept: "application/json, text/plain" },
    signal: init.signal ?? undefined,
  });
}

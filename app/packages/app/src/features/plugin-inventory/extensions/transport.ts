export function registryFetch(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, init);
}

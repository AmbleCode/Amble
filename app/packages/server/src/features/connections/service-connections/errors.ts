export class ServiceConnectionError extends Error {
  constructor(
    readonly code:
      | "CONNECTIONS_STORAGE_UNAVAILABLE"
      | "CONNECTIONS_INVALID_RESPONSE"
      | "CONNECTIONS_OAUTH_FAILED"
      | "CONNECTIONS_ACCESS_DENIED"
      | "CONNECTIONS_UNKNOWN_PROVIDER",
  ) {
    super(code);
    this.name = "ServiceConnectionError";
  }
}

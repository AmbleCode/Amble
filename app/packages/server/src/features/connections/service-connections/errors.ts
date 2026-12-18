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

/** The provider refused Amble's own client ID or secret. Trying again cannot help. */
export class OAuthClientRejectedError extends ServiceConnectionError {
  constructor() {
    super("CONNECTIONS_OAUTH_FAILED");
  }
}

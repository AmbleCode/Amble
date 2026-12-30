/** Default meaning of a file request; runtime guidance only. */
export const AMBLE_FILE_PATH_REQUEST_RULE =
  "For file requests, reply with the absolute file path; do not start servers, transfer or upload unless explicitly asked.";

/** Runtime guidance, not tool registration or authorization. */
export const AMBLE_CAPABILITY_INSTRUCTIONS =
  "Use available Amble tools for workspace, app and agent orchestration; discover tool schemas as needed. " +
  AMBLE_FILE_PATH_REQUEST_RULE;

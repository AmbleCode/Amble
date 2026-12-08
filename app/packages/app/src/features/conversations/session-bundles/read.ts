import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

/** The authorized host reads shared by conversation links and the retired handoff form. */
export type SessionBundleClient = Pick<
  DaemonClient,
  "fetchAgents" | "fetchAgentTimeline" | "getCheckoutDiff"
> &
  Partial<
    Pick<
      DaemonClient,
      | "buildAgentForkContext"
      | "createAgent"
      | "waitForFinish"
      | "cancelAgent"
      | "archiveAgent"
      | "getLastServerInfoMessage"
    >
  >;

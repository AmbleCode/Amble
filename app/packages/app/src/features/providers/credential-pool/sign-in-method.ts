/** The agents the pool signs in itself that also have their own CLI sign-in. */
export type PoolCliAgent = "claude" | "codex";

export type Step = "choose" | "claude-method" | "codex-method" | "claude" | "codex" | "key";

/** Ask which way to sign in only when the computer can run the agent's CLI sign-in. */
export function signInStep(agent: PoolCliAgent, cliAgents?: readonly PoolCliAgent[]): Step {
  return cliAgents?.includes(agent) ? `${agent}-method` : agent;
}

/** The code steps go back to the method question when it was asked. */
export function backStep(step: Step, cliAgents?: readonly PoolCliAgent[]): Step {
  if (step !== "claude" && step !== "codex") return "choose";
  return cliAgents?.includes(step) ? `${step}-method` : "choose";
}

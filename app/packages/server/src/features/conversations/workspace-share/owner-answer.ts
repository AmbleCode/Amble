// The Owner's apps answer on the Owner's connection, and so does anything else running with it:
// the command line, or an app carrying out another computer's agent. Only an answer that says a
// person gave it counts for a shared chat, so releases that cannot say so can only deny.
export function ownerDecisionFor(input: { ownerClient: boolean; answeredBy?: "person" }): boolean {
  return input.ownerClient && input.answeredBy === "person";
}

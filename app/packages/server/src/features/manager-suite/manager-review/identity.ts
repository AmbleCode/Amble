import type { ManagerPlacement } from "@getpaseo/protocol/manager";
import type { ManagerReviewAgent, ManagerReviewInput, ManagerReviewPorts } from "./contracts.js";

function samePlacement(left: ManagerPlacement, right: ManagerPlacement): boolean {
  return ["hostId", "projectId", "workspaceId", "agentId", "parentAgentId"].every(
    (key) => left[key as keyof ManagerPlacement] === right[key as keyof ManagerPlacement],
  );
}

export function managerNativeConversationKey(agent: ManagerReviewAgent): string | undefined {
  const native = agent.conversation;
  if (!native?.provider || !native.nativeId) return undefined;
  // Host placement is checked separately. A copied native session is still the same session.
  return JSON.stringify([native.provider, native.nativeId]);
}

export function sameManagerReviewAgent(
  left: ManagerReviewAgent,
  right: ManagerReviewAgent,
): boolean {
  const key = managerNativeConversationKey(left);
  return (
    !!key &&
    key === managerNativeConversationKey(right) &&
    samePlacement(left.placement, right.placement)
  );
}

export async function inspectManagerReviewAgents(
  ports: ManagerReviewPorts,
  input: ManagerReviewInput,
  current: () => Promise<void>,
): Promise<boolean> {
  if (
    !input.producers.length ||
    input.reviewer.availability !== "available" ||
    !managerNativeConversationKey(input.reviewer)
  )
    return false;
  const allocation = input.task.proposal.reviewer;
  if (
    input.reviewer.placement.hostId !== allocation.hostId ||
    input.reviewer.placement.projectId !== allocation.projectId ||
    input.reviewer.placement.workspaceId !== allocation.workspaceId ||
    input.queueTask.agentId !== input.reviewer.placement.agentId
  )
    return false;
  const reviewer = await ports.inspectAgent(input.reviewer.placement, input.authority);
  await current();
  if (
    !reviewer ||
    reviewer.availability !== "available" ||
    !sameManagerReviewAgent(reviewer, input.reviewer)
  )
    return false;
  const reviewerKey = managerNativeConversationKey(reviewer);
  for (const expected of input.producers) {
    if (
      (expected.placement.hostId === reviewer.placement.hostId &&
        expected.placement.agentId === reviewer.placement.agentId) ||
      managerNativeConversationKey(expected) === reviewerKey
    )
      return false;
    const actual = await ports.inspectAgent(expected.placement, input.authority);
    await current();
    if (
      !actual ||
      actual.availability !== "available" ||
      !sameManagerReviewAgent(actual, expected) ||
      managerNativeConversationKey(actual) === reviewerKey
    )
      return false;
  }
  return true;
}

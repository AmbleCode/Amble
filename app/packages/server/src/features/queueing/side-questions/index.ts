export { SideQuestions, type SideQuestionPorts, type SideQuestionAgent } from "./service.js";
export { BusyBehaviorStore, BusyBehaviorSchema, type BusyBehavior } from "./preferences.js";
export { parseSideQuestion } from "./commands.js";

export { createAgentAssists, type AgentAssists, type AgentAssistsOptions } from "./host.js";
export { createBusyBehaviorFileStore } from "./file-store.js";

export {
  shouldDispatchAgentAssist,
  dispatchAgentAssist,
  type AssistDispatchResult,
} from "./dispatch.js";

export { prepareAssistRpc } from "./rpc.js";
export { savedDefaultForTyped } from "./saved-default.js";

export {
  createAgentProtectionGate,
  type AgentProtectionGate,
  type AgentProtectionGateInput,
} from "./gate.js";
export {
  AGENT_PROTECTIONS_FILE,
  handleAgentProtectionsRequest,
  currentAgentProtections,
  loadAgentProtections,
  saveAgentProtections,
  type AgentProtectionsSessionPorts,
} from "./settings.js";

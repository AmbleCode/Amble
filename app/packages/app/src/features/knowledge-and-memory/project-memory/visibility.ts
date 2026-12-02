interface VisibilityPort {
  setVisible(visible: boolean, metadataVisible?: boolean): void;
}

export function memoryKnowledgeVisibility(active: boolean, section: string) {
  return {
    memoryVisible: active && section === "memory",
    knowledgeVisible: active && section === "knowledge",
  };
}

/** Shared metadata may be edited from Knowledge; unrelated sections own no memory operations. */
export function setMemoryKnowledgeVisibility(
  memory: VisibilityPort,
  knowledge: VisibilityPort,
  active: boolean,
  section: string,
): void {
  const { memoryVisible, knowledgeVisible } = memoryKnowledgeVisibility(active, section);
  memory.setVisible(memoryVisible, knowledgeVisible);
  knowledge.setVisible(knowledgeVisible);
}

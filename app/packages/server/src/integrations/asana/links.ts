export interface AsanaTaskLink {
  projectId: string | null;
  taskId: string;
}

const ID_PATTERN = /^\d{1,20}$/u;

/** Asana task permalinks in the `/0/<project>/<task>` and `/1/<workspace>/project/<p>/task/<t>` forms. */
export function parseAsanaTaskLink(value: string): AsanaTaskLink | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.hostname !== "app.asana.com" ||
      url.port ||
      url.username ||
      url.password
    )
      return null;
    const path = url.pathname.replace(/\/+$/u, "");
    const legacy = /^\/0\/(\d{1,20})\/(\d{1,20})(?:\/.*)?$/u.exec(path);
    if (legacy) {
      const projectId = legacy[1]!;
      return {
        projectId: projectId === "0" ? null : projectId,
        taskId: legacy[2]!,
      };
    }
    const current = /^\/1\/\d{1,20}\/project\/(\d{1,20})\/task\/(\d{1,20})(?:\/.*)?$/u.exec(path);
    if (!current) return null;
    if (!ID_PATTERN.test(current[1]!) || !ID_PATTERN.test(current[2]!)) return null;
    return { projectId: current[1]!, taskId: current[2]! };
  } catch {
    return null;
  }
}

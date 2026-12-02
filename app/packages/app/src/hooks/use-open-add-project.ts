// Modified by The Amble Authors. See app/MODIFICATIONS.md.
import { useAddProjectFlowStore } from "@/stores/add-project-flow-store";

export function useOpenAddProject(): (preferredHostId?: string, intent?: "new-app") => void {
  return useAddProjectFlowStore((state) => state.open);
}

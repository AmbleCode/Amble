// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AddProjectFlow } from "@/add-project-flow";
import { useImportSession } from "@/hooks/use-import-session";
import { useAddProjectFlowStore } from "@/stores/add-project-flow-store";

export function AddProjectFlowHost() {
  const request = useAddProjectFlowStore((state) => state.request);
  const close = useAddProjectFlowStore((state) => state.close);

  // Amble: import continues after the dialog closes, including an asynchronous host choice.
  const importSession = useImportSession();

  return (
    <>
      {request ? (
        <AddProjectFlow
          key={request.id}
          request={request}
          onClose={close}
          onImportSession={importSession.open}
        />
      ) : null}
      {importSession.sheet}
    </>
  );
}

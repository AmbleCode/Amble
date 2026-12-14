import { initI18n } from "@open-codesign/i18n";
import { StrictMode, useEffect, useState } from "react";
import { App } from "../upstream/apps/desktop/src/renderer/src/App";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";
import { copyDesignRequest } from "./workspace-brief";
import { PreviewInspectorActions } from "./preview-actions";
import styles from "codesign:styles";

export { styles };

/** The language the bridge reports for this computer. */
async function codesignLanguage(): Promise<string | undefined> {
  const host = globalThis as unknown as {
    codesign?: { locale: { getCurrent(): Promise<string> } };
  };
  return host.codesign?.locale.getCurrent();
}

export function CodesignApp() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    useCodesignStore.setState({ sendPrompt: ({ prompt }) => copyDesignRequest(prompt) });
    void codesignLanguage()
      .then(initI18n)
      .then(() => setReady(true));
  }, []);
  return ready ? (
    <StrictMode>
      <PreviewInspectorActions>
        <App />
      </PreviewInspectorActions>
    </StrictMode>
  ) : null;
}

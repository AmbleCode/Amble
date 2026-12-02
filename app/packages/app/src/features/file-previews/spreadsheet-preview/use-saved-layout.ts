import { useEffect, useState } from "react";
import type { SpreadsheetDocument } from "./model";
import { readSpreadsheetLayout } from "./layout-model";
import type { SavedWorkbookLayout } from "./layout-types";

interface LayoutState {
  bytes: Uint8Array;
  layout: SavedWorkbookLayout | null;
  code: string | null;
}
/** Heavy media strings are released on hide/Reading/source replacement, not globally cached. */
export function useSavedSpreadsheetLayout(
  bytes: Uint8Array,
  document: SpreadsheetDocument,
  filename: string,
  enabled: boolean,
) {
  const [state, setState] = useState<LayoutState | null>(null);
  useEffect(() => {
    if (!enabled) {
      setState(null);
      return;
    }
    const controller = new AbortController();
    setState(null);
    void readSpreadsheetLayout(bytes, document, filename, controller.signal).then(
      (layout) => {
        if (!controller.signal.aborted) setState({ bytes, layout, code: null });
        return undefined;
      },
      (error) => {
        let code = "";
        if (error && typeof error === "object" && "code" in error && typeof error.code === "string")
          code = error.code;
        else if (error instanceof Error) code = error.message;
        if (!controller.signal.aborted)
          setState({
            bytes,
            layout: null,
            code: /LIMIT|TOO_LARGE/.test(code)
              ? "SPREADSHEET_LAYOUT_LIMIT"
              : "SPREADSHEET_LAYOUT_UNAVAILABLE",
          });
        return undefined;
      },
    );
    return () => controller.abort();
  }, [bytes, document, filename, enabled]);
  return enabled && state?.bytes === bytes ? state : null;
}

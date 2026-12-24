import { useEffect, useRef } from "react";
import { usePreviewActivity } from "@/features/preview-lifecycle/preview-idle";
import { createPdfPrintSession } from "./print.web";

const style = { flex: 1, width: "100%", minHeight: 0, border: 0 } as const;

export function PdfSurface({
  html,
  title,
  decorative = false,
  documentId,
  onDownload,
}: {
  html: string;
  title: string;
  decorative?: boolean;
  documentId: string;
  onDownload?: () => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const activity = usePreviewActivity();
  useEffect(() => {
    if (decorative) return;
    const print = createPdfPrintSession(title, (success) =>
      ref.current?.contentWindow?.postMessage(
        { type: "amble.pdf.print.result", documentId, success },
        "*",
      ),
    );
    const receive = (event: MessageEvent) => {
      if (event.source !== ref.current?.contentWindow || event.data?.documentId !== documentId)
        return;
      const data = event.data;
      if (data.type === "amble.preview.activity") activity();
      else if (data.type === "amble.pdf.download") onDownload?.();
      else if (data.type === "amble.pdf.print") print.receive(data);
    };
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      print.dispose();
    };
  }, [activity, decorative, documentId, onDownload, title]);
  return (
    <iframe
      ref={ref}
      title={title}
      tabIndex={decorative ? -1 : undefined}
      aria-hidden={decorative || undefined}
      srcDoc={html}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={style}
      data-testid="file-pdf-preview"
    />
  );
}

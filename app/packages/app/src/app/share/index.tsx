import { useState } from "react";
import { SessionLinkViewer } from "@/features/conversations/session-bundles";
import { createSessionLinkViewerClient } from "@/features/conversations/hosted-conversation-shares/viewer/index";

/** Malformed links have a fixed recovery surface and never print the incoming URL. */
export default function InvalidSharedConversationRoute() {
  const [client] = useState(createSessionLinkViewerClient);
  return <SessionLinkViewer id="" secret="" client={client} />;
}

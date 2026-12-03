import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  SessionLinkViewer,
  readSessionLinkFragment,
} from "@/features/conversations/session-bundles";
import { createSessionLinkViewerClient } from "@/features/conversations/hosted-conversation-shares/viewer/index";

function Snapshot({ id }: { id: string }) {
  const [secret] = useState(() =>
    typeof window === "undefined" ? "" : readSessionLinkFragment(window.location),
  );
  const [client] = useState(createSessionLinkViewerClient);
  return <SessionLinkViewer id={id} secret={secret} client={client} />;
}

export default function SharedConversationRoute() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = typeof params.id === "string" ? params.id : "";
  return <Snapshot key={id} id={id} />;
}

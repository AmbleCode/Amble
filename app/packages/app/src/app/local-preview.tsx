import { Redirect } from "expo-router";

// Keep saved links to the retired folder preview working.
export default function LocalPreviewRoute() {
  return <Redirect href="/open-project" />;
}

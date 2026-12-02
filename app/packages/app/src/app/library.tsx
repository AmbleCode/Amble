import { Redirect } from "expo-router";

// The Projects screen replaced Library. Keep an old bookmark working by
// revealing the current destination instead of a not-found page.
export default function LibraryRoute() {
  return <Redirect href="/open-project" />;
}

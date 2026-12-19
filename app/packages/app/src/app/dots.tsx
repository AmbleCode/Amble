// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Redirect, useLocalSearchParams, type Href } from "expo-router";

// COMPAT(dotsBotsRouteRedirect): Bots moved from /dots to /bots. Keep old links and
// deep links working, preserving their query params. Added 2026-12-18, remove after 2027-06-18.
export default function DotsRoute() {
  const params = useLocalSearchParams();
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const item of value) search.append(key, item);
    } else if (value !== undefined) {
      search.set(key, value);
    }
  }
  const query = search.toString();
  return <Redirect href={`/bots${query ? `?${query}` : ""}` as Href} />;
}

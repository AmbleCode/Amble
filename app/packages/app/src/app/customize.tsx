import { Redirect } from "expo-router";

/**
 * Customize is paused as a standalone destination, as in the Amble reference: skills, add-ons,
 * tools and connections are Settings host sections. The screen code stays in features/customize.
 */
export default function CustomizeRoute() {
  return <Redirect href="/" />;
}

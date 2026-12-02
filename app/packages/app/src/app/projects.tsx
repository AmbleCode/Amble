import { Redirect } from "expo-router";

// Projects used to open the retired list screen. An old link now reaches the
// current project chooser.
export default function ProjectsRoute() {
  return <Redirect href="/open-project" />;
}

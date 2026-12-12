import { Redirect } from "expo-router";
import { buildSchedulesRoute } from "@/utils/host-routes";

/** Waiting is a section of Schedules; old links to it land there. */
export default function WaitingRoute() {
  return <Redirect href={buildSchedulesRoute()} />;
}

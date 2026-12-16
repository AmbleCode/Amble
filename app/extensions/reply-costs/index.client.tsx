import type { PluginClientContext } from "@getpaseo/plugin/client";
import { RepliesSidebarItem } from "./client/sidebar";

export default function contribute(client: PluginClientContext) {
  client.addSidebarFooterItem({
    id: "reply-costs",
    title: "Reply costs",
    Component: RepliesSidebarItem,
  });
  return () => {};
}

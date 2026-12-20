/*
 * Adapted from plugins/host-monitor in a31521424/paseo-kit (Apache-2.0), Copyright (c) 2026-present
 * banbxio. Modified by Amble Contributors; see THIRD_PARTY_NOTICES.md.
 */
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { HostStatusItem } from "./client/sidebar";

export default function contribute(client: PluginClientContext) {
  client.addSidebarFooterItem({
    id: "computer-health",
    title: "Computer health",
    Component: HostStatusItem,
  });
  return () => {};
}

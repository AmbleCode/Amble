/*
 * Adapted from plugins/host-monitor in a31521424/paseo-kit (Apache-2.0), Copyright (c) 2026-present
 * banbxio. Modified by Amble Contributors; see THIRD_PARTY_NOTICES.md.
 */
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { startSampler } from "./server/sampler";
import { hostStatsRpc } from "./shared/stats";

export default function contribute(server: PluginServerContext) {
  const sampler = startSampler();
  server.handle(hostStatsRpc, () => sampler.read());
  return () => sampler.stop();
}

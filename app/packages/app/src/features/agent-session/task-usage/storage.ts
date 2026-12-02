import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import type { WarningStorage } from "./model";

const recordSchema = z
  .object({
    draft: z.string().max(128),
    threshold: z.number().finite().positive().nullable(),
  })
  .strict();

export function warningStorage(serverId: string, agentId: string): WarningStorage {
  const key = `task-usage-warning:v1:${JSON.stringify([serverId, agentId])}`;
  return {
    async read() {
      const raw = await AsyncStorage.getItem(key);
      return raw === null ? null : recordSchema.parse(JSON.parse(raw));
    },
    async write(record) {
      await AsyncStorage.setItem(key, JSON.stringify(recordSchema.parse(record)));
    },
  };
}

// Stands in for the web Bot activity and attention reads. The shared rules need only their types.
import type {
  BotActivity as BotActivityModel,
  BotActivityItem,
  BotActivityItemKind,
  BotAttention as BotAttentionModel,
} from "../api/generated/model";

/** What waits on the person from one Bot. */
export type BotAttention = BotAttentionModel;

export type ActivityKind = BotActivityItemKind;
export type ActivityItem = BotActivityItem;
export type BotActivity = BotActivityModel;

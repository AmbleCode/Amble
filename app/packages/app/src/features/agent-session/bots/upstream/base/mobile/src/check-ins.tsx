// The check-in rows on Needs you. Amble's check-ins are routines that report in their chats; the
// newest run of each that said something needs the person is one item here (`seams/api/check-ins`).
// Start puts it in the person's own unsent message and sends nothing; Hide is remembered on this
// device. Waiting tasks are not listed: running work shows as each Bot's activity.
import { View } from "@/features/agent-session/bots/kit/compat/react-native";
import { Button } from "@/features/agent-session/bots/kit/compat/heroui/button";
import { useBotsStrings } from "@/features/agent-session/bots/kit/strings";
import { type CheckInItem, ORGANIZATION_ID, type Task } from "./api";
import { dismissCheckInItem, workOnCheckInItem } from "./api/generated/check-ins/check-ins";
import { BotOrb, Text } from "./components";

export async function startItem(item: CheckInItem): Promise<void> {
  await workOnCheckInItem(ORGANIZATION_ID, item.id);
}

export async function hideItem(item: CheckInItem): Promise<void> {
  await dismissCheckInItem(ORGANIZATION_ID, item.id);
}

export function ItemRow({
  item,
  botName,
  seed,
  busy,
  onStart,
  onHide,
}: {
  item: CheckInItem;
  botName: string;
  seed?: string;
  busy: string;
  onStart: () => void;
  onHide: () => void;
  className?: string;
}) {
  const { t } = useBotsStrings();
  return (
    <View testID={`check-in-item-${item.id}`} className="flex-row gap-3 px-4 py-4">
      <BotOrb seed={seed ?? item.botId} name={botName} size={40} />
      <View className="flex-1 gap-1">
        <Text variant="label">{item.title}</Text>
        <Text tone="muted" className="text-sm leading-5">
          {item.detail}
        </Text>
        <Text variant="caption" tone="muted">
          {t("Start puts this in your message. It is not sent until you send it.")}
        </Text>
        <View className="mt-2 flex-row gap-2">
          <Button size="sm" className="flex-1" isDisabled={Boolean(busy)} onPress={onStart}>
            {t("Start")}
          </Button>
          <Button
            size="sm"
            className="flex-1"
            variant="secondary"
            isDisabled={Boolean(busy)}
            onPress={onHide}
          >
            {t("Hide")}
          </Button>
        </View>
      </View>
    </View>
  );
}

export function TaskRow(_props: { task: Task; botName: string; seed: string }): null {
  return null;
}

import { View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import type { ChannelAgentPlatform } from "@getpaseo/protocol/channel-agent";
import {
  MESSAGE_INTEGRATION_MARK_ICONS,
  TelegramMarkIcon,
} from "@/components/icons/message-integration-icons";
import type { Theme } from "@/styles/theme";

/** The chat platforms a connection can be set up for, with the vendor's setup guide. */
export const platforms = [
  {
    id: "telegram",
    value: "telegram",
    label: "Telegram",
    guide: "https://core.telegram.org/bots/features#botfather",
  },
  {
    id: "discord",
    value: "discord",
    label: "Discord",
    guide: "https://docs.discord.com/developers/quick-start/getting-started",
  },
  {
    id: "microsoft-teams",
    value: "microsoft-teams",
    label: "Microsoft Teams",
    guide: "https://learn.microsoft.com/en-us/microsoftteams/platform/teams-sdk/welcome",
  },
  {
    id: "matrix",
    value: "matrix",
    label: "Matrix",
    guide: "https://spec.matrix.org/latest/client-server-api/#login",
  },
  {
    id: "mattermost",
    value: "mattermost",
    label: "Mattermost",
    guide: "https://developers.mattermost.com/integrate/reference/bot-accounts/",
  },
  {
    id: "google-chat",
    value: "google-chat",
    label: "Google Chat",
    guide: "https://developers.google.com/workspace/chat/quickstart/apps-script-app",
  },
  {
    id: "whatsapp-cloud",
    value: "whatsapp-cloud",
    label: "WhatsApp Cloud",
    guide: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started",
  },
  {
    id: "email",
    value: "email",
    label: "Email",
    guide: "https://support.google.com/accounts/answer/185833",
  },
  {
    id: "sms",
    value: "sms",
    label: "SMS (Twilio)",
    guide: "https://www.twilio.com/docs/messaging/quickstart",
  },
  {
    id: "line",
    value: "line",
    label: "LINE",
    guide: "https://developers.line.biz/en/docs/messaging-api/getting-started/",
  },
  {
    id: "webex",
    value: "webex",
    label: "Webex",
    guide: "https://developer.webex.com/docs/bots",
  },
  {
    id: "zulip",
    value: "zulip",
    label: "Zulip",
    guide: "https://zulip.com/api/running-bots",
  },
  {
    id: "rocketchat",
    value: "rocketchat",
    label: "Rocket.Chat",
    guide: "https://developer.rocket.chat/apidocs/authentication",
  },
  {
    id: "feishu",
    value: "feishu",
    label: "Feishu / Lark",
    guide: "https://open.feishu.cn/document/server-docs/event-subscription-guide/overview",
  },
  {
    id: "dingtalk",
    value: "dingtalk",
    label: "DingTalk",
    guide: "https://open.dingtalk.com/document/orgapp/robot-overview",
  },
  {
    id: "wecom",
    value: "wecom",
    label: "WeCom",
    guide: "https://developer.work.weixin.qq.com/document/path/101463",
  },
  {
    id: "qq",
    value: "qq",
    label: "QQ",
    guide: "https://bot.q.qq.com/wiki/",
  },
  {
    id: "irc",
    value: "irc",
    label: "IRC",
    guide: "https://ircv3.net/specs/extensions/account-tag",
  },
  {
    id: "nextcloud-talk",
    value: "nextcloud-talk",
    label: "Nextcloud Talk",
    guide: "https://nextcloud-talk.readthedocs.io/en/latest/bots/",
  },
  {
    id: "synology-chat",
    value: "synology-chat",
    label: "Synology Chat",
    guide: "https://kb.synology.com/en-us/DSM/help/Chat/chat_integration",
  },
  {
    id: "imessage",
    value: "imessage",
    label: "iMessage",
    guide: "https://docs.bluebubbles.app/",
  },
] as const;
const platformMarks = {
  telegram: withUnistyles(TelegramMarkIcon),
  discord: withUnistyles(MESSAGE_INTEGRATION_MARK_ICONS.discord),
  "microsoft-teams": withUnistyles(MESSAGE_INTEGRATION_MARK_ICONS["microsoft-teams"]),
};
const markProps = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foreground,
});
export function PlatformMark({ platform }: { platform: ChannelAgentPlatform }) {
  // Matrix, Mattermost, Google Chat and WhatsApp have no shipped mark; the name carries them.
  const Mark = (
    platformMarks as Partial<Record<ChannelAgentPlatform, typeof platformMarks.discord>>
  )[platform];
  if (!Mark) return null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Mark uniProps={markProps} />
    </View>
  );
}
export const channelPlatformName = (value: string) =>
  platforms.find((platform) => platform.value === value)?.label ?? value;

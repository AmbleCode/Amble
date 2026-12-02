import Svg, { Circle, Path, Rect } from "react-native-svg";
import type { IntegrationConnectionProvider } from "@getpaseo/protocol/messages";
import { DiscordIcon } from "./discord-icon";
import { GitHubIcon } from "./github-icon";
import { GitLabIcon } from "./gitlab-icon";

// Authentic provider marks rendered from vendored path data.
// Source: Material Design Icons 7.4.47 (https://github.com/Templarian/MaterialDesign-SVG),
// icons "slack" and "microsoft-teams". License: Apache-2.0.
// Full notice: legal/third-party-notices.txt (PICTOGRAMMERS MATERIAL DESIGN ICONS section).
// Slack and Microsoft Teams are trademarks of their respective owners; the icon
// license grants no trademark rights and these marks imply no endorsement.

export interface MessageIntegrationMarkIconProps {
  size?: number;
  color?: string;
}

export function SlackMarkIcon({
  size = 16,
  color = "currentColor",
  branded = false,
}: MessageIntegrationMarkIconProps & { branded?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={branded ? "#E01E5A" : color}
        d="M6,15A2,2 0 0,1 4,17A2,2 0 0,1 2,15A2,2 0 0,1 4,13H6V15M7,15A2,2 0 0,1 9,13A2,2 0 0,1 11,15V20A2,2 0 0,1 9,22A2,2 0 0,1 7,20V15Z"
      />
      <Path
        fill={branded ? "#36C5F0" : color}
        d="M9,7A2,2 0 0,1 7,5A2,2 0 0,1 9,3A2,2 0 0,1 11,5V7H9M9,8A2,2 0 0,1 11,10A2,2 0 0,1 9,12H4A2,2 0 0,1 2,10A2,2 0 0,1 4,8H9Z"
      />
      <Path
        fill={branded ? "#2EB67D" : color}
        d="M17,10A2,2 0 0,1 19,8A2,2 0 0,1 21,10A2,2 0 0,1 19,12H17V10M16,10A2,2 0 0,1 14,12A2,2 0 0,1 12,10V5A2,2 0 0,1 14,3A2,2 0 0,1 16,5V10Z"
      />
      <Path
        fill={branded ? "#ECB22E" : color}
        d="M14,18A2,2 0 0,1 16,20A2,2 0 0,1 14,22A2,2 0 0,1 12,20V18H14M14,17A2,2 0 0,1 12,15A2,2 0 0,1 14,13H19A2,2 0 0,1 21,15A2,2 0 0,1 19,17H14Z"
      />
    </Svg>
  );
}

export function MicrosoftTeamsMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M19.19 8.77Q18.73 8.77 18.33 8.6 17.94 8.43 17.64 8.13 17.34 7.83 17.17 7.44 17 7.04 17 6.58 17 6.13 17.17 5.73 17.34 5.33 17.64 5.04 17.94 4.74 18.33 4.57 18.73 4.39 19.19 4.4 19.64 4.39 20.04 4.57 20.44 4.74 20.74 5.04 21.03 5.33 21.21 5.73 21.38 6.13 21.38 6.58 21.38 7.04 21.21 7.44 21.04 7.83 20.74 8.13 20.44 8.43 20.04 8.6 19.64 8.77 19.19 8.77M19.19 5.65Q18.8 5.65 18.5 5.92 18.25 6.19 18.25 6.58 18.25 6.97 18.5 7.25 18.8 7.5 19.19 7.5 19.58 7.5 19.85 7.25 20.13 7 20.13 6.58 20.13 6.19 19.85 5.92 19.58 5.65 19.19 5.65M22 10.33V15Q22 15.63 21.76 16.2 21.5 16.77 21.09 17.19 20.66 17.62 20.09 17.86 19.5 18.11 18.88 18.11 18.5 18.11 18.12 18 17.73 17.93 17.41 17.75 17.17 18.54 16.7 19.19 16.23 19.84 15.6 20.3 14.97 20.76 14.21 21 13.45 21.27 12.63 21.27 11.67 21.27 10.82 20.94 10 20.61 9.32 20 8.66 19.43 8.23 18.64 7.79 17.84 7.66 16.9H2.83Q2.5 16.9 2.24 16.65 2 16.41 2 16.07V7.73Q2 7.39 2.24 7.14 2.5 6.9 2.83 6.9H10Q9.71 6.3 9.71 5.65 9.71 5.04 9.94 4.5 10.16 4 10.56 3.58 10.96 3.19 11.5 2.96 12 2.73 12.62 2.73 13.23 2.73 13.76 2.96 14.29 3.19 14.69 3.58 15.09 4 15.31 4.5 15.54 5.04 15.54 5.65 15.54 6.25 15.31 6.79 15.09 7.32 14.69 7.71 14.29 8.11 13.76 8.34 13.23 8.57 12.62 8.57 12.47 8.57 12.31 8.55 12.16 8.53 12 8.5V9.4H21.06Q21.45 9.4 21.73 9.67 22 9.94 22 10.33M12.63 4Q12.28 4 12 4.11 11.67 4.24 11.44 4.47 11.22 4.7 11.09 5 10.96 5.31 10.96 5.65 10.96 6 11.09 6.3 11.22 6.6 11.44 6.83 11.67 7.05 12 7.19 12.28 7.32 12.63 7.32 12.97 7.32 13.27 7.19 13.57 7.05 13.8 6.83 14.03 6.6 14.16 6.3 14.3 6 14.3 5.65 14.3 5.31 14.16 5 14.03 4.7 13.8 4.47 13.57 4.24 13.27 4.11 12.97 4 12.63 4M7.78 10.18H9.66V8.62H4.34V10.18H6.22V15.18H7.78M16.38 16.27V10.65H12V16.07Q12 16.41 11.76 16.65 11.5 16.9 11.17 16.9H8.92Q9.05 17.57 9.39 18.15 9.73 18.72 10.21 19.14 10.69 19.55 11.31 19.79 11.92 20 12.63 20 13.4 20 14.08 19.73 14.76 19.43 15.28 18.92 15.79 18.41 16.08 17.73 16.38 17.05 16.38 16.27M20.75 15V10.65H17.63V16.36Q17.88 16.61 18.2 16.74 18.5 16.86 18.88 16.86 19.27 16.86 19.61 16.71 19.95 16.56 20.2 16.31 20.46 16.06 20.6 15.71 20.75 15.37 20.75 15Z"
      />
    </Svg>
  );
}

// Simple Icons 16.31.0, telegram.svg (CC0-1.0). See legal/third-party-notices.txt.
// Telegram is a trademark of its owner; no endorsement is implied.
export function TelegramMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"
      />
    </Svg>
  );
}

// Simple Icons 16.31.0, linear.svg (CC0-1.0). See legal/third-party-notices.txt.
// Linear is a trademark of its owner; no endorsement is implied.
export function LinearMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M2.886 4.18A11.982 11.982 0 0 1 11.99 0C18.624 0 24 5.376 24 12.009c0 3.64-1.62 6.903-4.18 9.105L2.887 4.18ZM1.817 5.626l16.556 16.556c-.524.33-1.075.62-1.65.866L.951 7.277c.247-.575.537-1.126.866-1.65ZM.322 9.163l14.515 14.515c-.71.172-1.443.282-2.195.322L0 11.358a12 12 0 0 1 .322-2.195Zm-.17 4.862 9.823 9.824a12.02 12.02 0 0 1-9.824-9.824Z"
      />
    </Svg>
  );
}

// Simple Icons 16.31.0, notion.svg (CC0-1.0). See legal/third-party-notices.txt.
export function NotionMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z"
      />
    </Svg>
  );
}

// Local geometric marks for expanded token services without a vendored mark.
// Each provider keeps its own component so the icon inventory stays distinct.
export function JiraMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path fill={color} d="M12 2l4 5-4 5-4-5zM12 12l4 5-4 5-4-5z" />
    </Svg>
  );
}

export function AsanaMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Circle cx={12} cy={7} r={3.2} fill={color} />
      <Circle cx={7} cy={16} r={3.2} fill={color} />
      <Circle cx={17} cy={16} r={3.2} fill={color} />
    </Svg>
  );
}

export function TrelloMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Rect x={4} y={3} width={7} height={18} rx={1.5} fill={color} />
      <Rect x={13} y={3} width={7} height={11} rx={1.5} fill={color} />
    </Svg>
  );
}

export function AirtableMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path fill={color} d="M12 3l8 4-8 4-8-4zM4 10l8 4 8-4v4l-8 4-8-4zM4 16l8 4 8-4v3l-8 4-8-4z" />
    </Svg>
  );
}

export function SentryMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path fill={color} d="M12 2l9 18H3zM12 7l-5 10h10z" />
    </Svg>
  );
}

export function FigmaMarkIcon({
  size = 16,
  color = "currentColor",
}: MessageIntegrationMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Circle cx={9} cy={6} r={3} fill={color} />
      <Circle cx={15} cy={6} r={3} fill={color} />
      <Circle cx={9} cy={12} r={3} fill={color} />
      <Circle cx={15} cy={12} r={3} fill={color} />
      <Circle cx={9} cy={18} r={3} fill={color} />
    </Svg>
  );
}

/**
 * The mark for every provider the integration-connection RPCs accept.
 * GitLab keeps its vendored mark; the other expanded services use distinct
 * local geometric marks because no vendored provider mark is present.
 */
export const MESSAGE_INTEGRATION_MARK_ICONS = {
  slack: SlackMarkIcon,
  "microsoft-teams": MicrosoftTeamsMarkIcon,
  discord: DiscordIcon,
  linear: LinearMarkIcon,
  github: GitHubIcon,
  notion: NotionMarkIcon,
  gitlab: GitLabIcon,
  jira: JiraMarkIcon,
  asana: AsanaMarkIcon,
  trello: TrelloMarkIcon,
  airtable: AirtableMarkIcon,
  sentry: SentryMarkIcon,
  figma: FigmaMarkIcon,
} as const satisfies Record<IntegrationConnectionProvider, unknown>;

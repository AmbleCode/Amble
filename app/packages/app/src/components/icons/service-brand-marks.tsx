import type { ReactElement, ReactNode } from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { DiscordIcon } from "./discord-icon";
import { GitHubIcon } from "./github-icon";
import { GitLabIcon } from "./gitlab-icon";

// Connected-application marks. The multi-color Google and Microsoft families are
// original geometric renditions drawn in each brand's colors; the remaining marks
// reuse the vendored provider components already in this package (Material Design
// Icons and Simple Icons, CC0-1.0, attributed in message-integration-icons.tsx).
// Every mark is a trademark of its owner; these marks imply no endorsement.
// Full notice: assets/legal/third-party-notices.txt (CONNECTED APPLICATION MARKS).

export interface ServiceBrandMarkProps {
  providerId: string;
  size?: number;
  /** Foreground for monochrome marks (GitHub, Notion, SharePoint). */
  color?: string;
}

interface MarkProps {
  size: number;
  color: string;
}

const WHITE = "#FFFFFF";

function Mark({ size, children }: { size: number; children: ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {children}
    </Svg>
  );
}

function GmailMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M3.4 19.4V8.1a1.2 1.2 0 0 1 1.9-1l6.7 5.1 6.7-5.1a1.2 1.2 0 0 1 1.9 1v11.3"
        stroke="#EA4335"
        strokeWidth={2.1}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M3.4 19.4V8.1" stroke="#4285F4" strokeWidth={2.1} fill="none" />
      <Path
        d="M20.6 19.4V8.1a1.2 1.2 0 0 0-1.9-1l-6.7 5.1-6.7-5.1a1.2 1.2 0 0 0-1.9 1"
        stroke="#34A853"
        strokeWidth={2.1}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M3.4 19.4h17.2" stroke="#FBBC04" strokeWidth={2.1} strokeLinecap="round" />
    </Mark>
  );
}

function GoogleCalendarMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Rect x={3} y={3} width={18} height={18} rx={3} fill={WHITE} />
      <Path d="M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v1.6H3Z" fill="#4285F4" />
      <Rect x={6.2} y={10.6} width={4.4} height={3.4} rx={0.7} fill="#4285F4" />
      <Rect x={13.4} y={10.6} width={4.4} height={3.4} rx={0.7} fill="#FBBC04" />
      <Rect x={6.2} y={15.6} width={4.4} height={3.4} rx={0.7} fill="#34A853" />
      <Rect x={13.4} y={15.6} width={4.4} height={3.4} rx={0.7} fill="#EA4335" />
    </Mark>
  );
}

function GoogleDriveMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M9.2 3.4h5.6L21.4 15h-5.6Z" fill="#FBBC04" />
      <Path d="M9.2 3.4 2.6 15l2.8 4.8L12 8.2Z" fill="#34A853" />
      <Path d="M5.4 19.8 8.2 15h13.2l-2.8 4.8Z" fill="#4285F4" />
    </Mark>
  );
}

function GoogleDocMark({ size, color }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M6 2.6h8.4L19 7.2v14.2H6Z" fill={color} />
      <Path d="M14.4 2.6 19 7.2h-4.6Z" fill={WHITE} opacity={0.55} />
      <Path d="M8.6 11h7.8M8.6 14.2h7.8M8.6 17.4h5.2" stroke={WHITE} strokeWidth={1.2} />
    </Mark>
  );
}

function GoogleSheetsMark({ size, color }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M6 2.6h8.4L19 7.2v14.2H6Z" fill={color} />
      <Rect x={8.6} y={11} width={7.8} height={7.8} rx={0.6} fill={WHITE} />
      <Path d="M8.6 14.4h7.8M12.5 11v7.8" stroke={color} strokeWidth={0.9} opacity={0.85} />
    </Mark>
  );
}

function GoogleTaskMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.1} fill="#4285F4" />
      <Path
        d="M7.6 12.4l3 3 5.8-6.2"
        stroke={WHITE}
        strokeWidth={2.1}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Mark>
  );
}

function GoogleContactsMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.1} fill="#34A853" />
      <Circle cx={12} cy={10} r={3.1} fill={WHITE} />
      <Path d="M5.9 19.4a6.4 6.4 0 0 1 12.2 0Z" fill={WHITE} />
    </Mark>
  );
}

function MicrosoftSquaresMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Rect x={3} y={3} width={8.2} height={8.2} fill="#F25022" />
      <Rect x={12.8} y={3} width={8.2} height={8.2} fill="#7FBA00" />
      <Rect x={3} y={12.8} width={8.2} height={8.2} fill="#00A4EF" />
      <Rect x={12.8} y={12.8} width={8.2} height={8.2} fill="#FFB900" />
    </Mark>
  );
}

function OutlookMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Rect x={9.6} y={4.6} width={12} height={14.8} rx={1.4} fill="#0F6CBD" />
      <Path d="M9.6 8.6h12M9.6 15.4h12" stroke={WHITE} strokeWidth={1} opacity={0.5} />
      <Rect x={2.4} y={5.8} width={10.4} height={12.4} rx={1.4} fill="#0364B8" />
      <Path
        d="M7.6 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Z"
        stroke={WHITE}
        strokeWidth={1.5}
        fill="none"
      />
    </Mark>
  );
}

function MicrosoftCalendarMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Rect x={3} y={4.6} width={18} height={16.4} rx={2} fill="#0F6CBD" />
      <Path d="M3 8.6h18" stroke={WHITE} strokeWidth={1.2} opacity={0.7} />
      <Rect x={7.2} y={11.4} width={4.2} height={3.2} rx={0.6} fill={WHITE} />
      <Rect x={12.8} y={11.4} width={4.2} height={3.2} rx={0.6} fill={WHITE} opacity={0.65} />
      <Rect x={7.2} y={16} width={4.2} height={3.2} rx={0.6} fill={WHITE} opacity={0.65} />
    </Mark>
  );
}

function OneDriveMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M8.1 18.4a4.1 4.1 0 0 1-.5-8.2 5.6 5.6 0 0 1 10.5-1.6 3.9 3.9 0 0 1-.7 7.7H8.1Z"
        fill="#0364B8"
      />
      <Path d="M8.1 18.4a4.1 4.1 0 0 1-.5-8.2l.9-.2 2.3 6.3Z" fill="#28A8EA" opacity={0.9} />
    </Mark>
  );
}

function OneNoteMark({ size, color }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M6 2.6h8.4L19 7.2v14.2H6Z" fill={color} />
      <Path
        d="M10 8.4v7.6l4.8-7.6v7.6"
        stroke={WHITE}
        strokeWidth={1.7}
        fill="none"
        strokeLinecap="round"
      />
    </Mark>
  );
}

function SharePointMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.1} fill="#036C70" />
      <Circle cx={9.4} cy={9.6} r={2.6} fill={WHITE} />
      <Circle cx={15} cy={10.6} r={2.1} fill={WHITE} opacity={0.85} />
      <Circle cx={11.4} cy={15.4} r={2.4} fill={WHITE} opacity={0.85} />
    </Mark>
  );
}

function MicrosoftToDoMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.1} fill="#3D6DEB" />
      <Path
        d="M7.4 12.2l3.1 3.2 6-6.4"
        stroke={WHITE}
        strokeWidth={2.1}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Mark>
  );
}

function MicrosoftContactsMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.1} fill="#0F6CBD" />
      <Circle cx={12} cy={10} r={3.1} fill={WHITE} />
      <Path d="M5.9 19.4a6.4 6.4 0 0 1 12.2 0Z" fill={WHITE} />
    </Mark>
  );
}

function SlackColoredMark({ size }: MarkProps) {
  // Slack's four-cube mark, vendored from Material Design Icons (Apache-2.0).
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill="#E01E5A"
        d="M6,15A2,2 0 0,1 4,17A2,2 0 0,1 2,15A2,2 0 0,1 4,13H6V15M7,15A2,2 0 0,1 9,13A2,2 0 0,1 11,15V20A2,2 0 0,1 9,22A2,2 0 0,1 7,20V15Z"
      />
      <Path
        fill="#36C5F0"
        d="M9,7A2,2 0 0,1 7,5A2,2 0 0,1 9,3A2,2 0 0,1 11,5V7H9M9,8A2,2 0 0,1 11,10A2,2 0 0,1 9,12H4A2,2 0 0,1 2,10A2,2 0 0,1 4,8H9Z"
      />
      <Path
        fill="#2EB67D"
        d="M17,10A2,2 0 0,1 19,8A2,2 0 0,1 21,10A2,2 0 0,1 19,12H17V10M16,10A2,2 0 0,1 14,12A2,2 0 0,1 12,10V5A2,2 0 0,1 14,3A2,2 0 0,1 16,5V10Z"
      />
      <Path
        fill="#ECB22E"
        d="M14,18A2,2 0 0,1 16,20A2,2 0 0,1 14,22A2,2 0 0,1 12,20V18H14M14,17A2,2 0 0,1 12,15A2,2 0 0,1 14,13H19A2,2 0 0,1 21,15A2,2 0 0,1 19,17H14Z"
      />
    </Svg>
  );
}

function TeamsMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Rect x={2.6} y={5.4} width={11.4} height={13.2} rx={1.6} fill="#4B53BC" />
      <Path d="M5.4 9.4h5.8M8.3 9.4v6.2" stroke={WHITE} strokeWidth={1.5} strokeLinecap="round" />
      <Circle cx={17.4} cy={8} r={3} fill="#7B83EB" />
      <Path d="M13.6 12.4h7.8v4.2a3.9 3.9 0 0 1-7.8 0Z" fill="#7B83EB" />
    </Mark>
  );
}

function FigmaMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M9.2 3.2h2.8v5.6H9.2a2.8 2.8 0 0 1 0-5.6Z" fill="#F24E1E" />
      <Path d="M12 3.2h2.8a2.8 2.8 0 0 1 0 5.6H12Z" fill="#FF7262" />
      <Path d="M9.2 8.8h2.8V14.4H9.2a2.8 2.8 0 0 1 0-5.6Z" fill="#A259FF" />
      <Circle cx={14.8} cy={11.6} r={2.8} fill="#1ABCFE" />
      <Path d="M9.2 14.4h2.8v2.8a2.8 2.8 0 1 1-2.8-2.8Z" fill="#0ACF83" />
    </Mark>
  );
}

function JiraMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M12 2.4 19 9.4l-7 7-7-7Z" fill="#2684FF" />
      <Path d="M12 9.6 15.4 13 12 16.4 8.6 13Z" fill={WHITE} opacity={0.9} />
      <Path d="M12 16.6 15 19.6l-3 3-3-3Z" fill="#0052CC" />
    </Mark>
  );
}

function AsanaMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={7.2} r={3.4} fill="#F06A6A" />
      <Circle cx={7} cy={16} r={3.4} fill="#F06A6A" />
      <Circle cx={17} cy={16} r={3.4} fill="#F06A6A" />
    </Mark>
  );
}

function TrelloMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Rect x={3} y={3} width={18} height={18} rx={2.4} fill="#0079BF" />
      <Rect x={5.8} y={5.8} width={5.6} height={11.4} rx={0.9} fill={WHITE} />
      <Rect x={13} y={5.8} width={5.6} height={7.4} rx={0.9} fill={WHITE} />
    </Mark>
  );
}

function AirtableMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M12 2.8 21 6.6l-9 3.8-9-3.8Z" fill="#FCB400" />
      <Path d="M3 8.4l8.2 3.5v9.3L3 17.3Z" fill="#18BFFF" />
      <Path d="M12.8 11.9 21 8.4v8.9l-8.2 3.9Z" fill="#F82B60" />
    </Mark>
  );
}

function SentryMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path d="M12 2.6 21.4 19.4H15l-3-5.3-3 5.3H2.6Z" fill="#362D59" />
      <Path d="M12 8.2l4.7 8.2h-3.1L12 13.6Z" fill="#FF45A8" />
    </Mark>
  );
}

function NotionMark({ size, color }: MarkProps) {
  return (
    <Mark size={size}>
      <Rect x={3} y={3} width={18} height={18} rx={2.4} fill={color} />
      <Path d="M8.2 17V7.4h1.9l4 6.1V7.4h1.7V17h-1.9l-4-6.1V17Z" fill={WHITE} />
    </Mark>
  );
}

function LinearMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.1} fill="#5E6AD2" />
      <Path
        d="M6.4 13.9 10.1 17.6M6.1 10.9l7 7M7.2 8.2l8.6 8.6M9.3 6.2l8.5 8.5"
        stroke={WHITE}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    </Mark>
  );
}

const MARKS: Record<string, (props: MarkProps) => ReactElement> = {
  gmail: GmailMark,
  "google-calendar": GoogleCalendarMark,
  "google-drive": GoogleDriveMark,
  "google-docs": (props) => <GoogleDocMark {...props} color="#4285F4" />,
  "google-sheets": (props) => <GoogleSheetsMark {...props} color="#0F9D58" />,
  "google-tasks": GoogleTaskMark,
  "google-contacts": GoogleContactsMark,
  outlook: OutlookMark,
  "microsoft-calendar": MicrosoftCalendarMark,
  onedrive: OneDriveMark,
  onenote: (props) => <OneNoteMark {...props} color="#7719AA" />,
  sharepoint: SharePointMark,
  "microsoft-todo": MicrosoftToDoMark,
  "microsoft-contacts": MicrosoftContactsMark,
  "microsoft-365": MicrosoftSquaresMark,
  slack: SlackColoredMark,
  "microsoft-teams": TeamsMark,
  discord: ({ size }) => <DiscordIcon size={size} color="#5865F2" />,
  linear: LinearMark,
  github: ({ size, color }) => <GitHubIcon size={size} color={color} />,
  notion: NotionMark,
  gitlab: ({ size }) => <GitLabIcon size={size} color="#FC6D26" />,
  jira: JiraMark,
  asana: AsanaMark,
  trello: TrelloMark,
  airtable: AirtableMark,
  sentry: SentryMark,
  figma: FigmaMark,
  telegram: TelegramMark,
  dropbox: DropboxMark,
  zoom: ZoomMark,
  hubspot: HubSpotMark,
  stripe: StripeMark,
  shopify: ShopifyMark,
  x: XMark,
};

// Simple Icons 16.38.1 (CC0-1.0) path data: Dropbox, Zoom, HubSpot, Stripe, Shopify and X.
// Trademarks of their owners; CC0 grants no trademark rights and implies no endorsement.

function DropboxMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M6 1.807L0 5.629l6 3.822 6.001-3.822L6 1.807zM18 1.807l-6 3.822 6 3.822 6-3.822-6-3.822zM0 13.274l6 3.822 6.001-3.822L6 9.452l-6 3.822zM18 9.452l-6 3.822 6 3.822 6-3.822-6-3.822zM6 18.371l6.001 3.822 6-3.822-6-3.822L6 18.371z"
        fill={"#0061FF"}
      />
    </Mark>
  );
}

function ZoomMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M5.033 14.649H.743a.74.74 0 0 1-.686-.458.74.74 0 0 1 .16-.808L3.19 10.41H1.06A1.06 1.06 0 0 1 0 9.35h3.957c.301 0 .57.18.686.458a.74.74 0 0 1-.161.808L1.51 13.59h2.464c.585 0 1.06.475 1.06 1.06zM24 11.338c0-1.14-.927-2.066-2.066-2.066-.61 0-1.158.265-1.537.686a2.061 2.061 0 0 0-1.536-.686c-1.14 0-2.066.926-2.066 2.066v3.311a1.06 1.06 0 0 0 1.06-1.06v-2.251a1.004 1.004 0 0 1 2.013 0v2.251c0 .586.474 1.06 1.06 1.06v-3.311a1.004 1.004 0 0 1 2.012 0v2.251c0 .586.475 1.06 1.06 1.06zM16.265 12a2.728 2.728 0 1 1-5.457 0 2.728 2.728 0 0 1 5.457 0zm-1.06 0a1.669 1.669 0 1 0-3.338 0 1.669 1.669 0 0 0 3.338 0zm-4.82 0a2.728 2.728 0 1 1-5.458 0 2.728 2.728 0 0 1 5.457 0zm-1.06 0a1.669 1.669 0 1 0-3.338 0 1.669 1.669 0 0 0 3.338 0z"
        fill={"#0B5CFF"}
      />
    </Mark>
  );
}

function HubSpotMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z"
        fill={"#FF7A59"}
      />
    </Mark>
  );
}

function StripeMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z"
        fill={"#635BFF"}
      />
    </Mark>
  );
}

function ShopifyMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M15.337 23.979l7.216-1.561s-2.604-17.613-2.625-17.73c-.018-.116-.114-.192-.211-.192s-1.929-.136-1.929-.136-1.275-1.274-1.439-1.411c-.045-.037-.075-.057-.121-.074l-.914 21.104h.023zM11.71 11.305s-.81-.424-1.774-.424c-1.447 0-1.504.906-1.504 1.141 0 1.232 3.24 1.715 3.24 4.629 0 2.295-1.44 3.76-3.406 3.76-2.354 0-3.54-1.465-3.54-1.465l.646-2.086s1.245 1.066 2.28 1.066c.675 0 .975-.545.975-.932 0-1.619-2.654-1.694-2.654-4.359-.034-2.237 1.571-4.416 4.827-4.416 1.257 0 1.875.361 1.875.361l-.945 2.715-.02.01zM11.17.83c.136 0 .271.038.405.135-.984.465-2.064 1.639-2.508 3.992-.656.213-1.293.405-1.889.578C7.697 3.75 8.951.84 11.17.84V.83zm1.235 2.949v.135c-.754.232-1.583.484-2.394.736.466-1.777 1.333-2.645 2.085-2.971.193.501.309 1.176.309 2.1zm.539-2.234c.694.074 1.141.867 1.429 1.755-.349.114-.735.231-1.158.366v-.252c0-.752-.096-1.371-.271-1.871v.002zm2.992 1.289c-.02 0-.06.021-.078.021s-.289.075-.714.21c-.423-1.233-1.176-2.37-2.508-2.37h-.115C12.135.209 11.669 0 11.265 0 8.159 0 6.675 3.877 6.21 5.846c-1.194.365-2.063.636-2.16.674-.675.213-.694.232-.772.87-.075.462-1.83 14.063-1.83 14.063L15.009 24l.927-21.166z"
        fill={"#7AB55C"}
      />
    </Mark>
  );
}

function XMark({ size, color }: MarkProps) {
  return (
    <Mark size={size}>
      <Path
        d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"
        fill={color}
      />
    </Mark>
  );
}

function TelegramMark({ size }: MarkProps) {
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.4} fill="#26A5E4" />
      <Path
        d="M6.6 11.7 17 7.6c.5-.2.9.1.8.7l-1.7 8c-.1.5-.5.6-.9.4l-2.6-1.9-1.3 1.2c-.2.2-.5.2-.7.1l.3-2.5Z"
        fill={WHITE}
      />
    </Mark>
  );
}

/**
 * Brand mark for a connected application. Unknown providers keep a neutral
 * tile-dot so a future host catalog addition still renders something visible.
 */
export function ServiceBrandMark({
  providerId,
  size = 24,
  color = "#6B7280",
}: ServiceBrandMarkProps) {
  const MarkComponent = MARKS[providerId];
  if (MarkComponent) return <MarkComponent size={size} color={color} />;
  return (
    <Mark size={size}>
      <Circle cx={12} cy={12} r={9.1} fill={color} opacity={0.16} />
      <Circle cx={12} cy={12} r={3.4} fill={color} />
    </Mark>
  );
}

export const SERVICE_BRAND_MARK_IDS = Object.keys(MARKS);

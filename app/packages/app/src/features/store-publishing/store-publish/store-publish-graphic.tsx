import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import { isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";
import type { StoreGuideTopicId } from "./walkthrough-content";

interface Colors {
  colors: Theme["colors"];
}

function TerminalInstall({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={54}
        y={40}
        width={312}
        height={160}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M54 70h312" stroke={c.borderAccent} />
      <Circle cx={70} cy={55} r={2} fill={quiet} />
      <Circle cx={79} cy={55} r={2} fill={quiet} />
      <Circle cx={88} cy={55} r={2} fill={quiet} />
      <Path d="m76 100 8 8-8 8" stroke={ink} strokeWidth={1.5} fill="none" />
      <Path d="M96 116h96M96 116h96" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Rect x={96} y={104} width={120} height={3} rx={1.5} fill={quiet} />
      <Rect x={228} y={104} width={54} height={3} rx={1.5} fill={c.foregroundMuted} />
      <Rect x={96} y={132} width={150} height={3} rx={1.5} fill={quiet} />
      <Rect x={96} y={146} width={92} height={3} rx={1.5} fill={quiet} />
      <Circle cx={318} cy={168} r={24} fill={ink} />
      <Path d="m307 168 8 8 16-17" stroke={c.surface0} strokeWidth={2} fill="none" />
    </>
  );
}

function CredentialFile({ colors: c, store }: Colors & { store: "play" | "apple" }) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={34}
        y={44}
        width={150}
        height={152}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path
        d="M56 76h44M56 96h96M56 112h72M56 128h88M56 144h58"
        stroke={quiet}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Circle cx={158} cy={166} r={22} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Circle cx={152} cy={166} r={5} fill="none" stroke={ink} />
      <Path d="M157 166h14v9h-6l-3 3-3-3" stroke={ink} strokeWidth={1.5} fill="none" />
      <Path
        d="M198 120h44m-8-8 8 8-8 8"
        stroke={ink}
        strokeWidth={1.5}
        fill="none"
        strokeDasharray="3 4"
      />
      {store === "play" ? (
        <>
          <Rect
            x={260}
            y={62}
            width={128}
            height={116}
            rx={10}
            fill={c.surface0}
            stroke={ink}
            strokeWidth={1.5}
          />
          <Path d="M294 96l52 24-52 24z" fill={ink} />
        </>
      ) : (
        <>
          <Rect
            x={276}
            y={48}
            width={96}
            height={148}
            rx={16}
            fill={c.surface0}
            stroke={ink}
            strokeWidth={1.5}
          />
          <Path d="M306 62h36M312 182h24" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
          <Circle cx={324} cy={118} r={20} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
          <Path d="M318 118h12m-6-6v12" stroke={ink} strokeWidth={1.5} />
        </>
      )}
    </>
  );
}

function SigningKey({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Path
        d="M120 196c-30 0-54-24-54-54s24-54 54-54c22 0 41 13 49 32h96"
        stroke={ink}
        strokeWidth={1.5}
        fill="none"
      />
      <Circle cx={120} cy={142} r={24} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Circle cx={120} cy={142} r={8} fill="none" stroke={ink} />
      <Path d="M264 142h48m-14 0v18m-14-18v12" stroke={ink} strokeWidth={1.5} />
      <Rect
        x={54}
        y={52}
        width={150}
        height={44}
        rx={6}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M70 74h64m8 0h46" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={330} cy={78} r={30} fill={ink} />
      <Path d="m316 78 9 9 19-20" stroke={c.surface0} strokeWidth={2.5} fill="none" />
    </>
  );
}

function AndroidToolchain({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={40}
        y={54}
        width={132}
        height={152}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M40 84h132" stroke={c.borderAccent} />
      <Path
        d="M64 118h48m-48 20h84m-84 20h64"
        stroke={quiet}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Circle cx={148} cy={150} r={5} fill={ink} />
      <Path
        d="M196 120h34m-8-8 8 8-8 8"
        stroke={ink}
        strokeWidth={1.5}
        fill="none"
        strokeDasharray="3 4"
      />
      <Rect
        x={242}
        y={58}
        width={140}
        height={128}
        rx={10}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path
        d="M262 158v-46a20 20 0 0 1 20-20h60a20 20 0 0 1 20 20v46z"
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Rect x={286} y={90} width={56} height={30} rx={3} fill={c.surface0} stroke={ink} />
      <Path d="M262 172h100" stroke={ink} strokeWidth={1.5} />
      <Path d="M312 42v10m-14-4 8 6m20-6-8 6" stroke={quiet} strokeWidth={1.5} />
    </>
  );
}

function IosCloud({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Path
        d="M150 92a38 38 0 0 1 72-12 30 30 0 0 1 24 54H140a28 28 0 0 1 10-42z"
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M186 156v34m0 0-10-10m10 10 10-10" stroke={ink} strokeWidth={1.5} fill="none" />
      <Rect
        x={140}
        y={186}
        width={94}
        height={10}
        rx={3}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Rect
        x={270}
        y={86}
        width={104}
        height={80}
        rx={6}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M270 108h104" stroke={c.borderAccent} />
      <Circle cx={282} cy={97} r={2} fill={quiet} />
      <Circle cx={291} cy={97} r={2} fill={quiet} />
      <Path d="M286 130h72m-72 14h48" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
    </>
  );
}

function AppIdentity({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={132}
        y={30}
        width={156}
        height={180}
        rx={20}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M178 44h64M182 198h56" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Rect
        x={152}
        y={78}
        width={116}
        height={44}
        rx={8}
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M168 100h84" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={210} cy={152} r={18} fill={ink} />
      <Path d="m201 152 6 6 13-14" stroke={c.surface0} strokeWidth={2} fill="none" />
      <Path d="M96 100h28m-8-8 8 8-8 8" stroke={ink} strokeWidth={1.5} fill="none" />
      <Path d="M312 128h-28m8-8-8 8 8 8" stroke={ink} strokeWidth={1.5} fill="none" />
      <Rect
        x={60}
        y={78}
        width={36}
        height={52}
        rx={6}
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Rect
        x={324}
        y={102}
        width={36}
        height={52}
        rx={6}
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M72 96h12m-12 12h12" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Path d="M336 120h12m-12 12h12" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
    </>
  );
}

function GitRemote({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={44}
        y={92}
        width={130}
        height={72}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M64 118h72m-72 18h48" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Path d="M174 128h72" stroke={ink} strokeWidth={1.5} strokeDasharray="4 5" fill="none" />
      <Path d="M262 128h-16m8-8-8 8 8 8" stroke={ink} strokeWidth={1.5} fill="none" />
      <Rect
        x={246}
        y={92}
        width={130}
        height={72}
        rx={8}
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M266 118h72m-72 18h48" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={120} cy={204} r={14} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Circle cx={210} cy={204} r={14} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Circle cx={300} cy={204} r={14} fill={ink} />
      <Path d="M122 186h86" stroke={ink} strokeWidth={1.5} />
      <Path d="M212 186h74" stroke={ink} strokeWidth={1.5} />
    </>
  );
}

function BuildBundle({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Path d="M60 172 150 128l90 44-90 44z" fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Path d="M60 172v-40l90-44 90 44v40" fill="none" stroke={ink} strokeWidth={1.5} />
      <Path d="M150 128v44m0 0 90-44" stroke={ink} strokeWidth={1.5} fill="none" />
      <Path d="M150 216v-44" stroke={ink} strokeWidth={1.5} />
      <Path d="M270 140h50m-10-10 10 10-10 10" stroke={ink} strokeWidth={1.5} fill="none" />
      <Rect
        x={312}
        y={96}
        width={72}
        height={92}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M336 138l26 12-26 12z" fill={ink} />
      <Path d="M90 74h60m-60 12h90" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
    </>
  );
}

function Graphic({ topic, colors: c }: { topic: StoreGuideTopicId } & Colors) {
  const stroke = c.borderAccent;
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 420 240"
      accessible={isWeb ? undefined : false}
      aria-hidden={isWeb ? true : undefined}
    >
      <G stroke={stroke} strokeWidth={1} fill="none">
        <Path d="M12 32h396M12 208h396M40 12v216M380 12v216" strokeDasharray="2 7" />
        <Path d="M12 12h10m-5-5v10M398 12h10m-5-5v10M12 228h10m-5-5v10M398 228h10m-5-5v10" />
      </G>
      {topic === "app-identity" && <AppIdentity colors={c} />}
      {topic === "git-source" && <GitRemote colors={c} />}
      {topic === "install-fastlane" && <TerminalInstall colors={c} />}
      {topic === "play-credentials" && <CredentialFile colors={c} store="play" />}
      {topic === "apple-credentials" && <CredentialFile colors={c} store="apple" />}
      {topic === "android-signing" && <SigningKey colors={c} />}
      {topic === "android-toolchain" && <AndroidToolchain colors={c} />}
      {topic === "ios-build" && <IosCloud colors={c} />}
      {topic === "build-android" && <BuildBundle colors={c} />}
    </Svg>
  );
}

const ThemedGraphic = withUnistyles(Graphic);
const graphicTheme = (theme: Theme) => ({ colors: theme.colors });

export function StorePublishGraphic({ topic }: { topic: StoreGuideTopicId }) {
  return <ThemedGraphic topic={topic} uniProps={graphicTheme} />;
}

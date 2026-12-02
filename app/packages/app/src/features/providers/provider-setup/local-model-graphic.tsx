import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import { isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";

interface Colors {
  colors: Theme["colors"];
}

function Computer({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={86}
        y={54}
        width={248}
        height={150}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M86 82h248" stroke={c.borderAccent} />
      <Circle cx={102} cy={68} r={2} fill={quiet} />
      <Circle cx={111} cy={68} r={2} fill={quiet} />
      <Circle cx={120} cy={68} r={2} fill={quiet} />
      <Rect
        x={128}
        y={104}
        width={72}
        height={72}
        rx={6}
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path
        d="M146 128h36m-36 14h24m-24 14h30"
        stroke={quiet}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path d="M240 140h56m-10-10 10 10-10 10" stroke={ink} strokeWidth={1.5} fill="none" />
      <Rect
        x={306}
        y={112}
        width={54}
        height={56}
        rx={6}
        fill={c.surface2}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Circle cx={333} cy={140} r={11} fill={ink} />
      <Path d="M176 204h68l10 18h-88z" fill={c.surface2} stroke={ink} strokeWidth={1.5} />
    </>
  );
}

function Install({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={92}
        y={40}
        width={236}
        height={158}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M92 68h236" stroke={c.borderAccent} />
      <Circle cx={108} cy={54} r={2} fill={quiet} />
      <Circle cx={117} cy={54} r={2} fill={quiet} />
      <Circle cx={126} cy={54} r={2} fill={quiet} />
      <Path d="m114 98 8 8-8 8" stroke={ink} strokeWidth={1.5} fill="none" />
      <Path d="M134 114h104" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Rect x={134} y={132} width={62} height={3} rx={1.5} fill={quiet} />
      <Rect x={206} y={132} width={40} height={3} rx={1.5} fill={quiet} />
      <Path d="M210 170v34m0 0-14-14m14 14 14-14" stroke={ink} strokeWidth={1.5} fill="none" />
      <Path d="M164 216h92" stroke={ink} strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M184 224h52" stroke={quiet} strokeWidth={1.5} strokeLinecap="round" />
    </>
  );
}

function Model({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      {[0, 1, 2].map((index) => (
        <G key={index}>
          <Rect
            x={104}
            y={62 + index * 42}
            width={162}
            height={30}
            rx={5}
            fill={index === 0 ? c.foreground : c.surface2}
            stroke={ink}
            strokeWidth={index === 0 ? 0 : 1.5}
          />
          <Path
            d={`M120 ${77 + index * 42}h58m0 0h34`}
            stroke={index === 0 ? c.surface0 : quiet}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </G>
      ))}
      <Path d="M284 116h42m-10-10 10 10-10 10" stroke={ink} strokeWidth={1.5} fill="none" />
      <Circle cx={344} cy={116} r={26} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Path d="m333 116 8 8 15-16" stroke={ink} strokeWidth={1.8} fill="none" />
      <Path d="M120 210h120" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
    </>
  );
}

function Agent({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={54}
        y={48}
        width={168}
        height={160}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M54 76h168" stroke={c.borderAccent} />
      <Path
        d="M74 104h60m-60 16h96m-96 16h72m-72 16h84m-84 16h52"
        stroke={quiet}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path d="M74 148h20l6 6h26v24H74z" fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Path d="M238 128h42m-10-10 10 10-10 10" stroke={ink} strokeWidth={1.5} fill="none" />
      <Rect
        x={296}
        y={84}
        width={78}
        height={92}
        rx={8}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Circle cx={335} cy={116} r={14} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Path d="M322 152h26m-26 12h18" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
    </>
  );
}

function Amble({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={148}
        y={34}
        width={124}
        height={184}
        rx={20}
        fill={c.surface0}
        stroke={ink}
        strokeWidth={1.5}
      />
      <Path d="M188 46h44M192 206h36" stroke={quiet} strokeWidth={2} strokeLinecap="round" />
      <Rect x={166} y={72} width={88} height={40} rx={6} fill={c.foreground} />
      <Path d="M180 92h44" stroke={c.surface0} strokeWidth={3} strokeLinecap="round" />
      {[124, 164].map((y) => (
        <G key={y}>
          <Rect
            x={166}
            y={y}
            width={88}
            height={30}
            rx={6}
            fill={c.surface2}
            stroke={ink}
            strokeWidth={1.5}
          />
          <Path d={`M180 ${y + 15}h44`} stroke={quiet} strokeWidth={2} strokeLinecap="round" />
        </G>
      ))}
      <Circle cx={312} cy={126} r={28} fill={c.surface2} stroke={ink} strokeWidth={1.5} />
      <Path d="m300 126 8 8 16-17" stroke={ink} strokeWidth={1.8} fill="none" />
    </>
  );
}

const ART = [Computer, Install, Model, Agent, Amble];

function Graphic({ step, colors: c }: { step: number } & Colors) {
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
      {(() => {
        const Art = ART[step] ?? Computer;
        return <Art colors={c} />;
      })()}
    </Svg>
  );
}

const ThemedGraphic = withUnistyles(Graphic);
const graphicTheme = (theme: Theme) => ({ colors: theme.colors });

export function LocalModelGraphic({ step }: { step: number }) {
  return <ThemedGraphic step={step} uniProps={graphicTheme} />;
}

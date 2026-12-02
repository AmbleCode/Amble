import Svg, { Circle, Path, Rect } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import { isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";

interface Colors {
  colors: Theme["colors"];
}

/**
 * The "App not running" mark: a dashed app window with a filled play badge on
 * its corner. Decorative only — the panel's title and Start app button carry
 * the meaning, so the SVG stays hidden from assistive tech.
 */
function AppWindow({ colors: c }: Colors) {
  const ink = c.foreground;
  const quiet = c.foregroundMuted;
  return (
    <>
      <Rect
        x={28}
        y={30}
        width={184}
        height={136}
        rx={14}
        fill="none"
        stroke={c.borderAccent}
        strokeWidth={1.5}
        strokeDasharray="3 8"
      />
      <Path d="M28 64h184" stroke={c.borderAccent} strokeWidth={1.5} />
      <Circle cx={46} cy={47} r={2.5} fill={quiet} />
      <Circle cx={57} cy={47} r={2.5} fill={quiet} />
      <Circle cx={68} cy={47} r={2.5} fill={quiet} />
      <Path
        d="M56 96h96M56 116h76M56 136h52"
        stroke={quiet}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Circle cx={184} cy={150} r={32} fill={ink} />
      <Path d="M176 136l22 14-22 14z" fill={c.surface0} />
    </>
  );
}

function Graphic({ colors: c }: Colors) {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 240 200"
      accessible={isWeb ? undefined : false}
      aria-hidden={isWeb ? true : undefined}
    >
      <AppWindow colors={c} />
    </Svg>
  );
}

const ThemedGraphic = withUnistyles(Graphic);
const graphicTheme = (theme: Theme) => ({ colors: theme.colors });

export function NotRunningGraphic() {
  return <ThemedGraphic uniProps={graphicTheme} />;
}

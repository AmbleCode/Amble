import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { GenerativeTravelMode, PlacesArgs } from "@getpaseo/protocol/bot-generative-results";
import { botsGenerativeResources } from "@/i18n/resources/bots-generative";
import { Button } from "@/components/ui/button";
import { HtmlFrame } from "@/html-frame";
import { openExternalUrl } from "@/utils/open-external-url";
import { CardFrame, keyed, Provenance, styles as frameStyles, useGenerativeText } from "../frame";
import { coordinatesOf, directionsUrl, placePageUrl, type GenerativePlace } from "./model";
import { buildPlacesMapDocument, PLACES_MAP_CREDIT, PLACES_MAP_TILE_ORIGINS } from "./map-document";

type TextKey = keyof typeof botsGenerativeResources.en;

const MODE_KEY: Record<GenerativeTravelMode, TextKey> = {
  driving: "modeDriving",
  walking: "modeWalking",
  transit: "modeTransit",
  cycling: "modeCycling",
};

function PlaceRow({
  place,
  number,
}: {
  place: GenerativePlace;
  /** Shown when there is more than one, matching the map's pins. */
  number?: number;
}) {
  const facts: string[] = [];
  if (place.rating) {
    const count =
      place.rating.count !== undefined ? ` (${place.rating.count.toLocaleString()})` : "";
    facts.push(
      `★ ${place.rating.value.toLocaleString(undefined, { maximumFractionDigits: 1 })}${count} · ${place.rating.source}`,
    );
  }
  if (place.hours) facts.push(place.hours);
  if (place.price) facts.push(place.price);
  return (
    <View style={styles.placeRow}>
      {number !== undefined ? (
        <View style={styles.number} accessibilityElementsHidden importantForAccessibility="no">
          <Text style={styles.numberText}>{number}</Text>
        </View>
      ) : null}
      <View style={styles.placeText}>
        <Text selectable style={styles.placeName}>
          {place.name}
        </Text>
        {place.address ? (
          <Text selectable style={styles.hint}>
            {place.address}
          </Text>
        ) : null}
        {facts.length ? (
          <Text selectable style={styles.hint}>
            {facts.join(" · ")}
          </Text>
        ) : null}
        {place.note ? (
          <Text selectable style={styles.note}>
            {place.note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function PlacesMap({ value }: { value: PlacesArgs }) {
  const document = useMemo(
    () =>
      buildPlacesMapDocument({
        places: value.places.flatMap((place) => {
          const at = coordinatesOf(place);
          return at ? [{ ...at, name: place.name }] : [];
        }),
        route: value.route
          ? {
              ...(value.route.from === undefined ? {} : { from: value.route.from }),
              to: value.route.to,
            }
          : undefined,
      }),
    [value],
  );
  return (
    <View style={styles.mapBox}>
      <HtmlFrame
        html={document}
        csp={{ resourceDomains: [...PLACES_MAP_TILE_ORIGINS] }}
        height={MAP_HEIGHT}
        scrollEnabled={false}
        testID="bot-generative-map"
      />
    </View>
  );
}

const MAP_HEIGHT = 280;

/**
 * Places and, when the person asks, a map. Tiles are fetched only after Show map is pressed: until
 * then the card makes no request and sends nothing anywhere. The app never routes, measures or
 * times the journey; the directions button opens the route on OpenStreetMap.
 */
export function PlacesCard({ value }: { value: PlacesArgs }) {
  const tx = useGenerativeText();
  const [mapShown, setMapShown] = useState(false);
  const mapped = value.places.filter((place) => coordinatesOf(place) !== null);
  const directions = value.route ? directionsUrl(value.places, value.route) : null;
  const openPlace = mapped[0] ?? value.places[0];
  const from = value.route?.from === undefined ? undefined : value.places[value.route.from];
  const to = value.route ? value.places[value.route.to] : undefined;
  const mode = value.route?.mode ?? "driving";

  const toggleMap = useCallback(() => setMapShown((shown) => !shown), []);
  const showDirections = useCallback(() => {
    if (directions) void openExternalUrl(directions);
  }, [directions]);
  const showPlace = useCallback(() => {
    if (openPlace) void openExternalUrl(placePageUrl(openPlace));
  }, [openPlace]);

  return (
    <CardFrame title={value.title} caption={value.caption} testID="bot-generative-places">
      {value.route && to ? (
        <View style={[frameStyles.row, styles.route]}>
          <Text style={styles.routeText}>
            {tx(MODE_KEY[mode])}
            {" · "}
            {from
              ? tx("routeFrom", { from: from.name, to: to.name })
              : tx("routeTo", { to: to.name })}
          </Text>
          {directions ? (
            <Button
              variant="secondary"
              size="sm"
              testID="bot-generative-directions"
              onPress={showDirections}
            >
              {tx("directions")}
            </Button>
          ) : null}
        </View>
      ) : null}
      <View style={frameStyles.list}>
        {keyed(value.places, (place) => place.name).map(({ item, key }, index) => (
          <PlaceRow
            key={key}
            place={item}
            number={value.places.length > 1 ? index + 1 : undefined}
          />
        ))}
      </View>
      {mapped.length ? (
        <View style={[frameStyles.row, styles.mapActions]}>
          <Button
            variant="outline"
            size="sm"
            testID="bot-generative-map-toggle"
            onPress={toggleMap}
          >
            {mapShown ? tx("hideMap") : tx("showMap")}
          </Button>
          <Button variant="ghost" size="sm" testID="bot-generative-open" onPress={showPlace}>
            {tx("openMap")}
          </Button>
        </View>
      ) : (
        <Button variant="ghost" size="sm" testID="bot-generative-open" onPress={showPlace}>
          {tx("openMap")}
        </Button>
      )}
      {mapShown ? <PlacesMap value={value} /> : null}
      {mapShown ? (
        <Text selectable style={styles.credit}>
          {PLACES_MAP_CREDIT}
        </Text>
      ) : null}
      <Provenance basis={value.basis} sources={value.sources} asOf={value.asOf} />
      <Text style={styles.hint}>{tx("mapHint")}</Text>
    </CardFrame>
  );
}

const styles = StyleSheet.create((theme) => ({
  placeRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  number: {
    width: 24,
    height: 24,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    // The same red as the map's pins, so a number and its pin read as one marker.
    backgroundColor: "#b3261e",
  },
  numberText: {
    color: "#fff",
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  placeText: { flex: 1, minWidth: 0, gap: 2 },
  placeName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  route: { justifyContent: "space-between" },
  routeText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  mapActions: { gap: theme.spacing[2] },
  mapBox: {
    height: MAP_HEIGHT,
    borderRadius: theme.borderRadius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  credit: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.code,
  },
}));

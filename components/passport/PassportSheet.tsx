import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { ClubStamp } from "./ClubStamp";
import { SectionTitle, SegmentedTabs, Sheet, Text } from "@/components/ui";
import { plural } from "@/lib/format";
import { groupByCity, type Visit, visitLabel } from "@/lib/passport";

// The full passport's page: ruled squares, three to a row, a stamp in each
// with the club and how many nights under it.
const SQUARES_PER_ROW = 3;
const SQUARE_GAP = 8;
// Clear space round a stamp, and how big a wide screen can make one.
const SQUARE_INSET = 6;
const MAX_STAMP_SIZE = 132;
const SQUARE_CLASS = "items-center border border-paper/15 px-1 pb-3";

function PassportGrid({
  stamps,
  width,
  indexOf,
  onPress,
}: {
  stamps: Visit[];
  // How wide the page is.
  width: number;
  indexOf: (stamp: Visit) => number;
  onPress: (stamp: Visit) => void;
}) {
  const square = Math.floor((width - SQUARE_GAP * (SQUARES_PER_ROW - 1)) / SQUARES_PER_ROW);
  const size = Math.min(MAX_STAMP_SIZE, square - 2 * SQUARE_INSET);
  // Every stamp gets a round one's height, so the names under them line up.
  const stampArea = { height: size + 2 * SQUARE_INSET };
  return (
    <View className="flex-row flex-wrap" style={{ gap: SQUARE_GAP }}>
      {stamps.map((stamp) => (
        <Pressable
          key={stamp.venueId}
          onPress={() => onPress(stamp)}
          accessibilityRole="link"
          accessibilityLabel={visitLabel(stamp)}
          className={`${SQUARE_CLASS} active:opacity-80`}
          style={{ width: square }}
        >
          <View className="items-center justify-center" style={stampArea}>
            <ClubStamp stamp={stamp} index={indexOf(stamp)} size={size} />
          </View>
          <Text variant="label" size="xs" className="text-center text-paper" numberOfLines={2}>
            {stamp.name}
          </Text>
          <Text variant="label" size="xs" className="mt-1 text-center text-paper/50">
            {stamp.nights ? plural(stamp.nights, "night") : "Checked in"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const PASSPORT_ORDERS = [
  { value: "newest", label: "Newest" },
  { value: "city", label: "By city" },
] as const;

type PassportOrder = (typeof PASSPORT_ORDERS)[number]["value"];

/** The whole passport, opened from a profile: newest club first, or a page of
 * stamps for each city. `indexOf` is a stamp's place in the passport, which
 * decides its shape and ink. */
export function PassportSheet({
  stamps,
  indexOf,
  onPress,
  onClose,
}: {
  stamps: Visit[];
  indexOf: (stamp: Visit) => number;
  onPress: (stamp: Visit) => void;
  onClose: () => void;
}) {
  const [order, setOrder] = useState<PassportOrder>("newest");
  const [width, setWidth] = useState(0);
  const cities = groupByCity(stamps);
  const page = { width, indexOf, onPress };
  return (
    <Sheet title="Passport" tag={plural(stamps.length, "club")} onClose={onClose}>
      {/* Nothing to sort when they're all in one city. */}
      {cities.length > 1 && (
        <View className="px-4">
          <SegmentedTabs tabs={PASSPORT_ORDERS} value={order} onChange={setOrder} />
        </View>
      )}
      <ScrollView className="mt-3 shrink" contentContainerClassName="px-4 pb-4">
        <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {!width ? null : order === "newest" ? (
            <PassportGrid {...page} stamps={stamps} />
          ) : (
            <View className="gap-6">
              {cities.map((group) => (
                <View key={group.city ?? ""} className="gap-3">
                  <SectionTitle meta={plural(group.stamps.length, "club")}>{group.city ?? "No city"}</SectionTitle>
                  <PassportGrid {...page} stamps={group.stamps} />
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

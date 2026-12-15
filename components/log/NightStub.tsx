import type { ReactNode } from "react";
import { Animated, Pressable, View } from "react-native";

import { FitText, Icon, Text } from "@/components/ui";
import { parseDateInputValue } from "@/lib/format";
import {
  artistPickName,
  eventPickName,
  venuePickName,
  type DraftLineupEntry,
  type PosterSheet,
  type ReviewDraft,
} from "./draft";
import { LinedInput } from "./fields";

// The extras under the stub's tear line, each opening its own section below.
export type StubExtra = "notes" | "tracks" | "tags" | "friends";
const EXTRAS: { extra: StubExtra; label: string }[] = [
  { extra: "notes", label: "Set notes" },
  { extra: "tracks", label: "Tracks" },
  { extra: "tags", label: "Tags" },
  { extra: "friends", label: "Friends" },
];

/** "Night", "Day", "Day into night": when you went, as the stub prints it. */
export function whenLabel(draft: Pick<ReviewDraft, "isDay" | "isNight">) {
  if (draft.isDay && draft.isNight) return "Day into night";
  return draft.isDay ? "Day" : "Night";
}

// The night as a blank stub, filled in as you go - the way it'll look once
// posted: where and when across the top, the party (or, without one, the
// venue) as the big title, who played, and how it was. Tracks, tags, friends
// and notes on each set are links under the tear line, so the form starts
// as three things.
export function NightStub({
  draft,
  lineup,
  addingDj,
  venueMissing,
  shake,
  openExtras,
  onEdit,
  onAddDj,
  onToggleDj,
  onReviewText,
  onOpenExtra,
  djSearch,
}: {
  draft: ReviewDraft;
  lineup: DraftLineupEntry[];
  addingDj: boolean;
  venueMissing: boolean;
  shake: Animated.Value;
  openExtras: StubExtra[];
  onEdit: (sheet: PosterSheet) => void;
  onAddDj: () => void;
  onToggleDj: (entry: DraftLineupEntry) => void;
  onReviewText: (text: string) => void;
  onOpenExtra: (extra: StubExtra) => void;
  // The DJ search, shown under the chips while adding one.
  djSearch: ReactNode;
}) {
  const date = parseDateInputValue(draft.seenAt) ?? new Date();
  const dateLabel = `${date.toLocaleDateString(undefined, { weekday: "short" })} ${[
    date.getDate(),
    date.getMonth() + 1,
    date.getFullYear() % 100,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(".")}`;
  const eventName = eventPickName(draft.eventPick);
  const venueName = draft.venuePick && venuePickName(draft.venuePick);
  // Headlined like the posted card will be: the party's name, else who
  // played, with the venue in the top line; with neither, the venue. Until
  // sets are ticked off, an RA lineup stands in, faded.
  const caught = lineup.filter((entry) => entry.caught);
  const djNames = (caught.length ? caught : lineup).map((entry) => artistPickName(entry.pick));
  const titledByEvent = !!eventName;
  const titledByDjs = !titledByEvent && !!djNames.length;
  const venueOnTop = titledByEvent || titledByDjs;
  const listed = lineup.some((entry) => entry.listed);

  return (
    <View className="bg-stub-light">
      <View className="h-[3px] bg-primary" />
      <View className="gap-5 px-3.5 pb-5 pt-4">
        <View className="gap-1.5">
          <View className="flex-row flex-wrap items-center">
            {venueOnTop && (
              <Animated.View style={{ transform: [{ translateX: shake }] }}>
                <Pressable onPress={() => onEdit("venue")} hitSlop={6} className="active:opacity-60">
                  <Text
                    variant="label"
                    size="md"
                    className={`font-bold ${venueName ? "text-ink" : "text-danger underline"}`}
                  >
                    {venueName ?? "Where was it?"}
                  </Text>
                </Pressable>
              </Animated.View>
            )}
            {venueOnTop && (
              <Text variant="label" size="md" className="font-bold text-ink">
                {" — "}
              </Text>
            )}
            <Pressable
              onPress={() => onEdit("date")}
              hitSlop={6}
              accessibilityLabel="Change the date"
              className="flex-row items-center gap-1 active:opacity-60"
            >
              <Text variant="label" size="md" className="font-bold text-ink">
                {dateLabel} · {whenLabel(draft)}
              </Text>
              <Icon name="chevron-down" size={11} className="text-ink" />
            </Pressable>
          </View>

          {titledByEvent ? (
            <Pressable onPress={() => onEdit("event")} className="active:opacity-70">
              <FitText fontSize={40} numberOfLines={3} className="text-ink" headline>
                {eventName}
              </FitText>
            </Pressable>
          ) : titledByDjs ? (
            <FitText fontSize={40} numberOfLines={3} className={caught.length ? "text-ink" : "text-ink/35"} headline>
              {djNames.join(" · ")}
            </FitText>
          ) : (
            <Animated.View style={{ transform: [{ translateX: shake }] }}>
              <Pressable
                onPress={() => onEdit("venue")}
                accessibilityLabel={venueName ? `Venue: ${venueName}` : "Where were you?"}
                className={`active:opacity-70 ${venueName ? "" : "border-b border-dashed border-ink/35"}`}
              >
                {venueName ? (
                  <FitText fontSize={40} numberOfLines={3} className="text-ink" headline>
                    {venueName}
                  </FitText>
                ) : (
                  <FitText fontSize={40} numberOfLines={2} className="text-ink/30" headline>
                    Where were you?
                  </FitText>
                )}
              </Pressable>
              {venueMissing && !venueName && (
                <Text variant="label" size="sm" className="mt-1 text-danger">
                  Pick the venue to post
                </Text>
              )}
            </Animated.View>
          )}

          {!titledByEvent && (
            <Pressable onPress={() => onEdit("event")} hitSlop={6} className="self-start py-1 active:opacity-60">
              <Text variant="label" size="sm" className="text-ink/60">
                + Party name
              </Text>
            </Pressable>
          )}
        </View>

        <View className="gap-2">
          <Text variant="label" size="sm" className="text-ink/60">
            {listed ? "Who played · tap the sets you caught" : "Who played"}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {lineup.map((entry) => (
              <DjChip key={entry.key} entry={entry} onPress={() => onToggleDj(entry)} />
            ))}
            {!addingDj && (
              <Pressable
                onPress={onAddDj}
                className="border-[1.5px] border-dashed border-ink/40 px-2.5 py-2 active:opacity-60"
              >
                <Text variant="label" size="md" className="text-ink">
                  + Add a DJ
                </Text>
              </Pressable>
            )}
          </View>
          {addingDj && djSearch}
        </View>

        <View className="gap-1.5">
          <Text variant="label" size="sm" className="text-ink/60">
            How was it
          </Text>
          <LinedInput
            light
            value={draft.reviewText}
            onChangeText={onReviewText}
            placeholder="The set you're still thinking about, the room, the crowd…"
            lines={4}
            vocabulary={lineup.map((entry) => artistPickName(entry.pick))}
          />
        </View>
      </View>

      <View className="mx-3.5 h-0.5 overflow-hidden">
        <View className="h-1 border-2 border-dashed border-ink/35" />
      </View>
      <View className="flex-row flex-wrap px-2 py-1">
        {EXTRAS.filter(({ extra }) => !openExtras.includes(extra)).map(({ extra, label }) => (
          <Pressable
            key={extra}
            onPress={() => onOpenExtra(extra)}
            className="h-10 justify-center px-1.5 active:opacity-60"
          >
            <Text variant="label" size="sm" className="text-ink">
              + {label}
            </Text>
          </Pressable>
        ))}
        {EXTRAS.every(({ extra }) => openExtras.includes(extra)) && <View className="h-10" />}
      </View>
    </View>
  );
}

// A DJ on the night: violet with a check when you caught their set; a
// listed DJ (from RA's lineup) you didn't, dashed and faded. Tapping ticks a
// listed DJ on or off; one you added comes off.
function DjChip({ entry, onPress }: { entry: DraftLineupEntry; onPress: () => void }) {
  const name = artistPickName(entry.pick);
  const on = entry.caught;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={entry.listed ? "checkbox" : "button"}
      accessibilityState={entry.listed ? { checked: on } : undefined}
      accessibilityLabel={entry.listed ? name : `Remove ${name}`}
      className={`flex-row items-center gap-1.5 border-[1.5px] px-2.5 py-2 active:opacity-70 ${
        on ? "border-primary bg-primary" : "border-dashed border-ink/35"
      }`}
    >
      {on && entry.listed && <Icon name="checkmark" size={12} className="text-paper" />}
      <Text variant="label" size="md" className={on ? "text-paper" : "text-ink/45"}>
        {name}
      </Text>
      {!entry.listed && <Icon name="close" size={12} className="text-paper" />}
    </Pressable>
  );
}

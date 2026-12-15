import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Icon, Sheet, Text } from "@/components/ui";
import { track } from "@/lib/analytics";
import { confirmDestructive } from "@/lib/dialog";
import { formatTimeAgo, parseDateInputValue, plural } from "@/lib/format";

import { artistPickName, eventPickName, shortDayLabel, venuePickName } from "./draft";
import { type SavedDraft, useDiscardDraft } from "./savedDrafts";

// The top of the log tab's search: nights you started logging and haven't
// posted, to pick up where you left off (on any device). One quiet line
// ("2 drafts to finish"), so they don't crowd the search; tapping it opens
// them in a sheet.
export function DraftsList({ drafts, onResume }: { drafts: SavedDraft[]; onResume: (draft: SavedDraft) => void }) {
  const [open, setOpen] = useState(false);
  // The last one deleted closes the sheet with it.
  const shown = open && !!drafts.length;
  const label = drafts.length === 1 ? `Finish ${draftTitle(drafts[0])}` : `${drafts.length} drafts to finish`;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        className="flex-row items-center gap-2 border border-dashed border-paper/40 px-3 py-2 active:opacity-70"
      >
        <Icon name="document-text-outline" size={16} className="text-paper/70" />
        <Text variant="label" size="md" numberOfLines={1} className="flex-1 text-paper/80">
          {label}
        </Text>
        <Icon name="chevron-forward" size={16} className="text-paper/60" />
      </Pressable>
      {shown && (
        <Sheet title={drafts.length === 1 ? "Your draft" : "Your drafts"} onClose={() => setOpen(false)}>
          <ScrollView className="shrink" contentContainerClassName="px-4 pb-2 pt-3">
            <DraftRows
              drafts={drafts}
              onResume={(draft) => {
                setOpen(false);
                onResume(draft);
              }}
            />
          </ScrollView>
        </Sheet>
      )}
    </>
  );
}

function DraftRows({ drafts, onResume }: { drafts: SavedDraft[]; onResume: (draft: SavedDraft) => void }) {
  const discard = useDiscardDraft();

  const onDiscard = async (draft: SavedDraft) => {
    const ok = await confirmDestructive({
      title: "Delete this draft",
      message: `${draftTitle(draft)} won't be posted, and what you wrote goes with it.`,
    });
    if (!ok) return;
    track("draft_discarded");
    discard.mutate(draft.id);
  };

  return (
    <View className="gap-2">
      {drafts.map((draft) => (
        <View key={draft.id} className="flex-row items-stretch border border-dashed border-paper/50 bg-black/30">
          <Pressable
            onPress={() => onResume(draft)}
            accessibilityLabel={`Finish ${draftTitle(draft)}`}
            className="flex-1 flex-row items-center gap-3 p-3 active:opacity-70"
          >
            <Icon name="document-text-outline" size={20} className="text-paper/70" />
            <View className="flex-1">
              <Text numberOfLines={1} variant="display" className="text-xl leading-6 text-paper">
                {draftTitle(draft)}
              </Text>
              <Text numberOfLines={1} className="text-xs text-paper/60">
                {draftDetails(draft)}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => void onDiscard(draft)}
            hitSlop={8}
            accessibilityLabel={`Delete the draft of ${draftTitle(draft)}`}
            className="justify-center px-3 active:opacity-70"
          >
            <Icon name="trash-outline" size={18} className="text-paper/60" />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

/** The party's name, or the venue, as the poster heads it. */
function draftTitle({ draft }: SavedDraft) {
  return eventPickName(draft.eventPick) ?? (draft.venuePick ? venuePickName(draft.venuePick) : "Untitled night");
}

// "Sat 6 Dec · Fabric · 3 DJs · edited 2h ago"
function draftDetails({ draft, lineup, updatedAt }: SavedDraft) {
  const day = parseDateInputValue(draft.seenAt);
  const caught = lineup.filter((e) => e.caught);
  const named = eventPickName(draft.eventPick);
  return [
    day && shortDayLabel(day),
    named && draft.venuePick && venuePickName(draft.venuePick),
    caught.length === 1 ? artistPickName(caught[0].pick) : !!caught.length && plural(caught.length, "DJ"),
    editedLabel(updatedAt),
  ]
    .filter(Boolean)
    .join(" · ");
}

function editedLabel(updatedAt: string) {
  const ago = formatTimeAgo(updatedAt);
  if (ago === "now") return "edited just now";
  return /^\d+[mhdw]$/.test(ago) ? `edited ${ago} ago` : `edited ${ago}`;
}

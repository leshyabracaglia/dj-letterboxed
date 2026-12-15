import type { ReactNode } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Card, HEADLINE_FONT, PromptCard, Text } from "./ui";

import { track } from "@/lib/analytics";
import { ApiError, errorMessage, unwrap, useApi } from "@/lib/api/client";
import { queryKeys } from "@/lib/api/queryKeys";
import type { SoundResponse } from "@/lib/api/types";
import { colors } from "@/lib/colors";
import { confirmDestructive, showAlert } from "@/lib/dialog";
import { success } from "@/lib/haptics";
import { pluralWord } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

/** Someone's sound on their profile: a headline and a few sentences on their
 * taste that Claude wrote from their nights and track posts, when they asked
 * for it. On your own profile it's also where you make, remake or remove it
 * (or see how many more nights it needs); on anyone else's it shows only once
 * they've made one. */
export function SoundCard({ username, mine }: { username: string | undefined; mine: boolean }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const key = queryKeys.users.sound(username ?? "");
  const { data } = useQuery({
    queryKey: key,
    queryFn: username
      ? () => unwrap(api.GET("/api/users/{username}/sound", { params: { path: { username } } }))
      : skipToken,
    // Being written: ask again until it's done.
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 3000 : false),
  });

  const make = useMutation({
    mutationFn: () => unwrap(api.POST("/api/users/me/sound")),
    onSuccess: (res) => {
      track("sound_requested", { remake: !!data?.sound });
      success();
      queryClient.setQueryData<SoundResponse>(key, res);
    },
    onError: (err) => {
      showAlert(
        err instanceof ApiError && err.code === "TOO_SOON" ? "Not yet" : "Couldn't write it",
        errorMessage(err, "Try again in a bit."),
      );
    },
  });
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/users/me/sound")),
    onSuccess: () => {
      track("sound_removed");
      queryClient.setQueryData<SoundResponse>(key, (old) => old && { ...old, status: "none", sound: null });
    },
    onError: () => showAlert("Couldn't remove it", "Try again in a bit."),
  });
  const confirmRemove = async () => {
    const confirmed = await confirmDestructive({
      title: "Remove your sound",
      message: "It comes off your profile. You can make a new one later.",
      confirmLabel: "Remove",
    });
    if (confirmed) remove.mutate();
  };

  if (!data) return null;
  const { sound, status } = data;
  const pending = status === "pending" || make.isPending;

  // Someone else's: only once they've made one.
  if (!mine) {
    return sound ? <SoundPaper label={`@${username}'s sound`} sound={sound} /> : null;
  }

  if (pending && !sound) {
    return (
      <Card tint="primary" className="flex-row items-center gap-3">
        <ActivityIndicator color={colors.paper} />
        <Text variant="display" className="flex-1 text-lg text-paper">
          Reading your nights and writing up your sound…
        </Text>
      </Card>
    );
  }

  if (!sound) {
    if (!data.enabled) return null;
    if (data.nightsNeeded > 0) {
      // Not enough nights yet: a way to the log tab to get there.
      return (
        <PromptCard
          icon="musical-notes-outline"
          title={`Log ${data.nightsNeeded} more ${pluralWord(data.nightsNeeded, "night")} to unlock your sound`}
          message="AI sums up your taste from your nights, for your profile."
          onPress={() => router.push(ROUTES.REVIEW)}
        />
      );
    }
    return (
      <PromptCard
        icon="musical-notes"
        title={status === "failed" ? "Couldn't write your sound. Try again?" : "What's your sound?"}
        message="AI reads your nights and track posts and sums up your taste, for your profile."
        onPress={() => make.mutate()}
        disabled={make.isPending}
      />
    );
  }

  const canRemake = data.enabled && (!data.remakeAfter || new Date(data.remakeAfter) <= new Date());
  return (
    <SoundPaper label="Your sound" sound={sound} faded={pending}>
      <View className="mt-3 flex-row items-center gap-4">
        {pending ? (
          <Text variant="label" size="sm" className="text-paper/70">
            Rewriting it…
          </Text>
        ) : (
          canRemake && <SoundAction label="Write it again" onPress={() => make.mutate()} />
        )}
        <SoundAction label="Remove" onPress={() => void confirmRemove()} disabled={remove.isPending || pending} />
      </View>
    </SoundPaper>
  );
}

function SoundPaper({
  label,
  sound,
  faded = false,
  children,
}: {
  label: string;
  sound: NonNullable<SoundResponse["sound"]>;
  faded?: boolean;
  children?: ReactNode;
}) {
  return (
    <Card tint="primary">
      <View className={faded ? "opacity-60" : undefined}>
        <View className="flex-row items-center justify-between gap-2">
          <Text variant="label" size="sm" className="text-paper/80">
            {label}
          </Text>
          <Text variant="label" size="xs" className="text-paper/60">
            Written by AI
          </Text>
        </View>
        {/* Anton, as the big titles are; never a tight line height. */}
        <Text className="mt-2 text-3xl uppercase text-paper" style={{ fontFamily: HEADLINE_FONT }}>
          {sound.headline}
        </Text>
        <Text className="mt-1 text-base leading-6 text-paper">{sound.body}</Text>
      </View>
      {children}
    </Card>
  );
}

function SoundAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      className="active:opacity-70"
    >
      <Text variant="display" className="text-base text-paper underline">
        {label}
      </Text>
    </Pressable>
  );
}

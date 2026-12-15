import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { usePromptSignIn } from "./SignInPromptModal";
import { CLEAR_CONTROL, Icon, type IconName, Sheet, Text } from "./ui";
import { track } from "@/lib/analytics";
import { useApi, unwrap } from "@/lib/api/client";
import { useBlockedUsers, useSetBlocked } from "@/lib/api/hooks";
import type { CreateReportInput, ReportReason, User } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";
import { colors } from "@/lib/colors";

type ReportTarget =
  { reviewId: string } | { commentId: string } | { trackId: string } | { trackPostId: string } | { userId: string };

// What kind of thing was reported, for analytics (never its id).
function reportTargetKind(target: ReportTarget) {
  if ("reviewId" in target) return "review";
  if ("commentId" in target) return "comment";
  if ("trackId" in target) return "track";
  if ("trackPostId" in target) return "track_post";
  return "user";
}

const REPORT_REASONS: { reason: ReportReason; label: string }[] = [
  { reason: "spam", label: "Spam" },
  { reason: "harassment", label: "Harassment or bullying" },
  { reason: "hate", label: "Hate speech" },
  { reason: "sexual", label: "Sexual content" },
  { reason: "violence", label: "Violence or threats" },
  { reason: "other", label: "Something else" },
];

function Row({
  icon,
  title,
  pending = false,
  onPress,
}: {
  icon: IconName;
  title: string;
  pending?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={pending}
      className="flex-row items-center gap-3 border-b border-white/10 px-4 py-3 active:bg-zine-purple/20"
    >
      <View className="w-8 items-center">
        {pending ? (
          <ActivityIndicator size="small" color={colors.paper} />
        ) : (
          <Icon name={icon} size={20} className="text-paper/80" />
        )}
      </View>
      <Text className="flex-1 text-paper">{title}</Text>
    </Pressable>
  );
}

const MODERATION_STEPS = {
  MENU: "menu",
  REASONS: "reasons",
  REPORTED: "reported",
  BLOCKED: "blocked",
};

type ModerationStep = (typeof MODERATION_STEPS)[keyof typeof MODERATION_STEPS];

/** Report something `user` posted (or `user` themself) and block or unblock
 * them, as a bottom sheet: the App Store's moderation requirement for apps
 * with user posts. */
function ModerationSheet({ user, target, onClose }: { user: User; target: ReportTarget; onClose: () => void }) {
  const api = useApi();
  const [moderationStep, setModerationStep] = useState<ModerationStep>(MODERATION_STEPS.MENU);
  const { data: blocked } = useBlockedUsers();
  const isBlocked = !!blocked?.some((u) => u.id === user.id);
  const setBlocked = useSetBlocked(user.id);
  const report = useMutation({
    mutationFn: (reason: ReportReason) =>
      unwrap(api.POST("/api/reports", { body: { ...target, reason } satisfies CreateReportInput })),
    onSuccess: (_, reason) => {
      track("report_sent", { reason, target: reportTargetKind(target) });
      setModerationStep(MODERATION_STEPS.REPORTED);
    },
  });

  const block = () =>
    setBlocked.mutate(true, {
      onSuccess: () => {
        track("user_blocked");
        setModerationStep(MODERATION_STEPS.BLOCKED);
      },
    });
  const blockRow = !isBlocked && (
    <Row icon="ban-outline" title={`Block @${user.username}`} pending={setBlocked.isPending} onPress={block} />
  );
  const error = report.error ?? setBlocked.error;

  return (
    <Sheet
      title={moderationStep === MODERATION_STEPS.REASONS ? "Why report this?" : `@${user.username}`}
      onClose={onClose}
    >
      {moderationStep === MODERATION_STEPS.MENU && (
        <>
          <Row icon="flag-outline" title="Report" onPress={() => setModerationStep(MODERATION_STEPS.REASONS)} />
          {isBlocked ? (
            <Row
              icon="checkmark-circle-outline"
              title={`Unblock @${user.username}`}
              pending={setBlocked.isPending}
              onPress={() => setBlocked.mutate(false, { onSuccess: onClose })}
            />
          ) : (
            blockRow
          )}
        </>
      )}
      {moderationStep === MODERATION_STEPS.REASONS &&
        REPORT_REASONS.map(({ reason, label }) => (
          <Row
            key={reason}
            icon="flag-outline"
            title={label}
            pending={report.isPending && report.variables === reason}
            onPress={() => report.mutate(reason)}
          />
        ))}
      {moderationStep === MODERATION_STEPS.REPORTED && (
        <>
          <Text className="px-4 pb-3 text-paper/80">
            Thanks for letting us know. We review every report within 24 hours.
          </Text>
          {blockRow}
        </>
      )}
      {moderationStep === MODERATION_STEPS.BLOCKED && (
        <Text className="px-4 pb-3 text-paper/80">
          You&apos;ve blocked @{user.username}. You won&apos;t see each other&apos;s reviews or comments, and they
          can&apos;t follow you or interact with your reviews.
        </Text>
      )}
      {!!error && (
        <Text className="px-4 pt-2 text-sm text-danger-dark">
          {error.message ?? "Something went wrong. Try again."}
        </Text>
      )}
    </Sheet>
  );
}

/** Opens the report/block sheet: an ellipsis icon, or with `label` a text
 * button. Signed-out users get the sign-in prompt instead. */
// `boxed` draws the ⋯ in a square outline the height of a follow button, to
// sit beside one (a profile's header).
export function ModerationButton({
  user,
  target,
  label,
  boxed = false,
}: {
  user: User;
  target: ReportTarget;
  label?: string;
  boxed?: boolean;
}) {
  const { isSignedIn } = useCurrentUser();
  const promptSignIn = usePromptSignIn();
  const [isOpen, setIsOpen] = useState(false);

  const onPress = () => (isSignedIn ? setIsOpen(true) : promptSignIn({ trigger: "report" }));

  return (
    <>
      {label ? (
        <Pressable onPress={onPress} className="flex-row items-center gap-1.5 self-center px-3 py-2 active:opacity-70">
          <Icon name="flag-outline" size={16} className="text-paper/60" />
          <Text variant="display" className="text-lg text-paper/60">
            {label}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          onPress={onPress}
          hitSlop={10}
          accessibilityLabel="Report or block"
          className={
            boxed
              ? `h-9 w-9 items-center justify-center border-2 active:opacity-70 ${CLEAR_CONTROL}`
              : "p-1 active:opacity-70"
          }
        >
          <Icon name="ellipsis-horizontal" size={18} className={boxed ? "text-paper" : "text-paper/60"} />
        </Pressable>
      )}
      {isOpen && <ModerationSheet user={user} target={target} onClose={() => setIsOpen(false)} />}
    </>
  );
}

import { useUser } from "@clerk/expo";
import { router, Stack, usePreventRemove } from "expo-router";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Image, Pressable, Switch, View } from "react-native";

import {
  Button,
  Card,
  FitText,
  FormMessage,
  Icon,
  type IconName,
  KeyboardScrollView,
  Page,
  SectionTitle,
  Text,
  TextField,
  usePageContentStyle,
} from "@/components/ui";
import { UsernameStatus } from "@/components/auth/passport";
import { errorMessage } from "@/lib/api/client";
import { useSettings, useUpdateSettings, useUsernameCheck } from "@/lib/api/hooks";
import type { User } from "@/lib/api/types";
import { useCurrentUser, useUpdateProfile } from "@/lib/auth";
import { pickAndUploadAvatar } from "@/lib/avatarUpload";
import { clerkErrorMessage } from "@/lib/clerk";
import { confirmDestructive, showAlert } from "@/lib/dialog";
import { useSignOut } from "@/lib/push";
import { colors } from "@/lib/colors";
import { ROUTES } from "@/lib/routes";

const USERNAME_RE = /^[a-z0-9_]{3,32}$/;

// What going back looks like to the navigator: the header's back button,
// the swipe, Android's back button.
const BACK_ACTIONS = new Set(["GO_BACK", "POP", "POP_TO", "POP_TO_TOP"]);

// The profile photo's size, as on the profile.
const PHOTO_SIZE = 88;

// A titled panel for one group of settings.
function Section({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <View className="gap-3">
      <SectionTitle>{title}</SectionTitle>
      <Card className={`gap-4 ${className}`}>{children}</Card>
    </View>
  );
}

// Small pixel-type label above a field.
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-1.5">
      <Text variant="display" className="text-base text-paper/60">
        {label}
      </Text>
      {children}
    </View>
  );
}

// The solid action at the bottom of a panel.
function SaveButton({ label, disabled, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Button disabled={disabled} onPress={onPress} className="w-full rounded-none py-3">
      <Text variant="display" className="text-2xl text-paper">
        {label}
      </Text>
    </Button>
  );
}

// A hairline between rows in a panel.
function Rule() {
  return <View className="h-px bg-white/10" />;
}

// One tappable line in a list of links: icon, label, chevron.
function LinkRow({
  icon,
  label,
  onPress,
  danger,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const color = danger ? "text-danger-dark" : "text-paper";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      className={`flex-row items-center gap-3 py-3.5 active:opacity-70 ${disabled ? "opacity-50" : ""}`}
    >
      <Icon name={icon} size={20} className={danger ? color : "text-paper/70"} />
      <Text className={`flex-1 text-base ${color}`}>{label}</Text>
      {!danger && <Icon name="chevron-forward" size={16} className="text-paper/40" />}
    </Pressable>
  );
}

function EditProfile() {
  const { me } = useCurrentUser();
  return me ? <EditProfileForm key={me.id} me={me} /> : null;
}

// Starts from the saved profile, and takes back what the server saved (the
// username lowercased, the bio trimmed) after each save.
function EditProfileForm({ me }: { me: User }) {
  const { user: clerkUser } = useUser();

  const [username, setUsername] = useState(me.username);
  const [bio, setBio] = useState(me.bio ?? "");
  const [city, setCity] = useState(me.city ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(me.avatarUrl ?? null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const displayUsername = username.trim().toLowerCase();
  const usernameValid = USERNAME_RE.test(displayUsername);
  // Only a new username needs checking: the one you have is yours.
  const usernameChanged = displayUsername !== me.username;
  const { result: usernameCheck, free: usernameFree } = useUsernameCheck(
    usernameValid && usernameChanged ? displayUsername : "",
  );
  const canSaveUsername = usernameValid && (!usernameChanged || usernameFree);

  // Edits not saved yet (the photo saves on its own). Going back asks before
  // throwing them away; leaving any other way (signing out, deleting the
  // account) just goes.
  const dirty = usernameChanged || bio.trim() !== (me.bio ?? "") || city.trim() !== (me.city ?? "");
  const [discarding, setDiscarding] = useState(false);
  usePreventRemove(dirty && !discarding, ({ data, repeat }) => {
    if (!BACK_ACTIONS.has(data.action.type)) {
      setDiscarding(true);
      repeat();
      return;
    }
    void confirmDestructive({
      title: "Discard changes",
      message: "Your profile changes haven't been saved.",
      confirmLabel: "Discard",
    }).then((discard) => {
      if (!discard) return;
      setDiscarding(true);
      repeat();
    });
  });

  // The photo saves as soon as it's uploaded, without waiting for Save.
  const savePhoto = useUpdateProfile({ onError: setError });

  const onPickPhoto = async () => {
    setError(null);
    if (!clerkUser) {
      setError("Could not change your photo right now. Try again in a moment.");
      return;
    }
    setIsUploadingPhoto(true);
    try {
      const url = await pickAndUploadAvatar(clerkUser);
      if (url) {
        setAvatarUrl(url);
        savePhoto.mutate({ avatarUrl: url });
      }
    } catch {
      setError("Could not upload that photo. Try a different one.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const save = useUpdateProfile({
    onSuccess: (saved) => {
      setUsername(saved.username);
      setBio(saved.bio ?? "");
      setCity(saved.city ?? "");
      setSuccess(true);
    },
    onError: setError,
  });

  const onSave = () => {
    setError(null);
    setSuccess(false);
    if (!usernameValid) {
      setError("Username must be 3-32 characters: lowercase letters, numbers, underscores.");
      return;
    }
    if (!canSaveUsername) return;
    save.mutate({
      username: displayUsername,
      bio: bio.trim(),
      city: city.trim(),
      avatarUrl: avatarUrl ?? undefined,
    });
  };

  const joined = new Date(me.createdAt)
    .toLocaleDateString(undefined, { month: "short", year: "numeric" })
    .toUpperCase();

  // The top of the profile as it will look (ProfileHeader), updating as you
  // type in the fields under it.
  return (
    <View className="gap-3">
      <SectionTitle>Profile</SectionTitle>
      <View className="flex-row items-center gap-4">
        <Pressable
          onPress={onPickPhoto}
          disabled={isUploadingPhoto}
          accessibilityRole="button"
          accessibilityLabel="Change photo"
          className="active:opacity-80"
        >
          <View className="border-4 border-paper bg-zine-panel shadow-lg shadow-black/50">
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={{ width: PHOTO_SIZE, height: PHOTO_SIZE }} resizeMode="cover" />
            ) : (
              <View className="items-center justify-center" style={{ width: PHOTO_SIZE, height: PHOTO_SIZE }}>
                <Text variant="display" className="text-5xl text-paper/70">
                  {displayUsername.slice(0, 1) || "?"}
                </Text>
              </View>
            )}
          </View>
          <View className="absolute -bottom-2 -right-2 h-8 w-8 items-center justify-center rounded-full border-2 border-paper bg-zine-purple">
            {isUploadingPhoto ? (
              <ActivityIndicator size="small" color={colors.paper} />
            ) : (
              <Icon name="camera-outline" size={15} className="text-paper" />
            )}
          </View>
        </Pressable>
        <View className="flex-1 items-start gap-1.5">
          <View className="max-w-full bg-zine-purple px-2.5 py-1">
            <FitText fontSize={32} numberOfLines={1} className="uppercase text-paper">
              {`@${displayUsername || "username"}`}
            </FitText>
          </View>
          <Text className="text-xs uppercase tracking-widest text-paper/70">
            {[city.trim(), `Joined ${joined}`].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </View>
      <View className="mt-2" />
      <Field label="Username">
        <TextField
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="username"
          value={username}
          onChangeText={setUsername}
        />
        {usernameChanged && (
          <UsernameStatus
            username={displayUsername}
            typed={!!username.length}
            valid={usernameValid}
            result={usernameCheck}
          />
        )}
      </Field>
      <Field label="City">
        <TextField icon="location-outline" placeholder="Where you're based" value={city} onChangeText={setCity} />
      </Field>
      <Field label="Bio">
        <TextField
          placeholder="What you're into"
          value={bio}
          onChangeText={setBio}
          multiline
          numberOfLines={3}
          className="min-h-20"
        />
      </Field>
      <FormMessage>{error}</FormMessage>
      <FormMessage tone="success">{success && !dirty && "Profile updated."}</FormMessage>
      {dirty && <Text className="text-xs uppercase tracking-widest text-paper/60">Unsaved changes</Text>}
      <View className="mt-1" />
      <SaveButton
        label={save.isPending ? "Saving..." : "Save profile"}
        disabled={save.isPending || !dirty || !canSaveUsername}
        onPress={onSave}
      />
    </View>
  );
}

// Notifications about activity on your own account (follows, likes,
// comments, tags) are controlled from the phone's settings; the
// reminders (the re-engagement push and the Sunday weekend one) are optional
// on top of those, so they get their own switch.
function NotificationSettings() {
  const [error, setError] = useState<string | null>(null);

  const settings = useSettings();
  const update = useUpdateSettings();

  const reengagePush = update.isPending ? !!update.variables.reengagePush : (settings.data?.reengagePush ?? true);

  return (
    <Section title="Notifications">
      <View className="flex-row items-center gap-4">
        <View className="flex-1">
          <Text className="text-base text-paper">Reminders</Text>
          <Text className="text-sm text-muted">
            A heads-up when people you follow log nights and you haven&apos;t opened Beatboxd in a couple of days, and a
            nudge on Sunday afternoon to log the weekend if you haven&apos;t yet.
          </Text>
        </View>
        <Switch
          value={reengagePush}
          onValueChange={(value) => {
            setError(null);
            update.mutate(
              { reengagePush: value },
              { onError: (err) => setError(errorMessage(err, "Could not save that setting.")) },
            );
          }}
          disabled={!settings.data || update.isPending}
          trackColor={{ false: colors.muted, true: colors.primary }}
          accessibilityLabel="Reminders when people I follow log nights and to log my weekend"
        />
      </View>
      <Rule />
      <View className="flex-row items-start gap-2">
        <Icon name="notifications-outline" size={16} className="mt-0.5 text-muted" />
        <Text className="flex-1 text-xs text-muted">
          Follows, likes, comments and tags are on or off in your phone&apos;s notification settings.
        </Text>
      </View>
      <FormMessage>{error ?? (settings.isError && "Could not load your settings.")}</FormMessage>
    </Section>
  );
}

function AccountSettings() {
  const { user } = useUser();
  const signOut = useSignOut();
  // Accounts created via a social provider have no password yet, so there's
  // no current one to confirm — Clerk lets them set one directly.
  const hasPassword = user?.passwordEnabled ?? true;

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordPending, setPasswordPending] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  // The password fields stay folded away until asked for.
  const [editingPassword, setEditingPassword] = useState(false);

  const onChangePassword = async () => {
    setPasswordError(null);
    setPasswordSuccess(false);
    if (!newPassword) {
      setPasswordError("Enter a new password");
      return;
    }
    if (hasPassword && !currentPassword) {
      setPasswordError("Enter your current password");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords don't match");
      return;
    }
    setPasswordPending(true);
    try {
      await user?.updatePassword({
        ...(hasPassword ? { currentPassword } : {}),
        newPassword,
        signOutOfOtherSessions: true,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(true);
      setEditingPassword(false);
    } catch (err) {
      setPasswordError(clerkErrorMessage(err, "Could not update your password"));
    } finally {
      setPasswordPending(false);
    }
  };

  // Resetting goes through Clerk's sign-in flow, which needs a signed-out
  // client, so sign out first and hand the email over to prefill the form.
  const onForgotPassword = async () => {
    const email = user?.primaryEmailAddress?.emailAddress;
    await signOut();
    router.replace(ROUTES.FORGOT_PASSWORD(email ? { email } : undefined));
  };

  const deleteAccount = async () => {
    setDeletePending(true);
    try {
      await user?.delete();
      router.replace(ROUTES.SIGN_IN);
    } catch (err) {
      showAlert("Could not delete account", clerkErrorMessage(err, "Please try again."));
      setDeletePending(false);
    }
  };

  const onDeletePress = async () => {
    const confirmed = await confirmDestructive({
      title: "Delete account",
      message: "This permanently deletes your account and all your reviews. This can't be undone.",
    });
    if (confirmed) deleteAccount();
  };

  return (
    <>
      <Section title="Password">
        {editingPassword ? (
          <>
            {hasPassword && (
              <Field label="Current password">
                <TextField
                  secureTextEntry
                  autoComplete="current-password"
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                />
              </Field>
            )}
            <Field label="New password">
              <TextField
                secureTextEntry
                autoComplete="new-password"
                value={newPassword}
                onChangeText={setNewPassword}
              />
            </Field>
            <Field label="Confirm new password">
              <TextField
                secureTextEntry
                autoComplete="new-password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            </Field>
            <FormMessage>{passwordError}</FormMessage>
            <SaveButton
              label={passwordPending ? "Saving..." : hasPassword ? "Update password" : "Set password"}
              disabled={passwordPending}
              onPress={onChangePassword}
            />
            <View className="flex-row justify-center gap-6">
              {hasPassword && (
                <Pressable onPress={onForgotPassword} hitSlop={8}>
                  <Text className="text-sm text-primary-dark underline">Forgot it?</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  setEditingPassword(false);
                  setPasswordError(null);
                }}
                hitSlop={8}
              >
                <Text className="text-sm text-primary-dark underline">Cancel</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <FormMessage tone="success">
              {passwordSuccess && "Password updated. Other devices have been signed out."}
            </FormMessage>
            <Pressable
              onPress={() => {
                setPasswordSuccess(false);
                setEditingPassword(true);
              }}
              accessibilityRole="button"
              className="flex-row items-center gap-3 active:opacity-70"
            >
              <Text className="flex-1 text-base text-paper">{hasPassword ? "Change password" : "Set a password"}</Text>
              <Icon name="chevron-forward" size={16} className="text-paper/40" />
            </Pressable>
          </>
        )}
      </Section>

      {/* The rows bring their own padding, so the panel needs little. */}
      <Section title="About" className="py-1">
        <View>
          <LinkRow icon="headset-outline" label="Help & support" onPress={() => router.push(ROUTES.SUPPORT)} />
          <Rule />
          <LinkRow icon="document-text-outline" label="Privacy policy" onPress={() => router.push(ROUTES.PRIVACY)} />
          <Rule />
          <LinkRow icon="document-text-outline" label="Terms" onPress={() => router.push(ROUTES.TERMS)} />
        </View>
      </Section>

      <View className="gap-3">
        <Pressable
          onPress={async () => {
            await signOut();
            router.replace(ROUTES.SIGN_IN);
          }}
          className="items-center border-2 border-paper/60 py-3 active:opacity-80"
        >
          <Text variant="display" className="text-2xl text-paper">
            Sign out
          </Text>
        </Pressable>
        <View className="items-center">
          <LinkRow
            icon="trash-outline"
            label={deletePending ? "Deleting..." : "Delete account"}
            onPress={onDeletePress}
            disabled={deletePending}
            danger
          />
        </View>
      </View>
    </>
  );
}

export default function SettingsScreen() {
  const contentStyle = usePageContentStyle("roomy");

  return (
    <Page underHeader>
      <Stack.Screen options={{ title: "Settings" }} />
      <KeyboardScrollView contentContainerStyle={contentStyle}>
        <View className="gap-10">
          <EditProfile />
          <NotificationSettings />
          <AccountSettings />
        </View>
      </KeyboardScrollView>
    </Page>
  );
}

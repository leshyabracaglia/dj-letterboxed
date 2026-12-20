import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  Avatar,
  Icon,
  SearchDropdown,
  SearchDropdownMessage,
  SearchDropdownRow,
  SearchDropdownSkeleton,
  TextField,
} from "@/components/ui";
import { useUserSearch } from "@/lib/api/hooks";
import type { User } from "@/lib/api/types";
import { useCurrentUser } from "@/lib/auth";

// Usernames are short; one letter matches half the app.
const MIN_QUERY_LENGTH = 2;

/** Search for someone on Front Left by name or username and pick them from a
 * dropdown. Never offers you yourself, or anyone in `excludeIds` (people
 * already picked). Clears itself after each pick so the next can be typed
 * straight away; `onClose` adds a ✕ that puts it away. */
export function FriendSearchField({
  onPick,
  excludeIds = [],
  onClose,
  autoFocus = false,
  placeholder = "Search by name or username",
  className = "",
}: {
  onPick: (user: User) => void;
  excludeIds?: readonly string[];
  onClose?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const { me } = useCurrentUser();
  const [query, setQuery] = useState("");
  const trimmed = query.trim();
  const searching = trimmed.length >= MIN_QUERY_LENGTH;

  const { data: results, isFetching, isPlaceholderData } = useUserSearch(trimmed, { minLength: MIN_QUERY_LENGTH });

  const excluded = new Set(excludeIds);
  const matches = (results ?? []).filter((user) => !excluded.has(user.id) && user.id !== me?.id);
  // Previous results stay up while the next search loads; a skeleton only
  // when there's nothing to show yet, and "no one" only once it's settled.
  const loading = isFetching && (!matches.length || isPlaceholderData);
  const showSkeleton = loading && !matches.length;
  const showNoResults = !isFetching && !matches.length;

  const pick = (user: User) => {
    onPick(user);
    setQuery("");
  };

  const trailing = query.length ? (
    <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear search">
      <Icon name="close" size={16} className="text-paper/60" />
    </Pressable>
  ) : onClose ? (
    <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Stop searching">
      <Icon name="close" size={16} className="text-paper/60" />
    </Pressable>
  ) : undefined;

  return (
    <View className={className}>
      <TextField
        icon="search"
        trailing={trailing}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        // Enter takes the top match, so a known username is type-and-go.
        onSubmitEditing={() => matches[0] && pick(matches[0])}
      />
      {searching && (
        <SearchDropdown>
          {showSkeleton && <SearchDropdownSkeleton />}
          {showNoResults && <SearchDropdownMessage>No one called &ldquo;{trimmed}&rdquo; yet.</SearchDropdownMessage>}
          {matches.map((user) => (
            <SearchDropdownRow
              key={user.id}
              onPress={() => pick(user)}
              accessibilityLabel={`Pick @${user.username}`}
              leading={<Avatar uri={user.avatarUrl} name={user.username} size={36} />}
              title={user.displayName || `@${user.username}`}
              subtitle={user.displayName ? `@${user.username}` : (user.city ?? undefined)}
              trailing={
                <View className="h-7 w-7 items-center justify-center bg-primary">
                  <Icon name="add" size={14} className="text-paper" />
                </View>
              }
            />
          ))}
        </SearchDropdown>
      )}
    </View>
  );
}

import { useState } from "react";
import { Pressable, View } from "react-native";

import { FriendSearchField } from "@/components/FriendSearchField";
import { Avatar, DashedButton, Icon, Text } from "@/components/ui";
import type { User } from "@/lib/api/types";

function TaggedUserChip({
  taggedUser,
  onRemoveTaggedUser,
}: {
  taggedUser: User;
  onRemoveTaggedUser: (userId: string) => void;
}) {
  return (
    <Pressable
      onPress={() => onRemoveTaggedUser(taggedUser.id)}
      accessibilityLabel={`Untag @${taggedUser.username}`}
      className="flex-row items-center gap-1.5 bg-zine-purple px-2 py-1 active:opacity-80"
    >
      <Avatar uri={taggedUser.avatarUrl} name={taggedUser.username} size={18} />
      <Text variant="display" className="text-base leading-5 text-paper">
        @{taggedUser.username}
      </Text>
      <Icon name="close" size={14} className="text-paper" />
    </Pressable>
  );
}

/** Friends tagged as being at a night out, as removable chips, plus a
 * friend search to tag more. */
export function TagFriendsPicker({
  taggedUsers,
  onAdd,
  onRemoveTaggedUser,
  startTyping = false,
}: {
  taggedUsers: User[];
  onAdd: (user: User) => void;
  onRemoveTaggedUser: (userId: string) => void;
  startTyping?: boolean;
}) {
  const [typing, setTyping] = useState(startTyping);

  return (
    <View>
      {(!!taggedUsers.length || !typing) && (
        <View className="flex-row flex-wrap gap-2">
          {taggedUsers.map((taggedUser) => (
            <TaggedUserChip key={taggedUser.id} taggedUser={taggedUser} onRemoveTaggedUser={onRemoveTaggedUser} />
          ))}
          {!typing && <DashedButton label="Tag a friend" onPress={() => setTyping(true)} />}
        </View>
      )}
      {typing && (
        <FriendSearchField
          autoFocus
          onPick={onAdd}
          excludeIds={taggedUsers.map((u) => u.id)}
          onClose={() => setTyping(false)}
          className={taggedUsers.length ? "mt-2" : ""}
        />
      )}
    </View>
  );
}

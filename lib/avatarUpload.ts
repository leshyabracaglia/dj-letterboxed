import * as ImagePicker from "expo-image-picker";

type AvatarUploadableUser = {
  setProfileImage: (params: { file: Blob }) => Promise<{ publicUrl: string | null }>;
};

/** Picks an image from the library and uploads it via Clerk's hosted avatar
 * storage (avatar_url then syncs to our DB through the existing Clerk
 * webhook). Returns the resulting image URL, or null if the user cancelled.
 *
 * Opens the picker straight away, with no permission request first: the
 * system picker needs no library access (iOS 11+, Android's photo picker),
 * and a phone's browser only opens it straight from the tap - awaiting
 * anything first makes it silently do nothing. */
export async function pickAndUploadAvatar(user: AvatarUploadableUser): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  if (result.canceled || !result.assets?.length) return null;

  const response = await fetch(result.assets[0].uri);
  const blob = await response.blob();
  const image = await user.setProfileImage({ file: blob });
  return image.publicUrl;
}

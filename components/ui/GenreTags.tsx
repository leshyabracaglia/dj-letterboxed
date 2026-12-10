import { View } from "react-native";
import { Text } from "./Text";

/** An outlined, uppercase pixel-type label — the tag/genre chip on the zine
 * cards. */
// An outlined tag in small printed type. `light` is for one on light paper.
export function Chip({ label, light = false, className = "" }: { label: string; light?: boolean; className?: string }) {
  return (
    <View className={`border px-2 py-1 border-primary ${className}`}>
      <Text variant="label" className={`text-[11px] leading-4 ${light ? "text-ink" : "text-paper"}`}>
        {label}
      </Text>
    </View>
  );
}

export function GenreTags({ genres, limit }: { genres: string[]; limit?: number }) {
  if (!genres?.length) return null;
  const shown = limit ? genres.slice(0, limit) : genres;

  return (
    <View className="flex-row flex-wrap gap-1.5">
      {shown.map((genre) => (
        <Chip key={genre} label={genre} />
      ))}
    </View>
  );
}

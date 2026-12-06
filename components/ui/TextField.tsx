import { useState } from "react";
import { TextInput, View, type TextInputProps } from "react-native";

import { Icon, type IconName } from "./Icon";
import { isWeb } from "@/lib/platform";

/** Placeholder color for text inputs on the wall (paper at 60%). */
const PLACEHOLDER_COLOR = "rgba(246,246,249,0.6)";

/** The input box: see-through paper so the wall shows through it, with a
 * violet border while focused. Shared with the log screen's raw inputs. */
export const FIELD_CLASS =
  "rounded-lg border-2 border-paper/15 bg-paper/[0.07] px-4 py-3 text-paper placeholder:text-paper/60 focus:border-accent focus:bg-paper/10";

// The input inside an icon frame draws no focus ring of its own on web: the
// frame shows focus.
const NO_WEB_OUTLINE = isWeb ? ({ outlineStyle: "none" } as object) : undefined;

/** The app's text input. `icon` puts an icon in front (search fields).
 * `className` adds layout (margins, width, min-h for multiline). */
export function TextField({
  className = "",
  icon,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & { className?: string; icon?: IconName }) {
  const [focused, setFocused] = useState(false);
  // A line height on a single-line input pushes its text down on iOS and
  // clips descenders (g, p, y), so only multiline inputs get text-base's.
  const size = props.multiline ? "text-base" : "text-[16px]";

  if (!icon) {
    return (
      <TextInput
        placeholderTextColor={PLACEHOLDER_COLOR}
        onFocus={onFocus}
        onBlur={onBlur}
        {...props}
        className={`${FIELD_CLASS} ${size} ${className}`}
      />
    );
  }

  return (
    <View
      className={`flex-row items-center gap-2.5 rounded-lg border-2 px-3.5 ${focused ? "border-accent bg-paper/10" : "border-paper/15 bg-paper/[0.07]"} ${className}`}
    >
      <Icon name={icon} size={18} className="text-paper/70" />
      <TextInput
        placeholderTextColor={PLACEHOLDER_COLOR}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        {...props}
        className={`flex-1 py-3 ${size} text-paper`}
        style={[NO_WEB_OUTLINE, props.style]}
      />
    </View>
  );
}

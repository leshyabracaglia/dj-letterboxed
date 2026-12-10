import { type ReactNode, useState } from "react";
import { TextInput, View, type TextInputProps } from "react-native";

import { Icon, type IconName } from "./Icon";
import { isIos, isWeb } from "@/lib/platform";

/** Placeholder color for text inputs on the wall (paper at 60%). */
const PLACEHOLDER_COLOR = "rgba(246,246,249,0.6)";

/** A quiet control's surface, the same see-through paper as the inputs
 * (with `border-2`): a Following button, a ⋯ menu. Corners are square, as
 * everywhere in the app; only things that are circles (avatars, stamps) are
 * round. */
export const CLEAR_CONTROL = "border-paper/15 bg-paper/[0.07]";

/** The input box: see-through paper so the wall shows through it, with a
 * violet border while focused. Inputs don't go through Text, so each one
 * names the body font (`font-sans`, Roboto) itself, or it and its
 * placeholder fall back to the system font. */
const FIELD_FRAME =
  " border-2 border-paper/15 bg-paper/[0.07] px-4 font-sans text-paper placeholder:text-paper/60 focus:border-primary focus:bg-paper/10";

/** The box with room for any number of lines. Shared with the log screen's
 * raw inputs. */
export const FIELD_CLASS = `${FIELD_FRAME} py-2.5`;

// A single-line field is a fixed 40pt tall, the text centered in it. iOS
// centers the font's whole line box, descender space included, which sets
// the text visibly low, so it's lifted 1pt there (bottom padding insets the
// text rect it's centered in); Android pads the font unless told not to.
const SINGLE_LINE_HEIGHT = 36;
const IOS_TEXT_LIFT = 1;
const SINGLE_LINE_STYLE = {
  textAlignVertical: "center",
  includeFontPadding: false,
  paddingTop: 0,
  paddingBottom: isIos ? IOS_TEXT_LIFT * 2 : 0,
} as const;

// The input inside an icon frame draws no focus ring of its own on web: the
// frame shows focus.
const NO_WEB_OUTLINE = isWeb ? ({ outlineStyle: "none" } as object) : undefined;

/** The app's text input. `icon` puts an icon in front (search fields), and
 * `trailing` something after the text (a clear button), inside the same
 * frame. `className` adds layout (margins, width, min-h for multiline). */
export function TextField({
  className = "",
  icon,
  trailing,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & { className?: string; icon?: IconName; trailing?: ReactNode }) {
  const [focused, setFocused] = useState(false);
  // A line height on a single-line input pushes its text down on iOS and
  // clips descenders (g, p, y), so only multiline inputs get text-base's.
  const size = props.multiline ? "text-base" : "text-[16px]";

  if (!icon && !trailing) {
    const { multiline } = props;
    return (
      <TextInput
        placeholderTextColor={PLACEHOLDER_COLOR}
        onFocus={onFocus}
        onBlur={onBlur}
        {...props}
        className={`${multiline ? FIELD_CLASS : FIELD_FRAME} ${size} ${className}`}
        style={multiline ? props.style : [SINGLE_LINE_STYLE, { height: SINGLE_LINE_HEIGHT + 4 }, props.style]}
      />
    );
  }

  return (
    <View
      className={`flex-row items-center gap-2.5 border-2 px-3.5 ${focused ? "border-primary bg-paper/10" : "border-paper/15 bg-paper/[0.07]"} ${className}`}
    >
      {!!icon && <Icon name={icon} size={18} className="text-paper/70" />}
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
        className={`flex-1 font-sans ${size} text-paper`}
        style={[NO_WEB_OUTLINE, SINGLE_LINE_STYLE, { height: SINGLE_LINE_HEIGHT }, props.style]}
      />
      {trailing}
    </View>
  );
}

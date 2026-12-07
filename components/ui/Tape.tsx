import { View } from "react-native";

/** A strip of translucent masking tape holding a photo onto a card. Position
 * it with `style` (top/left/right…); it's absolutely positioned. */
export function Tape({
  rotate = -6,
  width = 80,
  style,
}: {
  rotate?: number;
  width?: number;
  style?: { top?: number; left?: number; right?: number; bottom?: number };
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        width,
        height: 22,
        backgroundColor: "rgba(235,232,226,0.38)",
        transform: [{ rotate: `${rotate}deg` }],
        zIndex: 2,
        ...style,
      }}
    />
  );
}

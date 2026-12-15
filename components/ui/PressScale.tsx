import { cssInterop } from "nativewind";
import type { ReactNode } from "react";
import { Pressable, type GestureResponderEvent, type PressableProps } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
cssInterop(AnimatedPressable, { className: "style" });

// Quick in, a little give on the way out: pressed paper, not a rubber ball.
const PRESS_IN = { damping: 30, stiffness: 600, mass: 0.6 };
const PRESS_OUT = { damping: 14, stiffness: 320, mass: 0.6 };

/** A Pressable that sinks a little under your finger and springs back: for
 * cards and big buttons, where a fade alone feels flat. `scaleTo` is how far
 * it sinks (0.97 by default; less for something wide like a whole card).
 * Off when the system's reduce-motion setting is on. */
export function PressScale({
  scaleTo = 0.97,
  className = "",
  onPressIn,
  onPressOut,
  children,
  ...props
}: Omit<PressableProps, "children"> & { scaleTo?: number; className?: string; children?: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <AnimatedPressable
      {...props}
      className={className}
      style={style}
      onPressIn={(e: GestureResponderEvent) => {
        if (!reduceMotion) scale.set(withSpring(scaleTo, PRESS_IN));
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        scale.set(withSpring(1, PRESS_OUT));
        onPressOut?.(e);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}

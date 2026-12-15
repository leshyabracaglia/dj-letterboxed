import type { ReactNode } from "react";
import { Pressable, type PressableProps } from "react-native";

/** A Pressable for cards and big buttons that fades a little under your
 * finger. It used to sink and spring back with a Reanimated scale, but an
 * animated `style` alongside NativeWind's `className` on the same component
 * lost the classes on native (rows stacked, borders and padding gone), so
 * it's a plain Pressable until that can be done without breaking layout. */
export function PressScale({
  className = "",
  children,
  ...props
}: Omit<PressableProps, "children"> & { className?: string; children?: ReactNode }) {
  return (
    <Pressable {...props} className={`active:opacity-80 ${className}`}>
      {children}
    </Pressable>
  );
}

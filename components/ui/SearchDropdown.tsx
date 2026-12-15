import { Children, Fragment, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { KEYBOARD_DISMISS_PROPS } from "./KeyboardScrollView";
import { Skeleton } from "./Skeleton";
import { Hairline } from "./ListSeparator";
import { Text } from "./Text";

/** Every result row is this tall, so a dropdown can stop at exactly
 * `maxRows` rows and scroll the rest. */
export const DROPDOWN_ROW_HEIGHT = 56;

/** Search results hanging just under a search field: a black panel with a
 * hairline edge, rows split by inset hairlines, scrolling past `maxRows`.
 * `footer` stays pinned under the scroll (a "Create …" action). It sits in
 * the layout rather than floating, so it's never clipped by a scroll view or
 * a sheet. */
export function SearchDropdown({
  children,
  footer,
  maxRows = 5,
  className = "",
}: {
  children: ReactNode;
  footer?: ReactNode;
  maxRows?: number;
  className?: string;
}) {
  const rows = Children.toArray(children);
  return (
    <View className={`mt-1.5 overflow-hidden border border-paper/15 bg-ink shadow-lg shadow-black/60 ${className}`}>
      {!!rows.length && (
        <ScrollView
          style={{ maxHeight: DROPDOWN_ROW_HEIGHT * maxRows + (maxRows - 1) }}
          nestedScrollEnabled
          {...KEYBOARD_DISMISS_PROPS}
        >
          {rows.map((row, index) => (
            <Fragment key={(row as { key?: string }).key ?? index}>
              {index > 0 && <Hairline className="mx-3" />}
              {row}
            </Fragment>
          ))}
        </ScrollView>
      )}
      {!!footer && <View className={rows.length ? "border-t border-paper/10" : ""}>{footer}</View>}
    </View>
  );
}

/** One pickable result: something round or square on the left (an avatar),
 * a display-type title, a small printed subtitle, and an optional hint on
 * the right of what tapping does. */
export function SearchDropdownRow({
  leading,
  title,
  subtitle,
  trailing,
  onPress,
  accessibilityLabel,
}: {
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={{ height: DROPDOWN_ROW_HEIGHT }}
      className="flex-row items-center gap-3 px-3 hover:bg-paper/[0.06] active:bg-primary/25"
    >
      {leading}
      <View className="flex-1">
        <Text numberOfLines={1} variant="display" className="text-lg leading-5 text-paper">
          {title}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={1} variant="label" size="sm" className="mt-0.5 text-paper/50">
            {subtitle}
          </Text>
        )}
      </View>
      {trailing}
    </Pressable>
  );
}

/** A row that's only words: no results, or a hint. */
export function SearchDropdownMessage({ children }: { children: ReactNode }) {
  return (
    <View style={{ height: DROPDOWN_ROW_HEIGHT }} className="justify-center px-3">
      <Text numberOfLines={2} className="text-sm text-paper/50">
        {children}
      </Text>
    </View>
  );
}

/** A placeholder row while the first results load. */
export function SearchDropdownSkeleton() {
  return (
    <View style={{ height: DROPDOWN_ROW_HEIGHT }} className="flex-row items-center gap-3 px-3">
      <Skeleton className="h-9 w-9" />
      <View>
        <Skeleton className="h-4 w-36" />
        <Skeleton className="mt-1.5 h-3 w-24" />
      </View>
    </View>
  );
}

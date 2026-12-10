import { type ReactNode, useEffect, useRef } from "react";
import { Pressable, TextInput, View, type TextInputInstance } from "react-native";

import { FIELD_CLASS, Icon, type IconName, Skeleton, Text } from "@/components/ui";
import { useDictation } from "@/lib/dictation";
import { isWeb } from "@/lib/platform";

// Small form and sheet pieces shared across the log screen.

export const INPUT_CLASS = FIELD_CLASS;

// Inputs drawn inside their own frame (search boxes, ruled paper) drop the
// browser's focus ring.
export const NO_WEB_OUTLINE = isWeb ? ({ outlineStyle: "none" } as object) : undefined;

// Small printed label above a field ("WHAT WAS IT LIKE"), mono like a
// stub's labels.
export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <Text variant="label" className="text-[11px] text-paper/60">
      {children}
    </Text>
  );
}

// A search box for the sheets: white rule, magnifier, focused on open.
export function SearchField({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
}) {
  // On web the modal's focus trap grabs focus as the sheet slides in, after
  // autoFocus has run; take it back once the slide has finished.
  const ref = useRef<TextInputInstance>(null);
  useEffect(() => {
    const timer = setTimeout(() => ref.current?.focus(), 350);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View className="mx-4 flex-row items-center gap-2 border-2 border-paper/80 bg-ink px-3">
      <Icon name="search" size={16} className="text-paper/70" />
      <TextInput
        ref={ref}
        autoFocus
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        autoCorrect={false}
        className="flex-1 py-3 font-sans text-paper placeholder:text-paper/40"
        style={NO_WEB_OUTLINE}
      />
    </View>
  );
}

// Multiline text on a ruled page: the lines sit behind the input at its line
// height.
const RULE_HEIGHT = 28;
export function LinedInput({
  value,
  onChangeText,
  placeholder,
  lines = 4,
  autoFocus,
  vocabulary,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  lines?: number;
  autoFocus?: boolean;
  /** Words dictation should expect, like the lineup's names. */
  vocabulary?: string[];
}) {
  const dictation = useDictation({ value, onChangeText, vocabulary });
  return (
    <View style={{ minHeight: RULE_HEIGHT * lines }}>
      {Array.from({ length: lines }, (_, i) => (
        <View
          key={i}
          pointerEvents="none"
          className="absolute left-0 right-0 border-b border-paper/15"
          style={{ top: RULE_HEIGHT * (i + 1) - 1 }}
        />
      ))}
      <TextInput
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        autoFocus={autoFocus}
        editable={!dictation.listening}
        multiline
        textAlignVertical="top"
        className={`p-0 font-sans text-base text-paper placeholder:text-paper/40 ${dictation.available ? "pr-10" : ""}`}
        style={[NO_WEB_OUTLINE, { lineHeight: RULE_HEIGHT, minHeight: RULE_HEIGHT * lines }]}
      />
      {dictation.available && (
        <Pressable
          onPress={dictation.toggle}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={dictation.listening ? "Stop dictating" : "Dictate"}
          className={`absolute right-0 top-0 h-8 w-8 items-center justify-center rounded-full active:opacity-70 ${
            dictation.listening ? "bg-primary" : "border border-paper/40"
          }`}
        >
          <Icon name={dictation.listening ? "stop" : "mic-outline"} size={16} className="text-paper" />
        </Pressable>
      )}
    </View>
  );
}

// One result in a sheet: something on the left (badge/icon), a pixel-type
// title, a small subtitle, and a check when it's the current pick.
export function SheetRow({
  left,
  title,
  subtitle,
  selected = false,
  plain = false,
  onPress,
}: {
  left: ReactNode;
  title: string;
  subtitle?: string;
  selected?: boolean;
  // Body type instead of the uppercase display face (action rows).
  plain?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className={`flex-row items-center gap-3 border-b border-white/10 px-4 py-3 active:bg-primary/20 ${
        selected ? "bg-primary/20" : ""
      }`}
    >
      <View className="w-8 items-center">{left}</View>
      <View className="flex-1">
        <Text
          numberOfLines={1}
          className={plain ? "text-paper" : "font-display text-lg uppercase leading-5 text-paper"}
        >
          {title}
        </Text>
        {!!subtitle && (
          <Text numberOfLines={1} variant="label" className="mt-0.5 text-[10px] text-paper/60">
            {subtitle}
          </Text>
        )}
      </View>
      {selected && <Icon name="checkmark" size={18} className="text-primary" />}
    </Pressable>
  );
}

export function SheetSectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text variant="label" className="px-4 pb-1 pt-2 text-[10px] text-paper/50">
      {children}
    </Text>
  );
}

export function CircleIcon({ name }: { name: IconName }) {
  return (
    <View className="h-8 w-8 items-center justify-center rounded-full border border-paper/40">
      <Icon name={name} size={16} className="text-paper" />
    </View>
  );
}

export function SheetSkeletonRow() {
  return (
    <View className="flex-row items-center gap-3 border-b border-white/10 px-4 py-3">
      <Skeleton className="h-8 w-8 rounded-full" />
      <View>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-1.5 h-3 w-24" />
      </View>
    </View>
  );
}

// "01 THE SETS ………… OPTIONAL"
export function SectionHeading({
  number,
  title,
  numberClassName,
  aside = "Optional",
  asideClassName = "text-paper/50",
}: {
  number: string;
  title: string;
  numberClassName: string;
  aside?: string;
  asideClassName?: string;
}) {
  return (
    <View className="flex-row items-end justify-between">
      <View className="flex-row items-end gap-2">
        <Text className={`font-numeric text-4xl leading-9 ${numberClassName}`}>{number}</Text>
        <Text variant="display" className="text-2xl leading-7 text-paper">
          {title}
        </Text>
      </View>
      <Text variant="label" className={`text-[10px] ${asideClassName}`}>
        {aside}
      </Text>
    </View>
  );
}

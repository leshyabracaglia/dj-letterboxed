import { type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Keyboard,
  ScrollView,
  TextInput,
  View,
  type KeyboardEvent,
  type ScrollViewProps,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { isIos, isWeb } from "@/lib/platform";

// Keyboard dismissal for any scrollable list: with "handled", a tap on empty
// space (anything that isn't a button/input) drops the keyboard, while taps
// on buttons still land on the first try instead of only closing it; and
// any scroll drag hides it ("on-drag" on both platforms - iOS's
// "interactive" only let it go when you dragged down into the keyboard).
// Spread onto FlatLists that sit under a text input.
export const KEYBOARD_DISMISS_PROPS = {
  keyboardShouldPersistTaps: "handled",
  keyboardDismissMode: "on-drag",
} as const satisfies ScrollViewProps;

// iOS sends "will" events (so the scroll runs alongside the keyboard
// animation); Android only reliably sends "did".
const SHOW_EVENT = isIos ? "keyboardWillShow" : "keyboardDidShow";
const HIDE_EVENT = isIos ? "keyboardWillHide" : "keyboardDidHide";

// Room left between a field and the keyboard before it counts as covered.
const KEYBOARD_MARGIN = 12;

// Drop-in ScrollView for any screen with text inputs. On top of
// KEYBOARD_DISMISS_PROPS, when the keyboard opens (or focus moves to another
// field) it scrolls the focused input to the vertical center of the part of
// the scroll view the keyboard leaves visible, padding the bottom by the
// keyboard overlap so even the last field can get there. While the keyboard
// stays up, it does so again if the content grows and pushes the input under
// it (a longer comment, or one just posted above the box). Replaces a
// KeyboardAvoidingView wrapper — don't nest it in one or the overlap is
// counted twice. No-op on web, which has no keyboard events. `ref` reaches
// the ScrollView (for scrollTo).
export function KeyboardScrollView({
  children,
  ref,
  onFocus,
  onContentSizeChange,
  ...props
}: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  useImperativeHandle(ref, () => scrollRef.current!, []);
  const innerRef = useRef<ViewInstance>(null);
  // Where the keyboard's top edge is on screen; null while it's hidden.
  const keyboardTop = useRef<number | null>(null);
  const [overlap, setOverlap] = useState(0);

  // Scrolls the focused input clear of the keyboard: always, or with
  // `onlyIfCovered` just when its end is under it.
  const reveal = useCallback((onlyIfCovered = false) => {
    const top = keyboardTop.current;
    // Always the case on web, whose TextInput.State can't say what's focused.
    if (top === null) return;
    const scroll = scrollRef.current?.getNativeScrollRef();
    const inner = innerRef.current;
    const input = TextInput.State.currentlyFocusedInput();
    if (!scroll || !inner || !input) return;
    scroll.measureInWindow((_x, scrollY, _w, scrollHeight) => {
      const visible = Math.min(scrollHeight, top - scrollY);
      const center = () =>
        // Fails (silently) when the focused input isn't inside this scroll
        // view, e.g. a search box in the page header.
        input.measureLayout(
          inner,
          (_ix, inputY, _iw, inputHeight) =>
            scrollRef.current?.scrollTo({ y: Math.max(0, inputY + inputHeight / 2 - visible / 2), animated: true }),
          () => {},
        );
      if (!onlyIfCovered) return center();
      input.measureInWindow((_ix, inputY, _iw, inputHeight) => {
        // A field taller than the space left can't be shown whole, and
        // centering it would jump away from the line being typed.
        if (inputHeight < visible && inputY + inputHeight + KEYBOARD_MARGIN > top) center();
      });
    });
  }, []);

  useEffect(() => {
    const onShow = (e: KeyboardEvent) => {
      const scroll = scrollRef.current?.getNativeScrollRef();
      if (!scroll) return;
      const top = e.endCoordinates.screenY;
      keyboardTop.current = top;
      scroll.measureInWindow((_x, y, _w, height) => {
        setOverlap(Math.max(0, y + height - top));
        // For when the overlap spacer is already there, or not needed. A new
        // one reveals the input itself once it's laid out: until then the
        // content is too short to scroll a field near the end into view.
        requestAnimationFrame(() => reveal());
      });
    };
    const showSub = Keyboard.addListener(SHOW_EVENT, onShow);
    const hideSub = Keyboard.addListener(HIDE_EVENT, () => {
      keyboardTop.current = null;
      setOverlap(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [reveal]);

  return (
    <ScrollView
      {...KEYBOARD_DISMISS_PROPS}
      // React Native Web's "on-drag" is any scroll, including the browser's
      // own to a field that was just focused, which would lose its focus.
      {...(isWeb && { keyboardDismissMode: "none" as const })}
      {...props}
      ref={scrollRef}
      innerViewRef={innerRef as React.RefObject<ViewInstance>}
      // Bubbles up from the input. iOS can announce the keyboard before a
      // multiline input has focus, when there's nothing to scroll to yet.
      onFocus={(event) => {
        onFocus?.(event);
        reveal();
      }}
      onContentSizeChange={(width, height) => {
        onContentSizeChange?.(width, height);
        reveal(true);
      }}
    >
      {children}
      {!!overlap && <View style={{ height: overlap }} onLayout={() => reveal()} />}
    </ScrollView>
  );
}

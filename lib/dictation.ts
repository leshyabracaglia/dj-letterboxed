import { requireOptionalNativeModule } from "expo";
import type * as Speech from "expo-speech-recognition";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { showAlert } from "@/lib/dialog";
import { isWeb } from "@/lib/platform";

// App builds from before dictation was added (and Expo Go) don't have its
// native module, and importing the package there throws, so it's only loaded
// where it's there; elsewhere dictation is just unavailable.
const hasSpeech = isWeb || !!requireOptionalNativeModule("ExpoSpeechRecognition");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- only where the native module is (above)
const speech: typeof Speech | null = hasSpeech ? require("expo-speech-recognition") : null;
const ExpoSpeechRecognitionModule = speech?.ExpoSpeechRecognitionModule;
const useSpeechRecognitionEvent: typeof Speech.useSpeechRecognitionEvent =
  speech?.useSpeechRecognitionEvent ?? (() => {});

// Voice to text for a text field, on the device's own speech recognizer
// (Apple's on iOS, Google's on Android, the browser's on web). We never see
// the audio. The recognizer's events go to every listener, so only the field
// that started the session takes them; starting in another field hands the
// session over and turns the first one's mic off.
let active: { owner: string; release: () => void } | null = null;

const noSubscribe = () => () => {};

function isDictationAvailable() {
  try {
    return ExpoSpeechRecognitionModule?.isRecognitionAvailable() ?? false;
  } catch {
    return false;
  }
}

/** Dictates into `value`: what's said is added after the text already there.
 * `vocabulary` is words the recognizer should expect (DJ names). */
export function useDictation({
  value,
  onChangeText,
  vocabulary,
}: {
  value: string;
  onChangeText: (text: string) => void;
  vocabulary?: string[];
}) {
  const owner = useId();
  const [listening, setListening] = useState(false);
  // Off while the web build is rendered ahead of time, where no browser
  // speech API exists; read for real once the page is running.
  const available = useSyncExternalStore(noSubscribe, isDictationAvailable, () => false);
  // The text with every finished phrase in it; the phrase being spoken is
  // shown after it until the recognizer settles on it.
  const base = useRef(value);
  const onChange = useRef(onChangeText);
  useEffect(() => {
    onChange.current = onChangeText;
  });

  const mine = () => active?.owner === owner;

  useSpeechRecognitionEvent("result", (event) => {
    if (!mine()) return;
    const spoken = event.results[0]?.transcript.trim();
    if (!spoken) return;
    const text = joinText(base.current, spoken);
    onChange.current(text);
    if (event.isFinal) base.current = text;
  });
  useSpeechRecognitionEvent("end", () => {
    if (!mine()) return;
    active = null;
    setListening(false);
  });
  useSpeechRecognitionEvent("error", (event) => {
    if (!mine()) return;
    // Silence ends the session with "no-speech"; stopping it yourself, "aborted".
    if (event.error === "no-speech" || event.error === "aborted") return;
    if (event.error === "not-allowed") {
      showAlert(
        "Dictation is off",
        "Allow the microphone and speech recognition for Front Left in Settings to dictate.",
      );
    } else {
      showAlert("Couldn't dictate", "Try again, or type it instead.");
    }
  });

  // Leaving the screen mid-sentence stops listening.
  useEffect(
    () => () => {
      if (active?.owner === owner) {
        active = null;
        ExpoSpeechRecognitionModule?.abort();
      }
    },
    [owner],
  );

  const start = useCallback(async () => {
    // The browser asks for the microphone itself when listening starts.
    const granted = isWeb || !!(await ExpoSpeechRecognitionModule?.requestPermissionsAsync())?.granted;
    if (!granted) {
      showAlert(
        "Dictation is off",
        "Allow the microphone and speech recognition for Front Left in Settings to dictate.",
      );
      return;
    }
    if (active) {
      active.release();
      ExpoSpeechRecognitionModule?.abort();
    }
    active = { owner, release: () => setListening(false) };
    base.current = value;
    setListening(true);
    ExpoSpeechRecognitionModule?.start({
      lang: "en-US",
      interimResults: true,
      continuous: true,
      addsPunctuation: true,
      contextualStrings: vocabulary?.filter(Boolean),
      iosTaskHint: "dictation",
    });
  }, [owner, value, vocabulary]);

  const stop = useCallback(() => {
    if (active?.owner === owner) ExpoSpeechRecognitionModule?.stop();
  }, [owner]);

  return { available, listening, toggle: listening ? stop : start };
}

/** Adds a spoken phrase after what's already written, starting a new sentence
 * with a capital. */
export function joinText(before: string, spoken: string) {
  const head = before.trimEnd();
  if (!head) return capitalize(spoken);
  const sentenceEnded = /[.!?]$/.test(head);
  return `${head} ${sentenceEnded ? capitalize(spoken) : spoken}`;
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

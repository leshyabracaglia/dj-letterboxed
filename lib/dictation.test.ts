import { joinText } from "@/lib/dictation";

// The recognizer is native; joining text doesn't touch it.
jest.mock("expo-speech-recognition", () => ({}));

describe("joinText", () => {
  it("capitalizes the first words in an empty box", () => {
    expect(joinText("", "the bassline was huge")).toBe("The bassline was huge");
    expect(joinText("  ", "the bassline")).toBe("The bassline");
  });

  it("starts a new sentence after a full stop", () => {
    expect(joinText("Packed room. ", "then the lights went out")).toBe("Packed room. Then the lights went out");
  });

  it("carries on mid-sentence", () => {
    expect(joinText("Ben UFO played", "for four hours")).toBe("Ben UFO played for four hours");
  });
});

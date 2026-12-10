import { CLEAR_CONTROL } from "@/components/ui";

// The boxes in the row of actions under a review's card (like, comments,
// add to a list), so they line up as one strip: see-through like the text
// inputs, as the quiet controls everywhere are.
// ACTION_BOX_SHAPE is it without a border color, for one that changes it
// (a liked like button).
export const ACTION_BOX_SHAPE = "flex-row items-center justify-center gap-1.5 border-2 px-4 py-2.5 active:opacity-80";
export const ACTION_BOX = `${ACTION_BOX_SHAPE} ${CLEAR_CONTROL}`;

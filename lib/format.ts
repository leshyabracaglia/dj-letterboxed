/** "1 night", "3 nights"; `many` for a word that doesn't just take an s
 * ("entries"). */
export function plural(n: number, word: string, many?: string): string {
  return `${n} ${pluralWord(n, word, many)}`;
}

/** Just the word: "night" for 1, "nights" otherwise - for when the count is
 * rendered separately. */
export function pluralWord(n: number, word: string, many = `${word}s`): string {
  return n === 1 ? word : many;
}

/** A night's date as a passport stamp shows it: the month over the day,
 * ["Sep", "14"]. The month name follows the device locale. */
export function formatStampDate(iso: string): [string, string] {
  const date = new Date(iso);
  return [date.toLocaleDateString(undefined, { month: "short" }), String(date.getDate())];
}

// The hour before which a check-in still belongs to the night before.
const NIGHT_ENDS_HOUR = 8;

/** The night a check-in at `at` belongs to: the evening before for one in
 * the small hours (2am Sunday is Saturday night), else that day. */
export function nightOfCheckIn(at: Date): Date {
  const night = new Date(at);
  if (night.getHours() < NIGHT_ENDS_HOUR) night.setDate(night.getDate() - 1);
  return night;
}

// Date-only: for when something was reviewed/seen, where the exact time isn't meaningful.
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
}

// A calendar day as "YYYY-MM-DD" in the device's local time zone (what date
// inputs/pickers work in), and back. Local, not UTC: toISOString() would roll
// an evening in the Americas over to tomorrow.
export function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateInputValue(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** When someone went, from their review's day/night flags. */
export function formatDayNight(review: { isDay: boolean; isNight: boolean }): string {
  if (review.isDay && review.isNight) return "Day into night";
  return review.isDay ? "Day" : "Night";
}

/** When in the week someone went, printed over a night's name: "Saturday
 * night", "Sunday daytime", "Sunday day into night". Weekday names follow
 * the device locale. */
export function formatWhenInWeek(review: { seenAt: string; isDay: boolean; isNight: boolean }): string {
  const weekday = new Date(review.seenAt).toLocaleDateString(undefined, { weekday: "long" });
  if (review.isDay && review.isNight) return `${weekday} day into night`;
  return `${weekday} ${review.isDay ? "daytime" : "night"}`;
}

/** A review's number across the app as printed on its stub: "No. 0417",
 * padded to four digits (more once there are more). */
export function formatReviewNumber(n: number): string {
  return `No. ${String(n).padStart(4, "0")}`;
}

/** Short day label for the zine cards: "Sat 14 Sep" (uppercased by the
 * cards' pixel type). Weekday/month names follow the device locale. */
export function formatCardDate(iso: string): string {
  const date = new Date(iso);
  const weekday = date.toLocaleDateString(undefined, { weekday: "short" });
  const month = date.toLocaleDateString(undefined, { month: "short" });
  return `${weekday} ${date.getDate()} ${month}`;
}

// How long ago, compactly ("now", "5m", "3h", "2d", "4w"), then the date.
export function formatTimeAgo(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 35) return `${Math.floor(days / 7)}w`;
  return formatDate(iso);
}

/** Who of the people you follow also follows someone, for a suggestion:
 * "Followed by @a", "Followed by @a and @b", "Followed by @a, @b and 3 more". */
export function formatFollowedBy(names: string[], count: number): string {
  const [first, second] = names.map((n) => `@${n}`);
  if (!first) return "";
  const rest = count - names.length;
  if (!second) return rest > 0 ? `Followed by ${first} and ${rest} more` : `Followed by ${first}`;
  return rest > 0 ? `Followed by ${first}, ${second} and ${rest} more` : `Followed by ${first} and ${second}`;
}

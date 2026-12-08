import type { useUser } from "@clerk/expo";

export const USERNAME_RE = /^[a-z0-9_]{3,32}$/;

export const randomDigits = (n: number) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, "0");

// A username to start them off with, so they can tap Stamp it and go: their
// name, else the front of their email (not an Apple relay address, which is
// random letters), else "raver" and four digits. They can change it here or
// later in Settings.
export function suggestUsername(user: ReturnType<typeof useUser>["user"]): string {
  const clean = (s: string | null | undefined) =>
    (s ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 20);
  const fromName = clean(`${user?.firstName ?? ""}${user?.lastName ?? ""}`);
  if (fromName.length >= 3) return fromName;
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const fromEmail = email.endsWith("privaterelay.appleid.com") ? "" : clean(email.split("@")[0]);
  if (fromEmail.length >= 3) return fromEmail;
  return `raver${randomDigits(4)}`;
}

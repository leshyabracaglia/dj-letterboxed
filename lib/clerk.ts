import { isClerkAPIResponseError } from "@clerk/expo";

/** What to show the user for a Clerk failure: a thrown API error, or the
 * `error` a signIn/signUp step resolves with. Prefers Clerk's user-facing
 * `longMessage`. */
export function clerkErrorMessage(err: unknown, fallback = "Something went wrong. Try again."): string {
  if (isClerkAPIResponseError(err)) {
    return err.errors[0]?.longMessage ?? err.errors[0]?.message ?? fallback;
  }
  if (err && typeof err === "object" && "message" in err) {
    const { longMessage, message } = err as { longMessage?: string; message?: string };
    return longMessage || message || fallback;
  }
  return fallback;
}

/** A short identifier for an auth failure, for analytics: Clerk's error
 * code (`form_password_incorrect`), or a native module's (`ERR_REQUEST_UNKNOWN`
 * from Sign in with Apple), else the error's class name. Never the message,
 * which can echo back what was typed. */
export function authErrorCode(err: unknown): string {
  if (isClerkAPIResponseError(err)) return err.errors[0]?.code ?? "clerk_api_error";
  if (err && typeof err === "object") {
    const { code, name } = err as { code?: unknown; name?: unknown };
    if (typeof code === "string" && code) return code;
    if (typeof name === "string" && name) return name;
  }
  return "unknown";
}

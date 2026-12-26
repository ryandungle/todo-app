import { useQuery } from "@tanstack/react-query";
import { authClient } from "./auth-client";
import { storage } from "./storage";

export const LAST_SIGN_IN_KEY = "taskflow:lastSignIn";
export const NUDGE_HIDDEN_KEY = "taskflow:passkeyNudgeHiddenUntil";

export const webauthnAvailable = () => typeof window.PublicKeyCredential !== "undefined";

/** The browser prompt was dismissed (NotAllowedError) or superseded by another ceremony. Not worth an error message. */
export const isCancelled = (code: string | undefined) =>
  code === "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY" || code === "ERROR_CEREMONY_ABORTED" || code === "AUTH_CANCELLED";

export const shortDate = (date: Date | string) =>
  new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Magic-link callbacks land on /?signedIn=magic-link; remember that for the passkey nudge, then drop the param. */
export function captureMagicLinkSignIn() {
  const url = new URL(location.href);
  if (url.searchParams.get("signedIn") !== "magic-link") return;
  storage.set(LAST_SIGN_IN_KEY, "magic-link");
  url.searchParams.delete("signedIn");
  history.replaceState(null, "", url.pathname + url.search + url.hash);
}

export function usePasskeys(enabled = true) {
  return useQuery({
    queryKey: ["passkeys"],
    enabled,
    queryFn: async () => {
      const { data, error } = await authClient.passkey.listUserPasskeys();
      if (error) throw new Error(error.message ?? "Failed to load passkeys");
      return data;
    },
  });
}

const STALE_SESSION_MESSAGE = "For security, sign out and sign in again before adding a passkey.";

/** Registers a passkey auto-named from today's date. Resolves false when the user cancelled the prompt. */
export async function addPasskey() {
  const { error } = await authClient.passkey.addPasskey({ name: `Passkey · ${shortDate(new Date())}` });
  if (!error) return true;
  if ("code" in error && isCancelled(error.code)) return false;
  if (("code" in error && error.code === "SESSION_NOT_FRESH") || error.message === "Session is not fresh") {
    throw new Error(STALE_SESSION_MESSAGE);
  }
  throw new Error(error.message ?? "Couldn't add the passkey. Please try again.");
}

export const keyPath =
  "M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z";

export function KeyIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={keyPath} />
    </svg>
  );
}

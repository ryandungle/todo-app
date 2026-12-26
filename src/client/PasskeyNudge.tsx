import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { addPasskey, KeyIcon, LAST_SIGN_IN_KEY, NUDGE_HIDDEN_KEY, usePasskeys, webauthnAvailable } from "./passkeys";
import { storage } from "./storage";

const HIDE_FOR_MS = 30 * 24 * 60 * 60 * 1000;

/** After a magic-link sign-in, suggest adding a passkey so the next sign-in skips the email. */
export function PasskeyNudge() {
  const queryClient = useQueryClient();
  const [lastSignIn, setLastSignIn] = useState(() => storage.get(LAST_SIGN_IN_KEY));
  const hiddenUntil = Number(storage.get(NUDGE_HIDDEN_KEY) ?? 0);
  const eligible = lastSignIn === "magic-link" && webauthnAvailable() && hiddenUntil <= Date.now();
  const passkeys = usePasskeys(eligible);
  const hasPasskeys = (passkeys.data?.length ?? 0) > 0;

  const resolve = () => {
    storage.remove(LAST_SIGN_IN_KEY);
    setLastSignIn(null);
  };

  // Already has a passkey: nothing to suggest.
  useEffect(() => {
    if (eligible && hasPasskeys) resolve();
  }, [eligible, hasPasskeys]);

  const add = useMutation({
    mutationFn: addPasskey,
    onSuccess: (added) => {
      if (!added) return;
      resolve();
      queryClient.invalidateQueries({ queryKey: ["passkeys"] });
    },
  });

  const notNow = () => {
    storage.set(NUDGE_HIDDEN_KEY, String(Date.now() + HIDE_FOR_MS));
    resolve();
  };

  if (!eligible || !passkeys.data || hasPasskeys) return null;

  return (
    <div className="relative rounded-xl border border-brand-500/35 bg-brand-500/7 px-4 py-3.5">
      <button
        type="button"
        aria-label="Dismiss"
        onClick={notNow}
        className="absolute top-2 right-2 -mt-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
      >
        <svg className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
      <div className="flex gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/15 text-brand-600">
          <KeyIcon />
        </div>
        <p className="pr-4 text-sm leading-snug text-slate-700">
          <b className="font-semibold text-slate-900">Sign in faster next time.</b> Add a passkey to skip the email
          link.
        </p>
      </div>
      <div className="mt-3 flex gap-2 pl-11">
        <button
          type="button"
          onClick={() => add.mutate()}
          disabled={add.isPending}
          className="min-h-10 rounded-lg bg-brand-600 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-brand-500 disabled:opacity-60"
        >
          {add.isPending ? "Adding…" : "Add passkey"}
        </button>
        <button
          type="button"
          onClick={notNow}
          className="min-h-10 rounded-lg border border-line bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 hover:border-slate-300"
        >
          Not now
        </button>
      </div>
      {add.error && <p className="mt-2 pl-11 text-xs text-red-600">{add.error.message}</p>}
    </div>
  );
}

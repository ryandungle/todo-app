import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { changePasswordFormSchema, newPasswordFormSchema } from "../shared/schemas";
import { api } from "./api";
import { authClient } from "./auth-client";
import { addPasskey, KeyIcon, shortDate, usePasskeys } from "./passkeys";
import { ErrorBox, Field, inputClass, issuesToErrors, primaryButton, SuccessBox } from "./ui";
import type { AuthUser } from "./useAuth";

type Props = { user: AuthUser & { emailVerified: boolean }; onClose: () => void; onOpenAdmin: () => void };
type Errors = Partial<Record<"currentPassword" | "newPassword" | "confirm", string>>;

const providerLabel: Record<string, string> = {
  credential: "Email & password",
  google: "Google",
};

export function AccountPanel({ user, onClose, onOpenAdmin }: Props) {
  const queryClient = useQueryClient();
  const accounts = useQuery({
    queryKey: ["accounts"],
    queryFn: async () => {
      const { data, error } = await authClient.listAccounts();
      if (error) throw new Error(error.message ?? "Failed to load sign-in methods");
      return data;
    },
  });
  const hasPassword = accounts.data?.some((a) => a.providerId === "credential") ?? false;
  const hasGoogle = accounts.data?.some((a) => a.providerId === "google") ?? false;

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const savePassword = useMutation({
    mutationFn: async () => {
      if (hasPassword) {
        const { error } = await authClient.changePassword({
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        });
        if (error) throw new Error(error.message ?? "Failed to change password");
      } else {
        await api.account.setPassword(newPassword);
      }
    },
    onSuccess: () => {
      setSuccess(hasPassword ? "Password changed." : "Password set. You can now sign in with it.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
    },
  });

  const resendVerification = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.sendVerificationEmail({ email: user.email, callbackURL: "/" });
      if (error) throw new Error(error.message ?? "Failed to send verification email");
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSuccess(null);
    savePassword.reset();
    const parsed = hasPassword
      ? changePasswordFormSchema.safeParse({ currentPassword, newPassword, confirm })
      : newPasswordFormSchema.safeParse({ newPassword, confirm });
    if (!parsed.success) {
      setErrors(issuesToErrors<keyof Errors>(parsed.error.issues));
      return;
    }
    setErrors({});
    savePassword.mutate();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-title"
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-xl bg-white shadow-2xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-line px-6 py-4">
          <div className="eyebrow text-slate-500">Account</div>
          <h2 id="account-title" className="mt-0.5 text-lg font-semibold break-words">
            {user.name}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="min-w-0 break-words">{user.email}</span>
            {user.emailVerified ? (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                Verified
              </span>
            ) : (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                Unverified
              </span>
            )}
          </div>
        </div>

        <div className="space-y-6 overflow-y-auto px-6 py-5">
          {!user.emailVerified && (
            <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-3 text-sm text-amber-900">
              <p>
                Verify your email to protect your password. Signing in with a magic link on an
                unverified account removes its password.
              </p>
              <button
                type="button"
                onClick={() => resendVerification.mutate()}
                disabled={resendVerification.isPending || resendVerification.isSuccess}
                className="mt-2 text-sm font-medium text-amber-800 underline disabled:opacity-60"
              >
                {resendVerification.isSuccess
                  ? "Verification email sent"
                  : resendVerification.isPending
                    ? "Sending…"
                    : "Send verification email"}
              </button>
              {resendVerification.error && (
                <p className="mt-1 text-xs text-red-600">{resendVerification.error.message}</p>
              )}
            </div>
          )}

          <section>
            <div className="eyebrow mb-2 text-slate-500">Sign-in methods</div>
            {accounts.isPending ? (
              <p className="text-sm text-slate-400">Loading…</p>
            ) : accounts.error ? (
              <ErrorBox>{accounts.error.message}</ErrorBox>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                {accounts.data.map((a) => (
                  <li key={a.id} className="flex items-center justify-between px-3 py-2">
                    <span>{providerLabel[a.providerId] ?? a.providerId}</span>
                    <span className="font-mono text-[10px] tracking-wider text-emerald-700 uppercase">Linked</span>
                  </li>
                ))}
                <li className="flex items-center justify-between px-3 py-2">
                  <span>Magic link</span>
                  <span className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">Always available</span>
                </li>
              </ul>
            )}
          </section>

          <PasskeysSection hasOtherMethod={hasPassword || hasGoogle} />

          <section>
            <div className="eyebrow mb-2 text-slate-500">{hasPassword ? "Change password" : "Set a password"}</div>
            {!hasPassword && !accounts.isPending && (
              <p className="mb-3 text-sm text-slate-600">
                Your account has no password yet. Add one to sign in without a link.
              </p>
            )}
            <form className="space-y-3" onSubmit={handleSubmit} noValidate>
              {hasPassword && (
                <Field label="Current password" error={errors.currentPassword}>
                  <input
                    className={inputClass}
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    aria-invalid={errors.currentPassword ? true : undefined}
                  />
                </Field>
              )}
              <Field label="New password" error={errors.newPassword}>
                <input
                  className={inputClass}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  aria-invalid={errors.newPassword ? true : undefined}
                />
              </Field>
              <Field label="Confirm new password" error={errors.confirm}>
                <input
                  className={inputClass}
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  aria-invalid={errors.confirm ? true : undefined}
                />
              </Field>
              {savePassword.error && <ErrorBox>{savePassword.error.message}</ErrorBox>}
              {success && <SuccessBox>{success}</SuccessBox>}
              <button type="submit" disabled={savePassword.isPending || accounts.isPending} className={primaryButton}>
                {savePassword.isPending ? "Saving…" : hasPassword ? "Change password" : "Set password"}
              </button>
            </form>
          </section>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-line bg-slate-50/60 px-6 py-3">
          {user.role === "admin" && (
            <button
              type="button"
              onClick={() => {
                onOpenAdmin();
                onClose();
              }}
              className="mr-auto inline-flex min-h-10 items-center text-sm font-medium text-brand-600 hover:underline"
            >
              Admin
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-slate-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

const pencilPath = "M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z";
const trashPath =
  "M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16";

/** hasOtherMethod: a password or Google is linked, so losing the last passkey doesn't leave magic link as the only way in. */
function PasskeysSection({ hasOtherMethod }: { hasOtherMethod: boolean }) {
  const queryClient = useQueryClient();
  const passkeys = usePasskeys();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const cancelEdit = useRef(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["passkeys"] });

  const add = useMutation({
    mutationFn: addPasskey,
    onSuccess: (added) => {
      if (added) refresh();
    },
  });

  const rename = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { error } = await authClient.passkey.updatePasskey({ id, name });
      if (error) throw new Error(error.message ?? "Failed to rename passkey");
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await authClient.passkey.deletePasskey({ id });
      if (error) throw new Error(error.message ?? "Failed to delete passkey");
    },
    onSuccess: () => {
      setConfirmId(null);
      refresh();
    },
  });

  const finishEdit = (id: string, original: string) => {
    const name = draft.trim();
    if (!cancelEdit.current && name && name !== original) rename.mutate({ id, name });
    cancelEdit.current = false;
    setEditing(null);
  };

  const error = add.error ?? rename.error ?? remove.error;
  const list = passkeys.data ?? [];

  return (
    <section>
      <div className="eyebrow mb-2 text-slate-500">Passkeys</div>
      {passkeys.isPending ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : passkeys.error ? (
        <ErrorBox>{passkeys.error.message}</ErrorBox>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line text-sm">
          {list.length === 0 && (
            <li className="px-3 py-2 text-slate-500">
              Passkeys let you sign in with Face ID, Touch ID or a device PIN. No email link needed.
            </li>
          )}
          {list.map((p) => {
            const name = p.name || "Passkey";
            return [
              <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                {editing === p.id ? (
                  <input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") {
                        e.stopPropagation(); // keep the panel open
                        cancelEdit.current = true;
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={() => finishEdit(p.id, name)}
                    aria-label="Passkey name"
                    maxLength={60}
                    className="min-w-0 flex-1 rounded-md border border-line px-2 py-1 text-sm outline-none focus:border-brand-500"
                  />
                ) : (
                  <button
                    type="button"
                    title="Rename"
                    onClick={() => {
                      setEditing(p.id);
                      setDraft(name);
                    }}
                    className="group flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span className="shrink-0 text-brand-600">
                      <KeyIcon className="size-[15px]" />
                    </span>
                    <span className="truncate">{name}</span>
                    <svg
                      className="size-3.5 shrink-0 text-slate-400 group-hover:text-slate-700"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d={pencilPath} />
                    </svg>
                  </button>
                )}
                <span className="flex shrink-0 items-center">
                  {p.createdAt && (
                    <span className="mr-1 font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                      Added {shortDate(p.createdAt)}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete ${name}`}
                    title="Delete"
                    disabled={remove.isPending}
                    onClick={() =>
                      list.length === 1 && !hasOtherMethod ? setConfirmId(p.id) : remove.mutate(p.id)
                    }
                    className="-my-1.5 -mr-2 flex size-10 items-center justify-center rounded-md text-slate-400 transition hover:bg-red-50 hover:text-red-600 focus-visible:text-red-600 focus-visible:outline-none disabled:opacity-40"
                  >
                    <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d={trashPath} />
                    </svg>
                  </button>
                </span>
              </li>,
              confirmId === p.id && (
                <li key={`${p.id}-confirm`} className="bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
                  Delete “{name}”? This is your only passkey. You'll sign in with a magic link next time.
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      className="rounded-lg border border-line bg-white px-2.5 py-1 text-[13px] font-medium text-slate-700 hover:border-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => remove.mutate(p.id)}
                      disabled={remove.isPending}
                      className="rounded-lg bg-red-600 px-2.5 py-1 text-[13px] font-medium text-white hover:bg-red-500 disabled:opacity-60"
                    >
                      {remove.isPending ? "Deleting…" : "Delete"}
                    </button>
                  </div>
                </li>
              ),
            ];
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={() => add.mutate()}
        disabled={add.isPending}
        className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium text-brand-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
      >
        <svg className="size-[15px]" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" d="M12 5v14M5 12h14" />
        </svg>
        {add.isPending ? "Waiting for your device…" : "Add a passkey"}
      </button>
      {error && <p className="mt-2 text-xs text-red-600">{error.message}</p>}
    </section>
  );
}

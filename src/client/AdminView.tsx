import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import type { AdminUser } from "../shared/schemas";
import { api } from "./api";
import { authClient } from "./auth-client";
import { ConfirmDialog } from "./ConfirmDialog";
import { Menu } from "./Menu";
import { inputClass } from "./ui";

const DEFAULT_QUOTA = 5;
const USERS_KEY = ["admin", "users"] as const;

type Action = "ban" | "unban" | "makeAdmin" | "removeAdmin" | "setQuota" | "delete";
type Pending = { action: Action; user: AdminUser };

const DURATIONS = [
  { value: "86400", label: "1 day" },
  { value: "604800", label: "7 days" },
  { value: "2592000", label: "30 days" },
  { value: "forever", label: "Forever" },
] as const;

function useIsNarrow() {
  const query = "(max-width: 1023px)";
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

const dateFmt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function ago(ms: number | null): string {
  if (ms === null) return "Never";
  const mins = Math.floor((Date.now() - ms) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return dateFmt(ms);
}

const isBanned = (u: AdminUser) => u.banned && (u.banExpires === null || u.banExpires > Date.now());
const isAdmin = (u: AdminUser) => u.role === "admin";

/** Better Auth client calls resolve to { data, error } instead of throwing. */
async function unwrap(call: Promise<{ error: { message?: string } | null }>, fallback: string) {
  const { error } = await call;
  if (error) throw new Error(error.message || fallback);
}

const badge = "rounded-full px-2 py-0.5 font-mono text-[10px] tracking-wide uppercase";
const pill = "rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-slate-600";

function methodLabels(u: AdminUser): string[] {
  const m = u.signInMethods;
  return [
    m.google && "Google",
    m.password && "Password",
    m.magicLink && "Magic link",
    m.passkeys > 0 && `Passkey ×${m.passkeys}`,
  ].filter((x): x is string => x !== false);
}

function Methods({ user }: { user: AdminUser }) {
  const labels = methodLabels(user);
  if (labels.length === 0) return <span className="text-slate-400">—</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {labels.map((l) => (
        <span key={l} className={pill}>
          {l}
        </span>
      ))}
    </span>
  );
}

function StatusBadge({ user }: { user: AdminUser }) {
  if (!isBanned(user)) return <span className={`${badge} bg-brand-500/10 text-brand-600`}>Active</span>;
  return (
    <span className={`${badge} bg-red-50 text-red-600`}>
      {user.banExpires === null ? "Banned (forever)" : `Banned until ${dateFmt(user.banExpires)}`}
    </span>
  );
}

function QuotaText({ user }: { user: AdminUser }) {
  const over = user.ownedLists >= user.listQuota;
  return (
    <span className={`font-mono text-[13px] ${over ? "font-semibold text-red-600" : "text-slate-700"}`}>
      {user.ownedLists} / {user.listQuota}
    </span>
  );
}

const ListsText = ({ user }: { user: AdminUser }) => (
  <>
    <b className="font-semibold">{user.ownedLists}</b> owned · {user.memberLists} member
  </>
);

function NameCell({ user, isMe }: { user: AdminUser; isMe: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-500/10 text-xs font-semibold text-teal-700">
        {user.name.slice(0, 2).toUpperCase()}
      </span>
      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          <span className="truncate">
            {user.name}
            {isMe && <span className="font-normal text-slate-400"> (you)</span>}
          </span>
          {isAdmin(user) && <span className={`${badge} bg-amber-50 text-amber-700`}>Admin</span>}
        </div>
        <div className="truncate text-xs text-slate-500">{user.email}</div>
      </div>
    </div>
  );
}

const dots = (
  <svg className="size-4" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" viewBox="0 0 24 24">
    <path d="M5 12h.01M12 12h.01M19 12h.01" />
  </svg>
);

function RowMenu({ user, isMe, onPick }: { user: AdminUser; isMe: boolean; onPick: (a: Action) => void }) {
  const banned = isBanned(user);
  const items = [
    ...(isMe ? [] : [isAdmin(user) ? ("removeAdmin" as const) : ("makeAdmin" as const)]),
    "setQuota" as const,
    ...(banned ? ["unban" as const] : isMe ? [] : ["ban" as const]),
    ...(isMe ? [] : ["delete" as const]),
  ];
  const label: Record<Action, string> = {
    makeAdmin: "Make admin",
    removeAdmin: "Remove admin",
    setQuota: "Set quota…",
    ban: "Ban…",
    unban: "Unban",
    delete: "Delete user…",
  };
  return (
    <Menu
      align="right"
      items={items.map((a) => ({
        label: label[a],
        danger: a === "ban" || a === "delete",
        separator: a === "ban" || a === "unban" || a === "delete",
        onSelect: () => onPick(a),
      }))}
    >
      {(props) => (
        <button
          {...props}
          aria-label={`Actions for ${user.name}`}
          className="flex size-10 items-center justify-center rounded-lg border border-line bg-white text-slate-500 hover:border-slate-300 aria-expanded:border-brand-500"
        >
          {dots}
        </button>
      )}
    </Menu>
  );
}

export function AdminView({ me }: { me: { id: string } }) {
  const queryClient = useQueryClient();
  const narrow = useIsNarrow();
  const users = useQuery({ queryKey: USERS_KEY, queryFn: api.admin.users });
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  const all = users.data ?? [];
  const q = search.trim().toLowerCase();
  const shown = all.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q));
  const pick = (user: AdminUser) => (action: Action) => setPending({ action, user });

  const finish = async () => {
    await queryClient.invalidateQueries({ queryKey: USERS_KEY });
    setPending(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <div className="flex flex-1 items-baseline gap-2">
          <h2 className="text-xl font-semibold">Users</h2>
          <span className="font-mono text-xs text-slate-400">{q ? `${shown.length} of ${all.length}` : all.length}</span>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or email"
          aria-label="Search users"
          className={`${inputClass} min-h-10 basis-full sm:basis-72`}
        />
      </div>

      <div className="rounded-xl border border-line bg-white">
        {users.isPending ? (
          <p className="px-5 py-10 text-center text-sm text-slate-400">Loading…</p>
        ) : users.error ? (
          <p className="px-5 py-10 text-center text-sm text-red-600">{users.error.message}</p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-400">
            {q ? `No users match “${search.trim()}”.` : "No users yet."}
          </p>
        ) : narrow ? (
          <div className="divide-y divide-line">
            {shown.map((u) => (
              <div key={u.id} className={`p-3.5 ${isBanned(u) ? "opacity-75" : ""}`}>
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <NameCell user={u} isMe={u.id === me.id} />
                  </div>
                  <RowMenu user={u} isMe={u.id === me.id} onPick={pick(u)} />
                </div>
                <dl className="mt-2.5 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-[13px]">
                  <CardRow label="Sign-in">
                    <Methods user={u} />
                  </CardRow>
                  <CardRow label="Lists">
                    <ListsText user={u} />
                  </CardRow>
                  <CardRow label="Quota">
                    <QuotaText user={u} />
                  </CardRow>
                  <CardRow label="Joined">{dateFmt(u.createdAt)}</CardRow>
                  <CardRow label="Seen">{ago(u.lastSeenAt)}</CardRow>
                  <CardRow label="Status">
                    <StatusBadge user={u} />
                  </CardRow>
                </dl>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-t-xl pb-14 -mb-14">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left font-mono text-[10px] tracking-widest text-slate-500 uppercase">
                  {["User", "Sign-in", "Lists", "Quota", "Joined", "Last seen", "Status"].map((h) => (
                    <th key={h} className="bg-slate-50 px-3 py-2.5 font-medium first:rounded-tl-xl">
                      {h}
                    </th>
                  ))}
                  <th className="w-14 rounded-tr-xl bg-slate-50 px-3 py-2.5" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => (
                  <tr key={u.id} className={`border-t border-line ${isBanned(u) ? "opacity-75" : ""}`}>
                    <td className="max-w-64 px-3 py-2.5">
                      <NameCell user={u} isMe={u.id === me.id} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Methods user={u} />
                    </td>
                    <td
                      className={`px-3 py-2.5 whitespace-nowrap ${u.ownedLists + u.memberLists === 0 ? "text-slate-400" : "text-slate-700"}`}
                    >
                      <ListsText user={u} />
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <QuotaText user={u} />
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{dateFmt(u.createdAt)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{ago(u.lastSeenAt)}</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge user={u} />
                    </td>
                    <td className="px-3 py-2.5">
                      <RowMenu user={u} isMe={u.id === me.id} onPick={pick(u)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pending && <ActionDialog pending={pending} onCancel={() => setPending(null)} onDone={finish} />}
    </div>
  );
}

function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="eyebrow text-slate-400">{label}</dt>
      <dd className="text-slate-700">{children}</dd>
    </>
  );
}

function ActionDialog({ pending, onCancel, onDone }: { pending: Pending; onCancel: () => void; onDone: () => Promise<void> }) {
  const { action, user } = pending;
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState<string>("604800");
  const [quota, setQuota] = useState(String(user.listQuota));
  const run = (call: () => Promise<unknown>) => async () => {
    await call();
    await onDone();
  };

  switch (action) {
    case "setQuota":
      return (
        <ConfirmDialog
          tone="brand"
          title={`Set list quota for ${user.name}`}
          confirmLabel="Save"
          onCancel={onCancel}
          onConfirm={run(async () => {
            const n = Number(quota);
            if (quota.trim() === "" || !Number.isInteger(n) || n < 0 || n > 1000)
              throw new Error("Enter a whole number from 0 to 1000.");
            await api.admin.setQuota(user.id, n);
          })}
        >
          <p>How many lists they may own.</p>
          <label className="mt-3.5 block text-[13px] font-medium text-slate-700">
            List limit
            <input
              type="number"
              min={0}
              max={1000}
              value={quota}
              onChange={(e) => setQuota(e.target.value)}
              className={`${inputClass} mt-1 min-h-10`}
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Default is {DEFAULT_QUOTA}. Lists they already own are never deleted.
            </span>
          </label>
        </ConfirmDialog>
      );
    case "ban":
      return (
        <ConfirmDialog
          title={`Ban ${user.name}?`}
          confirmLabel="Ban user"
          onCancel={onCancel}
          onConfirm={run(() =>
            unwrap(
              authClient.admin.banUser({
                userId: user.id,
                banReason: reason.trim() || undefined,
                banExpiresIn: duration === "forever" ? undefined : Number(duration),
              }),
              "Failed to ban user",
            ),
          )}
        >
          <p>They’re signed out right away and can’t sign in until the ban ends.</p>
          <div className="mt-3.5 grid gap-2.5">
            <label className="text-[13px] font-medium text-slate-700">
              Reason (shown only to admins)
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder="e.g. Spam sign-ups"
                className={`${inputClass} mt-1 resize-y`}
              />
            </label>
            <fieldset>
              <legend className="text-[13px] font-medium text-slate-700">Duration</legend>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                {DURATIONS.map((d) => (
                  <label
                    key={d.value}
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm has-checked:border-brand-500 has-checked:bg-brand-500/5"
                  >
                    <input
                      type="radio"
                      name="ban-duration"
                      value={d.value}
                      checked={duration === d.value}
                      onChange={() => setDuration(d.value)}
                      className="accent-brand-600"
                    />
                    {d.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </ConfirmDialog>
      );
    case "unban":
      return (
        <ConfirmDialog
          tone="brand"
          title={`Unban ${user.name}?`}
          confirmLabel="Unban"
          onCancel={onCancel}
          onConfirm={run(() => unwrap(authClient.admin.unbanUser({ userId: user.id }), "Failed to unban user"))}
        >
          They’ll be able to sign in again.
        </ConfirmDialog>
      );
    case "makeAdmin":
    case "removeAdmin": {
      const make = action === "makeAdmin";
      return (
        <ConfirmDialog
          tone="brand"
          destructive={!make}
          title={make ? `Make ${user.name} an admin?` : `Remove admin from ${user.name}?`}
          confirmLabel={make ? "Make admin" : "Remove admin"}
          onCancel={onCancel}
          onConfirm={run(() =>
            unwrap(authClient.admin.setRole({ userId: user.id, role: make ? "admin" : "user" }), "Failed to change role"),
          )}
        >
          {make
            ? "They’ll be able to ban, delete and promote other users."
            : "They keep their account and lists but lose access to this page."}
        </ConfirmDialog>
      );
    }
    case "delete": {
      return (
        <ConfirmDialog
          title={`Delete ${user.name}?`}
          confirmLabel="Delete user"
          onCancel={onCancel}
          onConfirm={run(() => unwrap(authClient.admin.removeUser({ userId: user.id }), "Failed to delete user"))}
        >
          This permanently deletes {user.name}. Lists they share with others go to the member who joined first. Their other
          lists and every todo in them are deleted. Their memberships in other lists are removed. This can’t be undone.
        </ConfirmDialog>
      );
    }
  }
}

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { signOut, useSession } from "./auth-client";
import { LAST_SIGN_IN_KEY } from "./passkeys";
import { storage } from "./storage";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role?: string | null;
  listQuota?: number;
};

type AuthState =
  | { status: "loading"; user: null }
  | { status: "signed-out"; user: null }
  | { status: "signed-in"; user: AuthUser };

export function useAuth(): AuthState & { signOut: () => Promise<void> } {
  const session = useSession();
  const queryClient = useQueryClient();
  const user = session.data?.user ?? null;

  // Drop per-user server state once the session is gone. Runs after commit, so
  // components that depended on that data are already unmounted. Public queries
  // (like /api/config, which the sign-in page is fetching at this very moment)
  // must survive — clearing everything would cancel them mid-flight.
  useEffect(() => {
    if (!session.isPending && !user) {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "config" });
      // Writes still queued must not go out later, under whoever signs in next.
      queryClient.getMutationCache().clear();
    }
  }, [session.isPending, user, queryClient]);

  const base = session.isPending
    ? { status: "loading" as const, user: null }
    : user
      ? { status: "signed-in" as const, user }
      : { status: "signed-out" as const, user: null };

  const endSession = useCallback(async () => {
    const { error } = await signOut({ fetchOptions: { timeout: 15_000 } }).catch(() => ({ error: { message: "" } }));
    if (error) throw new Error(error.message || "Couldn't reach the server.");
    storage.remove(LAST_SIGN_IN_KEY);
  }, []);

  return { ...base, signOut: endSession };
}

import { passkeyClient } from "@better-auth/passkey/client";
import { adminClient, inferAdditionalFields, magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { Auth } from "../worker/auth";

export const authClient = createAuthClient({
  plugins: [magicLinkClient(), passkeyClient(), adminClient(), inferAdditionalFields<Auth>()],
});

export const { useSession, signIn, signUp, signOut } = authClient;

import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";

import { prisma } from "@/lib/prisma";
import { recordSessionActivity } from "@/lib/presence";

const adapter = PrismaAdapter(prisma);
const getSessionAndUser = adapter.getSessionAndUser;
if (!getSessionAndUser) throw new Error("The Auth.js adapter must support database sessions.");

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: {
    ...adapter,
    async getSessionAndUser(sessionToken) {
      const result = await getSessionAndUser(sessionToken);
      if (result && result.session.expires > new Date()) {
        await recordSessionActivity(sessionToken);
      }
      return result;
    },
  },
  providers: [Google],
  session: {
    strategy: "database",
  },
});
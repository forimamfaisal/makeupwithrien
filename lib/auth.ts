import { betterAuth, type BetterAuthOptions } from "better-auth";

type AuthEnv = {
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
};

export function createAuth(database: NonNullable<BetterAuthOptions["database"]>, env: AuthEnv, localURL?: string) {
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32)
    throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters.");
  const baseURL = env.BETTER_AUTH_URL || localURL;
  if (!baseURL) throw new Error("Set BETTER_AUTH_URL to the public origin.");
  return betterAuth({
    database,
    baseURL,
    secret: env.BETTER_AUTH_SECRET,
    emailAndPassword: { enabled: true },
    trustedOrigins: localURL ? ["http://localhost:5173", "http://127.0.0.1:5173"] : [],
    socialProviders: {
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && {
        google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
      }),
      ...(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && {
        github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET },
      }),
    },
    user: { modelName: "auth_user" },
    account: { modelName: "auth_account" },
    session: { modelName: "auth_session" },
    verification: { modelName: "auth_verification" },
  });
}

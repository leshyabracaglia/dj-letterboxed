/// <reference types="node" />

import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { clerkSetup } from "@clerk/testing/playwright";

// Reads a dotenv file without loading it into the environment (the suite's
// servers shouldn't inherit everything in there). Missing file = nothing.
function readEnv(path: string): Record<string, string | undefined> {
  try {
    return parseEnv(readFileSync(path, "utf8"));
  } catch {
    return {};
  }
}

// The sign-up test goes through Clerk, whose bot protection blocks a
// scripted browser unless it carries a testing token. clerkSetup fetches one
// (into CLERK_TESTING_TOKEN, which the workers inherit) using the dev
// instance's keys: from the environment in CI, else the same files the app
// and API read locally (.env.local beats .env for the app's key, as in Expo).
// Without keys, the sign-up test skips itself and the rest of the suite runs.
export default async function globalSetup() {
  const app = { ...readEnv(".env"), ...readEnv(".env.local") };
  const publishableKey = process.env.CLERK_PUBLISHABLE_KEY ?? app.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const secretKey = process.env.CLERK_SECRET_KEY ?? readEnv("server/.env").CLERK_SECRET_KEY;
  if (!publishableKey || !secretKey) return;
  process.env.CLERK_SECRET_KEY = secretKey;
  await clerkSetup({ publishableKey, secretKey });
}

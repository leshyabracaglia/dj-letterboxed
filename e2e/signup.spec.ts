import { expect, test } from "@playwright/test";

import { setupClerkTestingToken } from "@clerk/testing/playwright";

// Clerk development instances accept any address with a +clerk_test
// subaddress without sending mail, and always take this code for it.
const CLERK_TEST_CODE = "424242";

// Removes the Clerk user a run created, so the dev instance doesn't fill up
// with test accounts. (The e2e database is recreated every run anyway.)
async function deleteClerkUser(email: string) {
  const headers = { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` };
  const res = await fetch(`https://api.clerk.com/v1/users?email_address=${encodeURIComponent(email)}`, { headers });
  if (!res.ok) return;
  const users = (await res.json()) as { id: string }[];
  await Promise.all(
    users.map((user) => fetch(`https://api.clerk.com/v1/users/${user.id}`, { method: "DELETE", headers })),
  );
}

test("a new user signs up by email, keeps the suggested username and lands on the feed", async ({ page }, info) => {
  test.skip(!process.env.CLERK_TESTING_TOKEN, "needs the Clerk dev instance's keys (see e2e/global-setup.ts)");

  const email = `beatboxd-e2e-${info.project.name}-${Date.now()}+clerk_test@example.com`;
  try {
    await setupClerkTestingToken({ page });
    await page.goto("/sign-up");

    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(`E2e-${Date.now()}-pass!`);
    await page.getByRole("checkbox", { name: "I'm 16 or older" }).click();
    await page.getByRole("checkbox", { name: "I agree to the Terms of Service and Privacy Policy" }).click();
    await page.getByRole("button", { name: "Get stamped in" }).click();

    await page.getByLabel("Verification code", { exact: true }).fill(CLERK_TEST_CODE);
    await page.getByRole("button", { name: "Verify" }).click();

    // Onboarding fills in a username and checks it's free; taking it as it is
    // is the whole step.
    await expect(page.getByText("Issue your passport").filter({ visible: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Username", { exact: true })).not.toHaveValue("");
    await expect(page.getByText(/is free$/).filter({ visible: true })).toBeVisible();
    await page.getByRole("button", { name: "Stamp it" }).click();

    await expect(page).toHaveURL(/\/feed$/, { timeout: 30_000 });
    await expect(
      page
        .getByLabel(/^Notifications/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByText("Issue your passport")).toHaveCount(0);

    // Signed in, a night's comment button starts a comment.
    await page.goto("/event/dixon-all-night-long");
    await page.getByRole("link").filter({ hasText: "Seven hours of Dixon at Nowadays", visible: true }).first().click();
    await page
      .getByRole("button", { name: /^Write a comment/ })
      .filter({ visible: true })
      .click();
    await expect(page.getByLabel("Comment", { exact: true })).toBeFocused();
  } finally {
    await deleteClerkUser(email);
  }
});

test("a refused sign-up says why instead of doing nothing", async ({ page }) => {
  test.skip(!process.env.CLERK_TESTING_TOKEN, "needs the Clerk dev instance's keys (see e2e/global-setup.ts)");

  await setupClerkTestingToken({ page });
  await page.goto("/sign-up");
  await page.getByLabel("Email", { exact: true }).fill(`beatboxd-e2e-refused-${Date.now()}+clerk_test@example.com`);
  // Too short for Clerk's password rules, so it's turned down.
  await page.getByLabel("Password", { exact: true }).fill("abc");
  await page.getByRole("checkbox", { name: "I'm 16 or older" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms of Service and Privacy Policy" }).click();
  await page.getByRole("button", { name: "Get stamped in" }).click();

  // Clerk's own reason, shown as an error on the form.
  await expect(page.getByRole("alert").filter({ visible: true }).first()).toContainText(/\w/, { timeout: 30_000 });
  await expect(page.getByLabel("Verification code", { exact: true })).toHaveCount(0);
});

test("forgot password opens ready to type the email", async ({ page }) => {
  await page.goto("/forgot-password");
  await expect(page.getByLabel("Email", { exact: true })).toBeFocused({ timeout: 30_000 });
});

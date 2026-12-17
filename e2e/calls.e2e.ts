/**
 * Calls through the sample phone provider: the flows in the frontend ticket, part C7.
 * The sample provider decides by the number's last digit: 0–5 answer, 6 answers and hangs up after 6 s,
 * 7 no answer, 8 busy, 9 switched off.
 *
 * Refreshing mid-call isn't covered here: sample data lives in the page, so a reload starts it afresh.
 * The app's side of it (rebuilding the call from GET /agents/me) is the same code that runs on every page load.
 */
import { expect, test, type Page } from "@playwright/test";
import { login, outcome } from "./helpers";

const SLOW = { timeout: 15_000 };

/** Opens queue items one by one until one whose number matches, and returns that number. */
const openTaskWithNumber = async (page: Page, digits: RegExp) => {
    await expect(page.locator("li[data-task-id]").first()).toBeVisible();
    const ids = await page.locator("li[data-task-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-task-id")!));
    for (const id of ids) {
        const take = page.locator(`li[data-task-id="${id}"]`).getByRole("button", { name: /^(Call|Resume)$/ });
        if (!(await take.count())) continue;
        await take.click();
        const call = page.getByRole("button", { name: /^Call 0\d{9}$/ });
        await expect(call).toBeVisible();
        const number = (await call.textContent())!.replace(/\D/g, "");
        if (digits.test(number)) return number;
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await expect(call).toHaveCount(0);
    }
    throw new Error(`No task in the queue with a number like ${digits}`);
};

const callState = (page: Page) => page.locator('[aria-live="polite"]').filter({ hasText: /Connecting|Ringing|Connected|On hold|hung up|No answer|Busy|switched off|failed/i }).first();

const sampleControls = async (page: Page) => {
    await page.getByText("Sample phone provider (sample data only)").click();
};

const ringMe = async (page: Page, number = "0549365745") => {
    await page.getByLabel("Sample caller's number").fill(number);
    await page.getByRole("button", { name: "Ring me with an incoming call" }).click();
};

test.describe("calls through the phone system", () => {
    // Real ring times plus a login: a slow machine running two browsers can pass 60 s without anything being wrong.
    test.describe.configure({ timeout: 90_000 });
    test.beforeEach(async ({ page }) => { await login(page, "agent"); await expect(page).toHaveURL(/\/cc\/workspace/); });

    test("outgoing, answered: ringing, connected, hang up, then the outcome", async ({ page }) => {
        await openTaskWithNumber(page, /[0-5]$/);
        await page.getByRole("button", { name: /^Call 0\d{9}$/ }).click();
        await expect(callState(page)).toHaveText("Ringing", SLOW);
        await expect(callState(page)).toHaveText("Connected", SLOW);
        await expect(page.getByText(/^The customer sees 030 2\d{2} 4400 \(Main line\)$/)).toBeVisible();
        await expect(page.getByRole("button", { name: "Save outcome" })).toBeDisabled();
        await expect(page.getByText("Save the outcome once the call has ended.")).toBeVisible();

        await page.getByRole("button", { name: "Hang up" }).first().click();
        await expect(callState(page)).toHaveText("You hung up", SLOW);
        await outcome(page, "Confirmed home delivery").click();
        await page.getByRole("button", { name: "Save outcome" }).click();
        await expect(page.getByText("Outcome saved")).toBeVisible();
    });

    test("outgoing, no answer: the outcome is chosen from the call result", async ({ page }) => {
        await openTaskWithNumber(page, /7$/);
        await page.getByRole("button", { name: /^Call 0\d{9}$/ }).click();
        await expect(callState(page)).toHaveText("No answer", SLOW);
        await expect(outcome(page, "No answer")).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByText("Chosen from the call result. Change it if that's wrong.")).toBeVisible();
        await page.getByRole("button", { name: "Save outcome" }).click();
        await expect(page.getByText(/Will retry at/)).toBeVisible();
    });

    test("incoming: answer, talk, hang up, save", async ({ page }) => {
        await sampleControls(page);
        await ringMe(page);
        const banner = page.getByRole("alertdialog", { name: "Incoming call" });
        await expect(banner).toBeVisible(SLOW);
        await expect(banner).toContainText(/: (Main line|Customer service)/);
        await banner.getByRole("button", { name: "Answer" }).click();
        await expect(banner).toHaveCount(0);
        await expect(callState(page)).toHaveText("Connected", SLOW);
        await expect(page.getByText(/^The customer rang 0\d{2} 2\d{2} 440\d \((Main line|Customer service)\)$/)).toBeVisible();
        await expect(page.getByLabel("My status")).toHaveValue("ON_CALL");

        await page.getByRole("button", { name: "Hang up" }).first().click();
        await expect(callState(page)).toHaveText("You hung up", SLOW);
        await outcome(page, "Question answered").click();
        await page.getByRole("button", { name: "Save outcome" }).click();
        await expect(page.getByText("Outcome saved")).toBeVisible();
        await expect(page.getByLabel("My status")).toHaveValue("AVAILABLE", SLOW);
    });

    test("two missed calls in a row (declined or left ringing) put the agent on break", async ({ page }) => {
        test.setTimeout(90_000);
        await sampleControls(page);
        const banner = page.getByRole("alertdialog", { name: "Incoming call" });

        await ringMe(page, "0549365745");
        await expect(banner).toBeVisible(SLOW);
        await banner.getByRole("button", { name: "Decline" }).click();
        await expect(banner).toHaveCount(0);
        await expect(page.getByLabel("My status")).toHaveValue("AVAILABLE");

        // The next call rings for 20 seconds, then is taken away.
        await ringMe(page, "0209911082");
        await expect(banner).toBeVisible(SLOW);
        await expect(banner).toHaveCount(0, { timeout: 30_000 });
        await expect(page.getByText("You were put on break: missed two calls.")).toBeVisible(SLOW);
        await expect(page.getByLabel("My status")).toHaveValue("BREAK");

        // Back from break: the callers still waiting are offered again.
        await page.getByRole("button", { name: "I'm back" }).click();
        await expect(page.getByLabel("My status")).toHaveValue("AVAILABLE");
        await expect(banner).toBeVisible(SLOW);
    });

    test("provider down: the app says so and falls back to the agent's own phone", async ({ page }) => {
        // Open the task first: its Call button appears once the browser phone is connected. Switching the provider
        // off before that races the phone's start-up, and the panel then offers only the tel: link (no Call button).
        const number = await openTaskWithNumber(page, /\d$/);
        await sampleControls(page);
        await page.getByLabel("The phone provider is down").check();
        await page.getByRole("button", { name: `Call ${number}` }).click();
        await expect(page.getByText(/Call from your phone/)).toBeVisible();
        await expect(page.locator(`a[href="tel:${number}"]`)).toBeVisible();

        await page.getByLabel("The phone provider is down").uncheck();
        await page.getByRole("button", { name: "Try the system again" }).click();
        await expect(page.getByRole("button", { name: `Call ${number}` })).toBeVisible();
    });

    test("changing page mid-call keeps the call in a bar on every page", async ({ page }) => {
        await openTaskWithNumber(page, /[0-5]$/);
        await page.getByRole("button", { name: /^Call 0\d{9}$/ }).click();
        await expect(callState(page)).toHaveText("Connected", SLOW);

        await page.getByRole("link", { name: "Scripts & answers" }).click();
        await expect(page.getByRole("button", { name: "Back to call" })).toBeVisible();
        await expect(page.getByText("Connected")).toBeVisible();

        await page.getByRole("button", { name: "Back to call" }).click();
        await expect(page).toHaveURL(/\/cc\/workspace/);
        await page.getByRole("button", { name: "Hang up" }).first().click();
        await expect(callState(page)).toHaveText("You hung up", SLOW);
        await expect(page.getByText("Save the outcome once the call has ended.")).toHaveCount(0);
        await outcome(page, "Confirmed home delivery").click();
        await expect(page.getByRole("button", { name: "Save outcome" })).toBeEnabled();
    });
});

test.describe("phone width during a call", () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test("incoming banner, call controls and call bar fit at 390 px", async ({ page }) => {
        await login(page, "agent");
        const over = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        await sampleControls(page);
        await ringMe(page);
        const banner = page.getByRole("alertdialog", { name: "Incoming call" });
        await expect(banner).toBeVisible(SLOW);
        expect(await over(), "incoming banner").toBeLessThanOrEqual(0);
        await banner.getByRole("button", { name: "Answer" }).click();
        await expect(callState(page)).toHaveText("Connected", SLOW);
        expect(await over(), "call controls").toBeLessThanOrEqual(0);
        // In-app navigation: a reload would start the sample data afresh.
        await page.getByRole("button", { name: "Open menu" }).click();
        await page.getByRole("link", { name: "Scripts & answers" }).click();
        await expect(page.getByRole("button", { name: "Back to call" })).toBeVisible(SLOW);
        expect(await over(), "call bar").toBeLessThanOrEqual(0);
    });
});

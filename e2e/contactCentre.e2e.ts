/** Contact centre on sample data: the flows in the frontend ticket, part A4. */
import { expect, test } from "@playwright/test";
import { login, nextFailedDelivery, openCc, outcome } from "./helpers";

test.describe("agent", () => {
    test.beforeEach(async ({ page }) => { await login(page, "agent"); await expect(page).toHaveURL(/\/cc\/workspace/); });

    test("missed call: retries later and texts the customer", async ({ page }) => {
        await nextFailedDelivery(page);
        await outcome(page, "No answer").click();
        await page.getByRole("button", { name: "Save outcome" }).click();
        await expect(page.getByText(/Will retry at/)).toBeVisible();
        await expect(page.getByText("SMS", { exact: true })).toBeVisible();
    });

    test("confirmed delivery: the item leaves the queue", async ({ page }) => {
        const id = await nextFailedDelivery(page);
        await outcome(page, "Confirmed home delivery").click();
        await expect(page.getByLabel("Delivery date")).not.toHaveValue("");
        await page.getByRole("button", { name: "Save outcome" }).click();
        await expect(page.getByText("Outcome saved")).toBeVisible();
        await expect(page.locator(`li[data-task-id="${id}"]`)).toHaveCount(0);
    });

    test("complaint: opens a ticket, which is then resolved after speaking to the customer", async ({ page }) => {
        await nextFailedDelivery(page);
        await outcome(page, "Has a complaint").click();
        await page.getByLabel("What's the complaint?").fill("The rider didn't call before coming.");
        await page.getByLabel("Complaint type").selectOption("RIDER_CONDUCT");
        await page.getByRole("button", { name: "Save outcome" }).click();
        const line = page.getByText(/Ticket CC-\d+ opened/);
        await expect(line).toBeVisible();
        const ref = (await line.textContent())!.match(/CC-\d+/)![0];

        await page.getByRole("link", { name: "Complaints" }).click();
        await page.getByLabel("Search tickets").fill(ref);
        await page.getByRole("cell", { name: ref }).click();
        await page.getByText("I spoke to the customer").click();
        await page.getByLabel("Note").fill("Apologised and explained the rider will call first next time.");
        await page.getByRole("button", { name: "Add" }).click();
        await expect(page.getByText("Call logged")).toBeVisible();
        await page.getByRole("button", { name: "Resolve", exact: true }).click();
        await page.getByLabel("How was it resolved?").selectOption({ index: 1 });
        await page.getByLabel("What was done (the customer sees this)").fill("Spoke to the rider and the customer.");
        await page.getByRole("button", { name: "Resolve", exact: true }).last().click();
        await expect(page.getByText("Resolved", { exact: true }).locator("visible=true").first()).toBeVisible();
    });

    test("a refund needs a supervisor", async ({ page }) => {
        await openCc(page, "tickets");
        await page.locator("tbody tr").first().click();
        await page.getByRole("button", { name: "Resolve", exact: true }).click();
        await page.getByLabel("How was it resolved?").selectOption("REFUNDED");
        await page.getByLabel("Amount (GHS)").fill("20");
        await page.getByLabel("What was done (the customer sees this)").fill("Refunded the delivery fee.");
        await expect(page.getByText(/Refunds and compensation need a supervisor/)).toBeVisible();
        await expect(page.getByRole("button", { name: "Resolve", exact: true }).last()).toBeDisabled();
    });

    test("a call survives changing page and refreshing", async ({ page }) => {
        await nextFailedDelivery(page);
        await outcome(page, "No answer").click();
        await page.getByLabel("Notes (optional)").fill("Line was crackling");

        await page.getByRole("link", { name: "Scripts & answers" }).click();
        await page.getByRole("link", { name: "Workspace" }).click();
        await expect(page.getByLabel("Notes (optional)")).toHaveValue("Line was crackling");

        await page.reload();
        await expect(page.getByLabel("Notes (optional)")).toHaveValue("Line was crackling");
        await expect(outcome(page, "No answer")).toHaveAttribute("aria-pressed", "true");
    });

    test("closing an unsaved call asks first", async ({ page }) => {
        await nextFailedDelivery(page);
        await page.getByLabel("Notes (optional)").fill("Half-typed");
        page.once("dialog", (d) => d.dismiss());
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await expect(page.getByLabel("Notes (optional)")).toHaveValue("Half-typed");
    });

    test("keyboard: N takes the next call, a number picks the outcome, Ctrl+Enter saves", async ({ page }) => {
        await page.getByRole("button", { name: /^Failed delivery \d+$/ }).click();
        await page.locator("body").click({ position: { x: 5, y: 5 } });
        await page.keyboard.press("n");
        await expect(page.getByRole("button", { name: "Save outcome" })).toBeVisible();
        const noAnswer = outcome(page, "No answer");
        const key = (await noAnswer.getAttribute("aria-keyshortcuts"))!;
        await page.keyboard.press(key);
        await expect(noAnswer).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Control+Enter");
        await expect(page.getByText("Outcome saved")).toBeVisible();
        await page.keyboard.press("/");
        await expect(page.getByLabel("Find a customer")).toBeFocused();
    });
});

test("supervisor can refund, and reviews a sampled call", async ({ page }) => {
    await login(page, "manager");
    await openCc(page, "tickets");
    await page.locator("tbody tr").first().click();
    await page.getByText("I spoke to the customer").click();
    await page.getByLabel("Note").fill("Agreed a refund of the delivery fee.");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("Call logged")).toBeVisible();
    await page.getByRole("button", { name: "Resolve", exact: true }).click();
    await page.getByLabel("How was it resolved?").selectOption("REFUNDED");
    await page.getByLabel("Amount (GHS)").fill("20");
    await page.getByLabel("What was done (the customer sees this)").fill("Refunded the delivery fee.");
    await page.getByRole("button", { name: "Resolve", exact: true }).last().click();
    await expect(page.getByText("Resolved", { exact: true }).locator("visible=true").first()).toBeVisible();

    await openCc(page, "quality");
    const rows = page.locator("tr", { has: page.getByRole("button", { name: "Review" }) });
    await expect(rows.first()).toBeVisible();
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);
    await rows.first().getByRole("button", { name: "Review" }).click();
    await page.getByLabel("Coaching comments").fill("Good identity check. Summarise the next step before ending.");
    await page.getByRole("button", { name: "Send review" }).click();
    await expect(page.getByText("Review sent to the agent")).toBeVisible();
    await expect(rows).toHaveCount(before - 1);
});

test.describe("roles", () => {
    test("rules are read-only for a manager", async ({ page }) => {
        await login(page, "manager");
        await openCc(page, "rules");
        await expect(page.getByText("These are set by HQ.")).toBeVisible();
        await expect(page.getByLabel("Calls from")).toBeDisabled();
    });

    test("rules are editable for an admin", async ({ page }) => {
        await login(page, "admin");
        await openCc(page, "rules");
        await expect(page.getByLabel("Calls from")).toBeEnabled();
    });

    for (const who of ["rider", "frontdesk"] as const) {
        test(`${who} can't open the contact centre`, async ({ page }) => {
            await login(page, who);
            await page.goto("/cc/workspace");
            await expect(page).not.toHaveURL(/\/cc\//);
        });
    }
});

test.describe("phone width", () => {
    test.use({ viewport: { width: 390, height: 844 } });
    for (const [who, sections] of [
        ["agent", ["workspace", "tickets", "board", "quality", "reports", "knowledge", "templates"]],
        ["admin", ["workspace", "tickets", "board", "calls", "quality", "reports", "knowledge", "templates", "rules"]],
    ] as const) {
        test(`no sideways scroll at 390 px (${who})`, async ({ page }) => {
            await login(page, who);
            for (const s of sections) {
                await openCc(page, s);
                await page.waitForLoadState("networkidle");
                const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
                expect(over, `/cc/${s} scrolls sideways by ${over}px`).toBeLessThanOrEqual(0);
            }
        });
    }
});

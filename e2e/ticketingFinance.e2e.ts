/** Ticketing Hub, phase 7: finance reconciles, decides refunds, reviews shifts and settles; the auditor only reads. */
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("reconciliation finds what doesn't match, and finance asks for a refund of a double payment", async ({ page }) => {
    await login(page, "finance");
    await expect(page).toHaveURL(/\/ticketing\/reconciliation$/);
    for (const kind of ["Paid twice", "Money with no ticket", "Amount differs", "Not yet settled by provider", "Paid after the hold ran out"]) await expect(page.getByText(kind).first()).toBeVisible();
    await page.getByRole("row", { name: /Paid twice/ }).getByRole("button", { name: "Resolve" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("What did you do about it?").fill("Provider confirmed the double charge");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Refund requested/).first()).toBeVisible();
    await expect(page.getByText(/Dealt with by Adwoa Badu/)).toBeVisible();

    // That refund waits for someone else: Adwoa can't approve her own request.
    await page.getByRole("link", { name: "Refunds" }).click();
    await expect(page.getByText("You asked for this one")).toBeVisible();
});

test("approves an officer's refund and reviews a short shift", async ({ page }) => {
    await login(page, "finance");
    await page.getByRole("link", { name: "Refunds" }).click();
    await page.getByRole("row", { name: /Yaw Boakye/ }).getByRole("button", { name: "Approve" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Approve refund" }).click();
    await expect(page.getByText(/Refund approved/).first()).toBeVisible();
    await page.getByRole("combobox", { name: "Show refunds" }).selectOption("APPROVED");
    await expect(page.getByRole("row", { name: /Yaw Boakye/ })).toContainText("Adwoa Badu");

    await page.getByRole("link", { name: "Shift review" }).click();
    const row = page.getByRole("row", { name: /Yaw Boakye/ });
    await expect(row).toContainText("Short GHS 3.50");
    await row.getByRole("button", { name: "Review" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Mark as reviewed" }).click();
    await expect(dialog.getByText(/didn't balance/)).toBeVisible();
    await dialog.getByLabel("Review note").fill("Agreed with Yaw; deducted from wages");
    await dialog.getByRole("button", { name: "Mark as reviewed" }).click();
    await expect(page.getByText("Shift reviewed").first()).toBeVisible();
});

test("exports the money records and corrects one with a linked adjustment", async ({ page }) => {
    await login(page, "finance");
    await page.getByRole("link", { name: "Reports & exports" }).click();
    await expect(page.getByText("Net collected")).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(/^ticketing-.*\.csv$/);
    await page.getByRole("button", { name: "Correct" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Correction/).fill("-5");
    await dialog.getByLabel("Reason").fill("Fare keyed at the old price");
    await dialog.getByRole("button", { name: "Record adjustment" }).click();
    await expect(page.getByText("Fare keyed at the old price")).toBeVisible();
});

test("saves a settlement statement that splits the money", async ({ page }) => {
    await login(page, "finance");
    await page.getByRole("link", { name: "Settlements" }).click();
    await expect(page.getByText("M&M (platform)")).toBeVisible();
    await expect(page.getByText("Transport union")).toBeVisible();
    await page.getByRole("button", { name: "Save statement" }).click();
    await expect(page.getByText("ST-0001").first()).toBeVisible();
});

test("the auditor reads everything but can't change anything", async ({ page }) => {
    await login(page, "auditor");
    await expect(page).toHaveURL(/\/ticketing\/audit-log$/);
    await expect(page.getByText("Switched an account off")).toBeVisible();
    await page.getByRole("link", { name: "Reconciliation" }).click();
    await expect(page.getByText("Paid twice").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Resolve" })).toHaveCount(0);
    await page.getByRole("link", { name: "Refunds" }).click();
    await expect(page.getByRole("row", { name: /Yaw Boakye/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
});

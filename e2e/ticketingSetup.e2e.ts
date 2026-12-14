/** Ticketing Hub, phase 2: the operator administrator sets up the bus company. */
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const asAdmin = async (page: Page, section: string) => {
    await login(page, "admin");
    // A full load also cancels the login page's late second redirect.
    await page.goto(`/ticketing/${section}`);
    await expect(page).toHaveURL(new RegExp(`/ticketing/${section}$`));
};

test("set-up pages are for the administrator only", async ({ page }) => {
    await login(page, "ticketOfficer");
    await expect(page.getByRole("link", { name: "Routes & fares" })).toHaveCount(0);
    await page.goto("/ticketing/staff");
    await expect(page).toHaveURL(/\/ticketing\/overview$/);
});

test("adds a terminal, and the code must be new", async ({ page }) => {
    await asAdmin(page, "terminals");
    await page.getByRole("button", { name: "Add terminal" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Cape Coast (Kotokuraba)");
    await dialog.getByLabel("Code").fill("ACC");
    await dialog.getByLabel("Town").fill("Cape Coast");
    await dialog.getByLabel("Region").fill("Central");
    await dialog.getByRole("button", { name: "Save terminal" }).click();
    await expect(dialog.getByText("Another terminal already uses this code.")).toBeVisible();
    await dialog.getByLabel("Code").fill("CC");
    await dialog.getByRole("button", { name: "Save terminal" }).click();
    await expect(page.getByRole("row", { name: /Cape Coast \(Kotokuraba\)/ })).toBeVisible();
});

test("changes a fare, and every fare is needed", async ({ page }) => {
    await asAdmin(page, "routes");
    await page.getByRole("button", { name: "Fares for ACC-KSI" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Accra (Kaneshie) → Kumasi (Asafo)").fill("");
    await dialog.getByRole("button", { name: "Save fares" }).click();
    await expect(dialog.getByText("Enter a fare from Accra (Kaneshie) to Kumasi (Asafo).")).toBeVisible();
    await dialog.getByLabel("Accra (Kaneshie) → Kumasi (Asafo)").fill("160");
    await dialog.getByRole("button", { name: "Save fares" }).click();
    await expect(page.getByRole("row", { name: /^ACC-KSI/ })).toContainText("GHS 160.00");
});

test("draws a new seat plan by tapping seats", async ({ page }) => {
    await asAdmin(page, "seat-plans");
    await page.getByRole("button", { name: "New seat plan" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Sprinter 2+1");
    await dialog.getByText("Start from a standard shape").click();
    await dialog.getByLabel("Rows").fill("4");
    await dialog.getByLabel("Seats right of aisle").fill("1");
    await dialog.getByLabel("Back row seats").fill("3");
    await dialog.getByRole("button", { name: "Use this shape" }).click();
    await expect(dialog.getByText("15 seats")).toBeVisible();
    // Seat 1 becomes the aisle: one seat fewer, and the rest are numbered again.
    await dialog.getByRole("button", { name: "Seat 1, row 1" }).click();
    await expect(dialog.getByText("14 seats")).toBeVisible();
    await dialog.getByRole("button", { name: "Save seat plan" }).click();
    await expect(page.getByRole("img", { name: "Sprinter 2+1: 14 seats" })).toBeVisible();
});

test("a plan buses use is copied, not changed", async ({ page }) => {
    await asAdmin(page, "seat-plans");
    await page.getByRole("button", { name: "Copy Coach 2+2" }).click();
    await expect(page.getByRole("dialog").getByText("Buses already use this plan")).toBeVisible();
});

test("keeps a ticketing officer from also being finance", async ({ page }) => {
    await asAdmin(page, "staff");
    await page.getByRole("button", { name: "Add staff" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Kofi Badu");
    await dialog.getByLabel("Phone").fill("0244111222");
    await dialog.getByLabel("Ticketing officer").check();
    await dialog.getByLabel("Finance officer").check();
    await expect(dialog.getByRole("alert")).toContainText("approve their own refunds");
    await dialog.getByLabel("Finance officer").uncheck();
    await dialog.getByLabel("Terminal").selectOption({ label: "Kumasi (Asafo)" });
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("row", { name: /Kofi Badu/ })).toContainText("Kumasi (Asafo)");
});

test("refund rules must get smaller the later you cancel", async ({ page }) => {
    await asAdmin(page, "policies");
    await page.getByLabel("Refund (%)").nth(0).fill("50");
    await page.getByLabel("Refund (%)").nth(1).fill("80");
    await page.getByRole("button", { name: "Save policies" }).click();
    await expect(page.getByText("A later cancellation can't get a bigger refund.")).toBeVisible();
});

test("the company admin sets the union levy and bus owners' share", async ({ page }) => {
    await asAdmin(page, "policies");
    await expect(page.getByText(/Set by M&M: commission 2% at the counter/)).toBeVisible();
    await page.getByLabel("Bus owner's share (%)").fill("150");
    await page.getByRole("button", { name: "Save policies" }).click();
    await expect(page.getByText("The owner's share must be from 0 to 100%.")).toBeVisible();
    await page.getByLabel("ID number").selectOption("REQUIRED");
    await page.getByLabel("Union levy per ticket (GHS)").fill("1.5");
    await page.getByLabel("Bus owner's share (%)").fill("65");
    await page.getByRole("button", { name: "Save policies" }).click();
    await expect(page.getByText("Policies saved").first()).toBeVisible();
});

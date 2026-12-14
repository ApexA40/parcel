/** Ticketing Hub on sample data, phase 1: getting in, finding your way, and staying out of other hubs. */
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

const openAccountMenu = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Account menu" }).click();

test("a ticketing officer lands in the Ticketing Hub and sees the company's set-up", async ({ page }) => {
    await login(page, "ticketOfficer");
    await expect(page).toHaveURL(/\/ticketing\/overview$/);
    await expect(page.getByText("Ticketing Hub", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sample Express" })).toBeVisible();
    // Holds two roles, and both are shown.
    await expect(page.getByText(/Your roles: Ticketing officer, Boarding officer/)).toBeVisible();
    await expect(page.getByText("You work at")).toContainText("Accra (Kaneshie)");
    const row = page.getByRole("row", { name: /ACC-KSI/ });
    await expect(row).toContainText("4 h 30 min");
    await expect(row).toContainText("GHS 150.00");
    await expect(page.getByRole("img", { name: "Coach 2+2: 49 seats" })).toBeVisible();
    // Nothing to switch to: ticketing staff have no other hub.
    await openAccountMenu(page);
    await expect(page.getByRole("button", { name: /^Switch to/ })).toHaveCount(0);
});

test("finance covers every terminal", async ({ page }) => {
    await login(page, "finance");
    await expect(page).toHaveURL(/\/ticketing\/reconciliation$/);
    await page.getByRole("link", { name: "Overview" }).click();
    await expect(page.getByText("You cover every terminal.")).toBeVisible();
});

test("an admin switches between the admin dashboard and the Ticketing Hub", async ({ page }) => {
    await login(page, "admin");
    await expect(page).toHaveURL(/\/admin\/dashboard/);
    // The login page sends you to your dashboard a second time 500 ms after signing in. Reload so that late
    // redirect can't undo the switch below.
    await page.goto("/admin/dashboard");
    await openAccountMenu(page);
    await page.getByRole("button", { name: "Switch to Ticketing Hub" }).click();
    await expect(page).toHaveURL(/\/ticketing\/overview$/);
    await expect(page.getByText(/Your roles: Operator administrator/)).toBeVisible();
    // Sales, occupancy and departures by terminal (operator admin US-06).
    await expect(page.getByRole("row", { name: /Accra \(Kaneshie\)/ }).first()).toBeVisible();
    await expect(page.getByText("How each terminal is doing")).toBeVisible();
    await openAccountMenu(page);
    await page.getByRole("button", { name: "Switch to Admin dashboard" }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard/);
});

test("a manager still switches between the Parcel and Delivery hubs, without ticketing", async ({ page }) => {
    await login(page, "manager");
    await page.goto("/parcel/intake");
    await openAccountMenu(page);
    await expect(page.getByRole("button", { name: "Switch to Ticketing Hub" })).toHaveCount(0);
    await page.getByRole("button", { name: "Switch to Delivery Hub" }).click();
    await expect(page).toHaveURL(/\/delivery\//);
});

test("front desk staff can't open the Ticketing Hub", async ({ page }) => {
    await login(page, "frontdesk");
    await page.goto("/ticketing/overview");
    await expect(page).toHaveURL(/\/parcel\/search/);
});

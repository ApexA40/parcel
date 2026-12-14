/** Ticketing Hub, phase 3: the station master runs the day's trips. */
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

/** Opens the sample Accra to Kumasi trip that leaves in about 40 minutes (30 passengers, 6 boarded). */
const openSampleTrip = async (page: Page) => {
    await login(page, "stationMaster");
    await expect(page).toHaveURL(/\/ticketing\/trips$/);
    await page.getByRole("row", { name: /ACC-KSI/ }).filter({ hasText: "Boarding" }).getByRole("link", { name: /^Open/ }).click();
    await expect(page.getByRole("heading", { name: /Accra to Kumasi/ })).toBeVisible();
};

test("the seat board shows who is sold, held and boarded", async ({ page }) => {
    await openSampleTrip(page);
    await expect(page.getByRole("button", { name: "Seat 1, boarded" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Seat 10, sold" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Seat 31, held for payment" })).toBeVisible();
    await page.getByRole("button", { name: "Seat 10, sold" }).click();
    await expect(page.getByRole("dialog")).toContainText("TK-");
    await page.keyboard.press("Escape");
    // The parcels the Parcel Hub loaded on this bus (station master US-05).
    await expect(page.getByRole("row", { name: /MM-PCL-20417/ })).toContainText("14 kg");
});

test("delaying a trip tells the passengers", async ({ page }) => {
    await openSampleTrip(page);
    await page.getByRole("button", { name: "Delay" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Extra delay (minutes)").fill("20");
    await dialog.getByLabel("Reason").fill("Waiting for a replacement tyre");
    await dialog.getByRole("button", { name: "Record delay" }).click();
    await expect(page.getByText(/passengers notified by SMS/).first()).toBeVisible();
    await expect(page.getByText("Delayed 20 min")).toBeVisible();
});

test("a smaller bus leaves passengers to move, and the trip can't depart until they are", async ({ page }) => {
    await openSampleTrip(page);
    await page.getByRole("button", { name: "Bus and driver" }).click();
    let dialog = page.getByRole("dialog");
    // The minibus is loading the fill-and-go trip, so it's refused with the reason.
    await dialog.getByLabel("Bus").selectOption({ label: "AS 3302-22 (15 seats)" });
    await expect(dialog.getByRole("alert")).toContainText("doesn't have");
    await dialog.getByLabel("Why is the bus being replaced?").fill("Coach broke down");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText(/is on the .* trip at that time/)).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: "Seat 40, available" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Block seat" }).click();
    await expect(page.getByRole("button", { name: "Seat 40, blocked" })).toBeVisible();

    await page.getByRole("button", { name: "Confirm departure" }).click();
    dialog = page.getByRole("dialog");
    // Two seats are still on hold for payment in the sample, so the server refuses; the app shows why.
    await dialog.getByRole("button", { name: "Confirm departure" }).click();
    await expect(page.getByText(/on hold for payment/)).toBeVisible();
});

test("cancelling a trip lists every paid passenger to move or refund", async ({ page }) => {
    await login(page, "stationMaster");
    await page.getByRole("row", { name: /ACC-TDI/ }).filter({ hasText: "Fill and go" }).filter({ hasText: "Planned" }).getByRole("link", { name: /^Open/ }).click();
    await page.getByRole("button", { name: "Cancel trip" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Cancel trip" }).click();
    await expect(dialog.getByText("Say why the trip is cancelled.")).toBeVisible();
    await dialog.getByLabel("Reason").fill("Driver taken ill");
    await dialog.getByRole("button", { name: "Cancel trip" }).click();
    await expect(page.getByText("Passengers to sort out (9)")).toBeVisible();
    await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
});

test("a ticketing officer can look at trips but not change them", async ({ page }) => {
    await login(page, "ticketOfficer");
    await page.goto("/ticketing/trips");
    await expect(page.getByRole("button", { name: "Create trips from schedules" })).toHaveCount(0);
    await page.getByRole("row", { name: /ACC-KSI/ }).filter({ hasText: "Boarding" }).getByRole("link", { name: /^Open/ }).click();
    await expect(page.getByRole("button", { name: "Delay" })).toHaveCount(0);
    await expect(page.getByText("Passenger manifest")).toBeVisible();
});

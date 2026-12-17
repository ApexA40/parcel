/** Ticketing Hub, phase 6: the boarding officer at the bus door, luggage handover, and the driver. */
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

/** Opens the sample Accra to Kumasi bus that is boarding now (30 paid, 6 on board). */
const openBus = async (page: Page) => {
    await page.getByRole("link", { name: /^Accra to Kumasi at/ }).click();
    await expect(page.getByRole("heading", { name: /Accra to Kumasi/ })).toBeVisible();
};
/** The reference of the first passenger who hasn't reported yet. */
const firstWaitingRef = async (page: Page) => {
    const list = page.getByRole("region").or(page.locator("section")).filter({ hasText: "Not reported yet" });
    return (await list.locator("td.font-mono.text-xs").first().innerText()).trim();
};

test("checks a ticket once and refuses it the second time", async ({ page }) => {
    await login(page, "boardingOfficer");
    await expect(page).toHaveURL(/\/ticketing\/boarding$/);
    await openBus(page);
    await expect(page.getByText("On board").first()).toBeVisible();
    const ref = await firstWaitingRef(page);
    const box = page.getByLabel(/Scan the QR code/);
    await box.fill(ref);
    await box.press("Enter"); // handheld scanners press Enter after the code
    await expect(page.getByRole("alert")).toContainText("Board:");
    await expect(box).toBeFocused();
    await box.fill(ref);
    await box.press("Enter");
    await expect(page.getByRole("alert")).toContainText(/Don't board.*already been used/);
});

test("refuses a reference that doesn't exist, and undoes a mistaken boarding", async ({ page }) => {
    await login(page, "boardingOfficer");
    await openBus(page);
    await page.getByLabel(/Scan the QR code/).fill("TK-ZZZZZZ-1");
    await page.getByRole("button", { name: "Check" }).click();
    await expect(page.getByRole("alert")).toContainText("No ticket has this reference");

    await page.getByRole("button", { name: "Board", exact: true }).first().click();
    await expect(page.getByRole("alert")).toContainText("Board:");
    await expect(page.getByText("On board (7)")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reason").fill("Scanned the wrong ticket");
    await dialog.getByRole("button", { name: "Mark as not boarded" }).click();
    await expect(page.getByText("On board (6)")).toBeVisible();
});

test("hands luggage over only against the matching ticket", async ({ page }) => {
    // The sample ticketing officer is also a boarding officer, so one login covers both sides.
    await login(page, "ticketOfficer");
    await page.getByRole("link", { name: "Boarding" }).click();
    await openBus(page);
    const ref = await firstWaitingRef(page);
    await page.getByLabel(/Scan the QR code/).fill(ref);
    await page.getByRole("button", { name: "Check" }).click();
    await expect(page.getByRole("alert")).toContainText("Board:");

    await page.getByRole("link", { name: "Find a booking" }).click();
    await page.getByLabel("Ticket reference or phone number").fill(ref);
    await page.getByRole("button", { name: "Find" }).click();
    await page.getByRole("button", { name: "Add luggage" }).click();
    await page.getByRole("dialog").getByLabel("Weight (kg)").fill("12");
    await page.getByRole("dialog").getByLabel("Description").fill("Black bag");
    await page.getByRole("dialog").getByRole("button", { name: "Add and print tag" }).click();
    await expect(page.getByText(/Black bag · 12 kg · free/)).toBeVisible();

    await page.getByRole("link", { name: "Luggage handover" }).click();
    await page.getByLabel("Luggage tag or ticket reference").fill(ref);
    await page.getByRole("button", { name: "Find" }).click();
    await page.getByRole("button", { name: "Hand over" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Passenger's ticket reference").fill("TK-ZZZZZZ-1");
    await dialog.getByRole("button", { name: "Confirm handover" }).click();
    await expect(dialog.getByText("Enter the passenger's ticket reference.")).toBeVisible();
    await dialog.getByLabel("Passenger's ticket reference").fill(ref);
    await dialog.getByRole("button", { name: "Confirm handover" }).click();
    await expect(page.getByText(/^Collected/)).toBeVisible();
});

test("the driver sees their trip without phone numbers and reports a delay", async ({ page }) => {
    await login(page, "driver");
    await expect(page).toHaveURL(/\/ticketing\/my-trips$/);
    await expect(page.getByRole("link", { name: "Trips", exact: true })).toHaveCount(0);
    await page.getByRole("link", { name: /^Accra to Kumasi/ }).filter({ hasText: "Boarding" }).click();
    await expect(page.getByText("Passenger manifest (30)")).toBeVisible();
    await expect(page.getByText(/^0\d{9}$/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Report arrival" })).toHaveCount(0); // not on the road yet
    await page.getByRole("button", { name: "Report a delay" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("About how many minutes late?").fill("25");
    await dialog.getByLabel("What's causing it?").fill("Flat tyre at the depot");
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByText(/Delay of about 25 min: Flat tyre at the depot/)).toBeVisible();
});

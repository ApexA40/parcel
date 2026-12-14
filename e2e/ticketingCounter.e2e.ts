/** Ticketing Hub, phases 4 and 5: the ticketing officer sells at the counter and runs a cashier shift. */
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const tomorrow = () => {
    const d = new Date(Date.now() + 86_400_000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * The sample backend lives in the page, so a full page load starts it afresh. Each test signs in once and then
 * moves around with the sidebar only.
 */
const openShift = async (page: Page, float = "50") => {
    await login(page, "ticketOfficer");
    await page.getByRole("link", { name: "My shift" }).click();
    await page.getByLabel(/Cash in the drawer now/).fill(float);
    await page.getByRole("button", { name: "Open shift" }).click();
    await expect(page.getByText("Cash expected in drawer")).toBeVisible();
};

/** Picks tomorrow's first Accra to Kumasi trip and holds seat 5. */
const holdSeat = async (page: Page) => {
    await page.getByRole("link", { name: "Sell tickets" }).click();
    await page.getByLabel("From").fill("Accra (Kaneshie)");
    await page.getByLabel("To", { exact: true }).fill("Kumasi (Asafo)");
    await page.getByLabel("Date").fill(tomorrow());
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByRole("row", { name: /Accra to Kumasi/ }).first().getByRole("button", { name: "Choose" }).click();
    await page.getByRole("button", { name: "Seat 5, available" }).click();
    await expect(page.getByRole("button", { name: "Seat 5, selected" })).toBeVisible();
    await expect(page.getByText("Total GHS 150.00")).toBeVisible();
    await page.getByRole("button", { name: /Hold 1 seat/ }).click();
    await expect(page.getByText(/Seats held for \d:\d\d/)).toBeVisible();
    await page.getByLabel("Full name").fill("Kofi Asante");
    await page.getByLabel(/^Phone/).fill("0241112222");
};

const sellForCash = async (page: Page) => {
    await holdSeat(page);
    await page.getByLabel("Cash received").fill("200");
    await expect(page.getByText("Change: GHS 50.00")).toBeVisible();
    await page.getByRole("button", { name: "Take cash and issue ticket" }).click();
    await expect(page.getByText("Give change: GHS 50.00")).toBeVisible();
};

test("sells a seat for cash and shows the ticket with its QR code", async ({ page }) => {
    await openShift(page);
    await sellForCash(page);
    const slip = page.getByRole("article", { name: /^Ticket TK-/ });
    await expect(slip).toContainText("Kofi Asante");
    await expect(slip).toContainText("Kumasi (Asafo)");
    await expect(slip.locator("svg")).toBeVisible();
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
});

test("can't take money before the shift is open", async ({ page }) => {
    await login(page, "ticketOfficer");
    await page.getByRole("link", { name: "Sell tickets" }).click();
    await expect(page.getByText(/Your shift isn't open/)).toBeVisible();
});

test("a declined Mobile Money prompt goes back to payment, and cash still works", async ({ page }) => {
    await openShift(page);
    await holdSeat(page);
    await page.getByRole("radio", { name: "Mobile Money" }).check();
    await page.getByLabel("Mobile Money number").fill("0241111113"); // the sample network declines numbers ending 13
    await page.getByRole("button", { name: "Send payment prompt" }).click();
    await expect(page.getByText(/Ask the passenger to enter their PIN/)).toBeVisible();
    await expect(page.getByText(/declined the prompt/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByLabel("Full name")).toHaveValue("Kofi Asante"); // nothing to type again
    await page.getByRole("radio", { name: "Cash" }).check();
    await page.getByLabel("Cash received").fill("150");
    await page.getByRole("button", { name: "Take cash and issue ticket" }).click();
    await expect(page.getByText("Give change: GHS 0.00")).toBeVisible();
});

test("finds the ticket again, adds luggage and cancels it with a refund request", async ({ page }) => {
    await openShift(page);
    await sellForCash(page);
    await page.getByRole("link", { name: "Find a booking" }).click();
    await page.getByLabel("Ticket reference or phone number").fill("0241112222");
    await page.getByRole("button", { name: "Find" }).click();
    await expect(page.getByRole("button", { name: "Change seat" })).toBeVisible();

    await page.getByRole("button", { name: "Add luggage" }).click();
    const bag = page.getByRole("dialog");
    await bag.getByLabel("Weight (kg)").fill("25");
    await bag.getByLabel("Description").fill("Blue suitcase");
    await expect(bag.getByText("Charge: GHS 10.00")).toBeVisible();
    await bag.getByRole("button", { name: "Add and print tag" }).click();
    await expect(page.getByText(/Blue suitcase · 25 kg · GHS 10.00/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Print tag / })).toBeVisible();

    await page.getByRole("button", { name: "Cancel ticket" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reason").fill("Travel plans changed");
    await dialog.getByRole("button", { name: "Cancel ticket" }).click();
    await expect(page.getByText(/sent to finance for approval/).first()).toBeVisible();
    await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
});

test("closing a short drawer needs a note", async ({ page }) => {
    await openShift(page);
    await sellForCash(page);
    await page.getByRole("link", { name: "My shift" }).click();
    await expect(page.getByText("GHS 200.00").first()).toBeVisible(); // 50 float + 150 fare
    await page.getByLabel("Cash you counted").fill("190");
    await page.getByLabel(/Cash handed to/).fill("Ama Serwaa");
    await expect(page.getByText("Short by GHS 10.00")).toBeVisible();
    await page.getByLabel("Why is the drawer different?").fill("Gave too much change");
    await page.getByRole("button", { name: "Close shift" }).click();
    await expect(page.getByText("Shift closed", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Open shift" })).toBeVisible();
});

test("the station master approves free tickets but doesn't sell", async ({ page }) => {
    await login(page, "stationMaster");
    await expect(page.getByRole("link", { name: "Sell tickets" })).toHaveCount(0);
    await page.getByRole("link", { name: "Approvals" }).click();
    await expect(page.getByText("Nothing waiting for approval.")).toBeVisible();
});

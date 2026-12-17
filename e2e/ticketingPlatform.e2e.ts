/** Ticketing Hub, phase 8: the public booking site, M&M's platform administration, and bus cargo in the Parcel Hub. */
import { expect, test, type Page } from "@playwright/test";
import { login } from "./helpers";

const tomorrow = () => {
    const d = new Date(Date.now() + 86_400_000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Searches the public site for tomorrow's Accra to Kumasi buses for two passengers and picks the first. */
const pickBus = async (page: Page) => {
    await page.goto("/book");
    await page.getByLabel("From").fill("Accra (Kaneshie)");
    await page.getByLabel("To", { exact: true }).fill("Kumasi (Asafo)");
    await page.getByLabel("Date").fill(tomorrow());
    await page.getByLabel("Passengers").fill("2");
    await page.getByRole("button", { name: "Find buses" }).click();
    // Two companies run this route, so the passenger can compare them (passenger US-02).
    await expect(page.getByRole("article", { name: /^Coastal Line/ }).first()).toBeVisible();
    const bus = page.getByRole("article", { name: /^Sample Express/ }).first();
    await expect(bus).toContainText("booking fee");
    await bus.getByRole("button", { name: "Choose" }).click();
};

test("a passenger books two seats online without an account and gets QR tickets", async ({ page }) => {
    await pickBus(page);
    await page.getByRole("button", { name: /^Seat \d+, free$/ }).nth(0).click();
    await page.getByRole("button", { name: /^Seat \d+, free$/ }).nth(0).click();
    await page.getByRole("button", { name: "Continue" }).click();
    const names = page.getByLabel("Full name");
    await names.nth(0).fill("Esi Owusu");
    await names.nth(1).fill("Kojo Owusu");
    await page.getByLabel("Phone number").nth(0).fill("0209998881");
    await page.getByLabel("Phone number").nth(1).fill("0209998882");
    await expect(page.getByLabel("Price", { exact: true })).toContainText("GHS 304.00"); // 2 × 150 fare + 2 × 2 fee
    await expect(page.getByText(/hours or more before departure/).first()).toBeVisible();
    const pay = page.getByRole("button", { name: /^Pay GHS/ });
    await expect(pay).toBeDisabled(); // must accept the price and rules first
    await page.getByLabel(/I've read the price/).check();
    await pay.click();
    await expect(page.getByText(/Enter your Mobile Money PIN/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("article", { name: /^Ticket TK-/ })).toHaveCount(2);
});

test("a passenger finds their booking only with the matching phone, then cancels it", async ({ page }) => {
    await pickBus(page);
    await page.getByRole("button", { name: /^Seat \d+, free$/ }).nth(0).click();
    await page.getByRole("button", { name: /^Seat \d+, free$/ }).nth(0).click();
    await page.getByRole("button", { name: "Continue" }).click();
    for (const i of [0, 1]) {
        await page.getByLabel("Full name").nth(i).fill(`Passenger ${i + 1}`);
        await page.getByLabel("Phone number").nth(i).fill(`020999777${i}`);
    }
    await page.getByRole("radio", { name: "Bank card" }).check();
    await page.getByLabel(/I've read the price/).check();
    await page.getByRole("button", { name: /^Pay GHS/ }).click();
    await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible({ timeout: 15_000 });
    const ref = (await page.locator("strong.font-mono").innerText()).split(",")[0].trim();

    // The sample backend lives in the page: move with the link, not a reload, so the booking is still there.
    await page.getByRole("link", { name: "Manage a booking" }).click();
    await page.getByLabel("Ticket reference").fill(ref);
    await page.getByLabel("Phone number used to book").fill("0200000000");
    await page.getByRole("button", { name: "Find booking" }).click();
    await expect(page.getByText("No booking matches this reference and phone number.")).toBeVisible();
    await page.getByLabel("Phone number used to book").fill("0209997770");
    await page.getByRole("button", { name: "Find booking" }).click();
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Cancel booking" }).click();
    await page.getByRole("button", { name: "Cancel booking" }).last().click();
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
    await expect(page.getByText(/being processed/)).toBeVisible();
});

test("the platform administrator adds a bus company and changes the booking fee", async ({ page }) => {
    await login(page, "superAdmin");
    await page.goto("/ticketing/platform");
    await expect(page.getByRole("row", { name: /Sample Express/ })).toBeVisible();
    await page.getByRole("button", { name: "Add bus company" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Northern Star");
    await dialog.getByLabel("Short code").fill("NS");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("row", { name: /Northern Star/ })).toBeVisible();
    // Each company has its own figures and its own M&M fees (platform US-02, US-03).
    const coastal = page.getByRole("row", { name: /Coastal Line/ });
    await expect(coastal).toContainText("2.5% counter");
    await coastal.getByRole("button", { name: "Fees" }).click();
    await page.getByRole("dialog").getByLabel(/Online booking fee per seat/).fill("3");
    await page.getByRole("dialog").getByRole("button", { name: "Save fees" }).click();
    await expect(page.getByText(/Fees saved/).first()).toBeVisible();
    await expect(coastal).toContainText("GHS 3.00 a seat online");
    await expect(page.getByRole("row", { name: /Sample Express/ })).toContainText("GHS 2.00 a seat online");
    await page.getByRole("row", { name: /Sample Express/ }).getByRole("button", { name: "Activity" }).click();
    await expect(page.getByRole("dialog")).toContainText(/Activity at Sample Express/);
});

test("an operator administrator can't open platform administration", async ({ page }) => {
    await login(page, "admin");
    await page.goto("/ticketing/platform");
    await expect(page).not.toHaveURL(/\/ticketing\/platform$/);
});

test("parcel staff load a parcel onto a bus within its cargo space", async ({ page }) => {
    await login(page, "manager");
    await page.goto("/parcel/search");
    await page.getByRole("link", { name: "Bus Cargo" }).click();
    await expect(page.getByRole("heading", { name: "Parcels on bus trips" })).toBeVisible();
    const row = page.getByRole("row").filter({ hasText: "Planned" }).filter({ hasText: /\d+ of \d+ kg free/ }).first();
    await row.getByRole("button", { name: "Open" }).click();
    await page.getByRole("button", { name: "Load a parcel" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Tracking number").fill("PKG-2001");
    await dialog.getByLabel("Weight (kg)").fill("100000");
    await dialog.getByLabel("What it is").fill("Phones");
    await dialog.getByRole("button", { name: "Load" }).click();
    await expect(dialog.getByText(/space is left on this bus/)).toBeVisible();
    await dialog.getByLabel("Weight (kg)").fill("15");
    await dialog.getByRole("button", { name: "Load" }).click();
    await expect(page.getByRole("cell", { name: "PKG-2001" })).toBeVisible();
    await expect(page.getByText(/passenger/i)).toHaveCount(0);
});

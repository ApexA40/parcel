/**
 * Storage Hub in sample mode: a storage-only organisation (Campus Store Ltd) checks a student's items in,
 * puts them on a shelf, then releases them with the one-time code. Sample mode's code is always 123456.
 */
import { expect, test, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

const STORE_ADMIN = "0200000020";
const STOREKEEPER = "0200000021";

/** A tiny valid PNG (4×4 orange) so the photo picker has a real image to shrink. */
const png = (() => {
    const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
    const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(4, 0); ihdr.writeUInt32BE(4, 4); ihdr[8] = 8; ihdr[9] = 2;
    const raw = Buffer.concat(Array.from({ length: 4 }, () => Buffer.from([0, ...Array(4).fill([234, 105, 12]).flat()])));
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
})();

/** Sample data lives in the page's memory, so move around with the app's own links rather than reloading. */
const go = async (page: Page, link: string) => {
    await page.getByRole("complementary").getByRole("link", { name: link }).click();
};

const login = async (page: Page, phone: string) => {
    page.on("request", (r) => { if (/mandmservicescorp/.test(new URL(r.url()).hostname)) throw new Error(`A request went to a real server: ${r.url()}`); });
    await page.goto("/login");
    await page.locator("#phone").fill(phone);
    await page.locator("#password").fill("demo");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
};

test("a storage-only organisation lands on its own dashboard, with no parcel screens", async ({ page }) => {
    await login(page, STORE_ADMIN);
    await expect(page).toHaveURL(/\/storage\/dashboard/);
    await expect(page.getByText("Items in storage")).toBeVisible();
    await page.goto("/parcel/intake");
    await expect(page).toHaveURL(/\/storage\/dashboard/);
});

test("check in, put away and release a student's item", async ({ page }) => {
    await login(page, STOREKEEPER);
    await page.goto("/storage/intake?f=fac-legon");

    // Step 1: the student
    const phone = `024${String(Date.now()).slice(-7)}`;
    await page.getByLabel("Phone number").fill(phone);
    await page.getByLabel("Full name").fill("Esi Test Student");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 2: one item
    await page.locator('input[type="file"]').first().setInputFiles({ name: "bag.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("img", { name: "Photo you just took" })).toBeVisible(); // full-size check before upload
    await page.getByRole("button", { name: "Use photo" }).click();
    await expect(page.getByRole("dialog", { name: "Check the photo" })).toBeHidden();
    await expect(page.locator("main img").first()).toBeVisible();
    await page.getByRole("button", { name: "View whole item" }).click(); // tap to see it large
    await expect(page.getByRole("dialog", { name: "Photo" }).getByRole("img", { name: "Whole item" })).toBeVisible();
    await page.getByRole("button", { name: "Close photo" }).click();
    await page.getByLabel("What is it").selectOption({ index: 1 });
    await page.getByLabel("Size").selectOption({ index: 1 });
    await page.getByLabel("Description").fill("Blue trunk with a yellow tag");
    await page.getByRole("button", { name: "Next" }).click();

    // Step 3: terms and payment
    await page.getByText("The student confirms none of these items are inside").click();
    await page.getByText("The student has read and accepts the terms").click();
    await page.getByLabel("Student types their full name to sign").fill("Esi Test Student");
    await page.getByRole("button", { name: "Save booking" }).click();
    await expect(page.getByText(/Booking SH-\d{4}-\d+ saved/)).toBeVisible();
    const itemRef = (await page.locator("main li .font-mono").first().innerText()).trim();
    expect(itemRef).toMatch(/^SH-LGN/);
    const receipt = new URL((await page.getByRole("link", { name: "Open the receipt page" }).getAttribute("href"))!).pathname;

    // Put away: scan the item, then the shelf (a handheld scanner types the code and presses Enter)
    await go(page, "Put away & move");
    const scanItem = page.getByPlaceholder("Scan the item's label or type its ref");
    await scanItem.fill(itemRef);
    await scanItem.press("Enter");
    await expect(page.getByText("Not put away yet")).toBeVisible();
    const scanShelf = page.getByPlaceholder("Scan the shelf label or type its code (e.g. LA1-R1-S2)");
    await scanShelf.fill("LB1-R2-S2");
    await scanShelf.press("Enter");
    await expect(page.getByText(/Zone B › Room B1 › Rack 2 › Shelf 2/).first()).toBeVisible();

    // Collection: find the booking by phone, take payment, send and enter the code, check ID, sign
    await go(page, "Collection");
    const who = page.getByPlaceholder("Booking ref, student's phone, student ID, or scan an item label");
    await who.fill(phone);
    await who.press("Enter");
    await expect(page.getByText("1. Items being collected")).toBeVisible(); // one open booking opens straight away
    await page.getByLabel(`Collect ${itemRef}`).check();
    await page.getByText("Matches the intake photo").click();
    await page.getByText("Condition as recorded").click();
    await page.getByRole("button", { name: "Record payment" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Record payment" })).toHaveCount(0);
    await page.getByRole("button", { name: "Send code" }).click();
    await expect(page.getByText(/^Sent to /)).toBeVisible();
    await page.getByLabel("Code from the student's phone").fill("123456");
    await page.getByText(/I checked the photo ID/).click();
    await page.getByLabel(/types their full name/).fill("Esi Test Student");
    await page.getByText(/I have received the 1 item/).click();
    await page.getByRole("button", { name: "Release", exact: true }).click();
    await expect(page.getByText(/released/i).first()).toBeVisible();

    // The item can't be released twice
    await go(page, "Find / scan");
    const find = page.getByRole("textbox").first();
    await find.fill(itemRef);
    await find.press("Enter");
    await expect(page.getByText("Released").first()).toBeVisible();

    // The student's receipt (no sign-in needed) shows no staff names or shelf locations.
    // Opened in-page: a fresh load would start the sample data again without this booking.
    await page.evaluate((path) => { window.history.pushState({}, "", path); window.dispatchEvent(new PopStateEvent("popstate")); }, receipt);
    await expect(page.getByText("Hi Esi, your items are safe with us")).toBeVisible();
    await expect(page.getByText("Blue trunk with a yellow tag")).toBeVisible();
    await expect(page.getByText(/Shelf 2|Yaw Mensah/)).toHaveCount(0);
});


test("a stock count reports what's missing from the shelves", async ({ page }) => {
    page.on("dialog", (d) => d.accept());
    await login(page, STORE_ADMIN);
    await page.goto("/storage/counts?f=fac-legon");
    await page.getByRole("checkbox", { name: /Rack Zone A › Room A1 › Rack 1 \(/ }).check();
    await page.getByRole("button", { name: "Start counting" }).click();
    await expect(page.getByText("Scan every item on the shelf")).toBeVisible();
    // Nothing scanned: everything recorded on the rack is reported missing, and nothing is changed automatically.
    await page.getByRole("button", { name: "Finish and see the report" }).click();
    await expect(page.getByText("Discrepancies")).toBeVisible();
    await expect(page.getByText("Missing", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Open exception" }).first()).toBeVisible();
});

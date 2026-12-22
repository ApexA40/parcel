/** Return to sender, on the screen: from a failed delivery to the sender, and from Parcel Search. */
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("a failed delivery goes back to the sender by driver", async ({ page }) => {
    await login(page, "frontdesk");
    await page.getByRole("link", { name: "Returns" }).click();
    const row = page.getByRole("row").filter({ hasText: "Not delivered" }).first();
    const id = (await row.locator("span.font-mono").textContent())!;
    await row.getByRole("button", { name: "Return to sender" }).click();

    // Nothing is sent until the form is complete.
    await page.getByRole("button", { name: "Start return" }).click();
    await expect(page.getByText("Choose how it goes back")).toBeVisible();
    await page.getByLabel("Why is it going back?").selectOption("Recipient can't be reached");
    await page.getByText("Driver takes it to the sender").click();
    await page.getByRole("button", { name: "Start return" }).click();

    const going = page.getByRole("row").filter({ hasText: id });
    await expect(going.getByText("Waiting to leave")).toBeVisible();
    await going.getByRole("button", { name: "Send it off" }).click();
    await page.getByLabel("Driver's name").fill("Kwesi Appiah");
    await page.getByLabel("Driver's phone").fill("0244000111");
    await page.getByLabel("Vehicle number").fill("GT 1-22");
    await page.getByRole("button", { name: "Confirm it left" }).click();
    await expect(going.getByText("On the way back")).toBeVisible();

    await going.getByRole("button", { name: "Hand to sender" }).click();
    await expect(page.getByText("nothing to pay")).toBeVisible();
    await page.getByRole("button", { name: "Confirm handover" }).click();
    await expect(going.getByText("Returned to sender")).toBeVisible();
});

test("a parcel from another station is confirmed on arrival", async ({ page }) => {
    await login(page, "frontdesk");
    await page.getByRole("link", { name: "Returns" }).click();
    await page.getByRole("button", { name: /^Going back/ }).click();
    const row = page.getByRole("row").filter({ hasText: "On the way back" }).first();
    const id = (await row.locator("span.font-mono").textContent())!;
    await row.getByRole("button", { name: "Confirm arrival" }).click();
    await expect(page.getByRole("row").filter({ hasText: id }).getByText("Ready for the sender")).toBeVisible();
});

test("starting from Parcel Search changes the parcel's status there", async ({ page }) => {
    await login(page, "frontdesk");
    await page.getByRole("link", { name: "Parcel Search" }).click();
    const row = page.getByRole("row").filter({ hasText: "Registered" }).first();
    const name = (await row.locator("td").nth(1).locator("p").first().textContent())!;
    await row.getByRole("button", { name: "View" }).click();
    const id = (await page.locator("p.font-mono").first().textContent())!;
    await page.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("button", { name: "Return to Sender" }).click();

    await page.getByLabel("Why is it going back?").selectOption("Sender asked for it back");
    await page.getByText("Sender collects it here").click();
    await expect(page.getByText("has come back as you asked. Collect it at Accra Central.")).toBeVisible();
    await page.getByRole("button", { name: "Start return" }).click();
    await expect(page.getByRole("row").filter({ hasText: id }).getByText("Ready for the sender")).toBeVisible();

    await page.getByRole("link", { name: "Parcel Search" }).click();
    const again = page.getByRole("row").filter({ hasText: name }).filter({ hasText: "Going back to sender" }).first();
    await again.getByRole("button", { name: "View" }).click();
    await expect(page.getByRole("button", { name: "Mark Picked Up" })).toHaveCount(0);
});

test("a manager finds Returns in the Delivery Hub, where they start", async ({ page }) => {
    await login(page, "manager");
    await expect(page).toHaveURL(/\/delivery\//);
    await page.getByRole("link", { name: "Returns" }).click();
    await expect(page).toHaveURL(/\/delivery\/returns$/);
    await expect(page.getByRole("button", { name: /^To decide \(\d+\)$/ })).toBeVisible();

    // Starting from Parcel Search stays in the same hub.
    await page.getByRole("link", { name: "Parcel Search" }).click();
    await page.getByRole("row").filter({ hasText: "Registered" }).first().getByRole("button", { name: "View" }).click();
    await page.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("button", { name: "Return to Sender" }).click();
    await expect(page).toHaveURL(/\/delivery\/returns$/);
    await expect(page.getByRole("button", { name: "Start return" })).toBeVisible();
});

test("deliver again puts a failed delivery back in Package Assignments", async ({ page }) => {
    await login(page, "manager");
    await page.getByRole("link", { name: "Returns" }).click();
    const row = page.getByRole("row").filter({ has: page.getByRole("button", { name: "Deliver again" }) }).first();
    const id = (await row.locator("span.font-mono").textContent())!;
    await page.getByLabel("Search returns").fill(id);
    await expect(page.getByRole("button", { name: "Deliver again" })).toHaveCount(1);
    await page.getByRole("button", { name: "Deliver again" }).click();
    await expect(page.getByText(`${id} is back in Package Assignments`)).toBeVisible();
    await expect(page.getByText("Nothing matches your search.")).toBeVisible();

    await page.getByLabel("Search returns").fill("");
    await page.getByRole("button", { name: /^Going back/ }).click();
    await page.getByRole("button", { name: "History" }).first().click();
    await expect(page.getByText("Return started")).toBeVisible();
});

test("a manager sets a return fee, and it is collected at handover", async ({ page }) => {
    await login(page, "manager");
    await page.getByRole("link", { name: "Returns" }).click();
    await expect(page.getByText("Return fee: GHS 0.00")).toBeVisible();
    await page.getByRole("button", { name: "Change fee" }).click();
    await page.getByLabel("Fee the sender pays (GHS)").fill("20");
    await page.getByRole("button", { name: "Save fee" }).click();
    await expect(page.getByText("Return fee: GHS 20.00")).toBeVisible();

    const row = page.getByRole("row").filter({ hasText: "Not delivered" }).first();
    const id = (await row.locator("span.font-mono").textContent())!;
    await row.getByRole("button", { name: "Return to sender" }).click();
    await page.getByLabel("Why is it going back?").selectOption("Recipient refused the parcel");
    await page.getByText("Sender collects it here").click();
    await expect(page.getByText("because the delivery failed. Collect it at Accra Central. Fee to pay: GHS 20.00.")).toBeVisible();
    await page.getByRole("button", { name: "Start return" }).click();

    const going = page.getByRole("row").filter({ hasText: id });
    await going.getByRole("button", { name: "Hand to sender" }).click();
    await expect(page.getByText("GHS 20.00 to pay")).toBeVisible();
    await page.getByRole("button", { name: "Confirm handover" }).click();
    await expect(page.getByText("Choose how the customer paid")).toBeVisible();
    await page.getByLabel("Paid by").selectOption("CASH");
    await page.getByRole("button", { name: "Confirm handover" }).click();
    await expect(going.getByText("Paid GHS 20.00 of GHS 20.00")).toBeVisible();

    await page.getByRole("link", { name: /Cash-up/i }).click();
    await expect(page.getByText(id).first()).toBeVisible();
});

test("front desk sees the return fee but can't change it", async ({ page }) => {
    await login(page, "frontdesk");
    await page.getByRole("link", { name: "Returns" }).click();
    await expect(page.getByText("Return fee: GHS 0.00")).toBeVisible();
    await expect(page.getByRole("button", { name: "Change fee" })).toHaveCount(0);
    await page.getByRole("button", { name: "Return to sender" }).first().click();
    await expect(page.getByRole("button", { name: "Start return" })).toBeVisible();
    await expect(page.getByLabel("Return fee (GHS)")).toHaveCount(0);
});

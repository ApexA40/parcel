/**
 * Pickup requests are point to point: the rider is sent to the pickup point first, marks the parcel
 * collected, and only then is sent to the recipient.
 */
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("the rider collects a pickup request before delivering it", async ({ page }) => {
    page.on("dialog", (d) => d.accept());
    await login(page, "rider");

    const job = page.locator("article").filter({ hasText: "Kwame Asante" });
    await expect(job).toContainText("Collect from A&C Mall, East Legon");
    await expect(job).toContainText("Then deliver to Ama Nkrumah");
    await expect(job.getByRole("link", { name: "Directions to the pickup point" })).toHaveAttribute("href", /destination=5\.6359,-0\.1576/);
    await expect(job.getByRole("link", { name: "Call the sender" })).toHaveAttribute("href", "tel:+233244112233");

    await job.getByRole("button", { name: "Collected" }).click();
    await expect(page.getByText("Collected. Now deliver to Ama Nkrumah.")).toBeVisible();

    // Now it's an ordinary delivery to the recipient's pin.
    const delivery = page.locator("article").filter({ hasText: "Ama Nkrumah" });
    await expect(delivery).not.toContainText("Collect from");
    await expect(delivery.getByRole("link", { name: "Directions to the drop-off pin" })).not.toHaveAttribute("href", /5\.6359,-0\.1576/);
    await expect(delivery.getByRole("button", { name: "Delivered" })).toBeVisible();
});

test("the route plan collects a pickup request before delivering it", async ({ page }) => {
    await login(page, "manager");
    await page.goto("/parcel/assignments");

    const card = page.locator("div.rounded-lg").filter({ has: page.getByText("Pickup", { exact: true }) }).filter({ hasText: "Collect first from Abena Owusu" }).first();
    await expect(card).toBeVisible();
    const recipient = (await card.locator("span.font-semibold").first().innerText()).trim();
    await card.getByRole("button", { name: /^Select parcel / }).click();
    await page.getByRole("button", { name: /^Select parcel / }).and(page.locator('[aria-pressed="false"]')).first().click();
    await page.getByRole("button", { name: /Continue to Rider Selection \(2\)/ }).click();

    await expect(page.getByText("Loading riders...")).toHaveCount(0);
    await page.locator("div.grid > div.cursor-pointer").filter({ hasNot: page.getByText(/Not cleared to ride|Already assigned/) }).first().click();
    await page.getByRole("button", { name: "Next: plan route" }).click();

    // The plan lists the collection stop, and it comes before the same parcel's delivery.
    const stops = page.locator("ol li").filter({ has: page.locator("span.bg-\\[\\#ea690c\\]") });
    await expect(stops.filter({ hasText: "Collect" })).toHaveCount(1);
    const texts = await stops.allInnerTexts();
    const pickupAt = texts.findIndex((t) => t.includes("Collect") && t.includes("Abena Owusu"));
    const deliveryAt = texts.findIndex((t) => t.includes(recipient) && !t.includes("Collect"));
    expect(pickupAt).toBeGreaterThanOrEqual(0);
    expect(deliveryAt).toBeGreaterThan(pickupAt);
    // The delivery can't be moved ahead of its own collection.
    await expect(page.getByRole("button", { name: `Move ${recipient} earlier` })).toBeDisabled();
});

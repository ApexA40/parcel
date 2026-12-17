/**
 * Rider selection for parcel assignment: the riders load, the fleet rule is explained when it
 * blocks riders, and a cleared rider can be picked.
 */
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("the manager picks a rider for selected parcels", async ({ page }) => {
    await login(page, "manager");
    await page.goto("/parcel/assignments");

    // Tick the first parcel waiting for a rider.
    await page.getByRole("button", { name: /^Select parcel / }).first().click();
    await page.getByRole("button", { name: /Continue to Rider Selection \(1\)/ }).click();

    await expect(page.getByRole("heading", { name: "Select Rider" })).toBeVisible();
    await expect(page.getByText("Loading riders...")).toHaveCount(0);
    await expect(page.getByText("No riders available")).toHaveCount(0);

    // Sample data has riders without a verified inspection, under the default BLOCK rule.
    await expect(page.getByRole("note")).toContainText("because of the fleet rule");
    await expect(page.getByText(/Not cleared to ride/).first()).toBeVisible();

    // A cleared rider can be picked and the next step opens.
    const cleared = page.locator("div.grid > div.cursor-pointer").filter({ hasNot: page.getByText(/Not cleared to ride|Already assigned/) }).first();
    await cleared.click();
    await expect(cleared).toHaveClass(/border-\[#ea690c\]/);
});

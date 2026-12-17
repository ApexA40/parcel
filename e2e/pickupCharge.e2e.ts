/**
 * The station's pickup charge is a minimum the manager sets (any amount, no fixed GHC 10 floor),
 * and Pickup Request starts from it and won't go below it.
 */
import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("the manager sets the minimum pickup charge, and Pickup Request uses it as the floor", async ({ page }) => {
    await login(page, "manager");
    await page.goto("/parcel/branch-settings");
    await page.getByRole("button", { name: "Charges" }).click();

    const amount = page.getByLabel("Minimum charge per pickup (GHC)");
    await expect(amount).toBeVisible();
    await expect(page.getByText("Minimum charge is GHC 10")).toHaveCount(0);
    await amount.fill("7");
    await page.getByRole("button", { name: "Save charges" }).click();
    await expect(page.getByText("Charges saved")).toBeVisible();

    // Move inside the app: a full page load would reset the sample data.
    await page.evaluate(() => { window.history.pushState({}, "", "/parcel/pickup"); window.dispatchEvent(new PopStateEvent("popstate")); });
    const cost = page.locator("#pickupCost");
    await expect(cost).toHaveValue("7");
    await expect(page.getByText("This station's minimum pickup charge (GHC 7.00)")).toBeVisible();

    // Typing works digit by digit (the old GHC 10 floor rejected the "1" of "15").
    await cost.fill("");
    await cost.pressSequentially("15");
    await expect(cost).toHaveValue("15");
    await expect(page.getByText("Raised from the station's minimum of GHC 7.00.")).toBeVisible();

    await cost.fill("5");
    await expect(page.getByText("Below this station's minimum pickup charge of GHC 7.00")).toBeVisible();
});

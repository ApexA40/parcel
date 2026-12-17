/**
 * Modules are separate products: access to the parcel hub doesn't open HR, the contact centre or Storage Hub.
 * In sample data the front desk account (0200000003) has parcels only; the manager (0200000002) has all four.
 */
import { expect, test, type Page } from "@playwright/test";

const login = async (page: Page, phone: string) => {
    await page.goto("/login");
    await page.locator("#phone").fill(phone);
    await page.locator("#password").fill("demo");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
};

test("parcel access alone opens nothing else", async ({ page }) => {
    await login(page, "0200000003");
    await expect(page).toHaveURL(/\/parcel\/search/);
    const nav = page.getByRole("complementary");
    await expect(nav.getByRole("link", { name: "Parcel Intake" }).or(nav.getByRole("link", { name: /Intake/ })).first()).toBeVisible();
    await expect(nav.getByRole("link", { name: /HR Dashboard|Contact Centre|Storage Hub/ })).toHaveCount(0);
    for (const path of ["/hr/dashboard", "/cc/workspace", "/storage/dashboard"]) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/parcel\/search/);
    }
});

test("an admin chooses which modules a person can open", async ({ page }) => {
    await login(page, "0200000001");
    await page.goto("/admin/users");
    await page.getByRole("row", { name: /frontdesk@demo/ }).getByRole("button", { name: "Access for Akosua Boateng" }).click();
    const dialog = page.getByRole("dialog", { name: "Access for Akosua Boateng" });
    await expect(dialog.getByRole("checkbox", { name: /Parcel & delivery/ })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: /^HR/ })).not.toBeChecked();
    await dialog.getByRole("checkbox", { name: /Storage Hub/ }).check();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/Access updated for Akosua Boateng/)).toBeVisible();
    await expect(page.getByRole("row", { name: /frontdesk@demo/ }).getByText("Storage Hub")).toBeVisible();
});

test("a manager with every module can move between them", async ({ page }) => {
    await login(page, "0200000002");
    await page.goto("/hr/dashboard");
    await expect(page).toHaveURL(/\/hr\/dashboard/);
    const nav = page.getByRole("complementary");
    await expect(nav.getByRole("link", { name: "ParcelFlow" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Contact centre" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Storage Hub" })).toBeVisible();
});

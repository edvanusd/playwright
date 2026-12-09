import { test, expect } from "@playwright/test";

test.use({ trace: "off", screenshot: "off", video: "off" });

test("LIVE AUTH: login, navigasi hanya-baca, persistensi sesi, dan logout", async ({ page }) => {
  const username = process.env.CRM_TEST_USERNAME;
  const password = process.env.CRM_TEST_PASSWORD;
  test.skip(!username || !password, "Kredensial QA harus tersedia melalui environment variables.");
  const blockedWrites: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const read = ["GET", "HEAD", "OPTIONS"].includes(request.method());
    const auth = request.method() === "POST" && [
      "/rest/v1/rpc/login_lookup", "/auth/v1/token", "/auth/v1/logout",
    ].includes(path);
    if (read || auth) return route.continue();
    blockedWrites.push(`${request.method()} ${path}`);
    return route.abort("blockedbyclient");
  });

  await test.step("Login nyata dan dashboard tampil", async () => {
    await page.goto("./", { waitUntil: "commit" });
    await expect(page.getByRole("heading", { name: "Masuk ke akun Anda" })).toBeVisible();
    await page.evaluate(({ username, password }) => {
      (document.getElementById("lgUser") as HTMLInputElement).value = username;
      (document.getElementById("lgPass") as HTMLInputElement).value = password;
    }, { username: username!, password: password! });
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "Menu utama" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toContainText("Selamat");
    await expect(page.locator("#login")).toBeHidden();
    await page.evaluate(() => {
      (document.getElementById("lgPass") as HTMLInputElement).value = "";
    });
  });

  const sections = [
    { menu: "Leads", heading: "Leads Masuk" },
    { menu: "Pelanggan", heading: "Daftar Pelanggan" },
    { menu: "Penjualan", heading: "Quotation & Sales Order" },
    { menu: "Produk", heading: "Katalog Produk" },
    { menu: "Laporan", heading: "Laporan Pertumbuhan" },
    { menu: "Pipeline", heading: "Pipeline Peluang" },
  ];
  for (const section of sections) {
    await test.step(`Navigasi ${section.menu}`, async () => {
      const button = page.getByRole("navigation", { name: "Menu utama" })
        .getByRole("button", { name: new RegExp(`^${section.menu}(?:\\s|$)`) });
      await button.scrollIntoViewIfNeeded();
      await button.click();
      await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toHaveText(section.heading);
      await expect(button).toHaveAttribute("aria-current", "page");
    });
  }

  await test.step("Kembali ke Ringkasan", async () => {
    await page.getByRole("navigation", { name: "Menu utama" })
      .getByRole("button", { name: "Ringkasan", exact: true }).click();
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toContainText("Selamat");
  });

  await test.step("Sesi tetap aktif setelah reload", async () => {
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByRole("navigation", { name: "Menu utama" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toContainText("Selamat");
    await expect(page.locator("#login")).toBeHidden();
  });

  await test.step("Logout kembali ke login", async () => {
    const logoutResponse = page.waitForResponse(response =>
      new URL(response.url()).pathname === "/auth/v1/logout" && response.request().method() === "POST");
    await page.getByRole("button", { name: "Keluar", exact: true }).click();
    expect((await logoutResponse).ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Masuk ke akun Anda" })).toBeVisible();
    await expect(page.locator("#app")).toBeHidden();
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  });

  await test.step("Reload setelah logout tidak membuka dashboard", async () => {
    await page.reload({ waitUntil: "commit" });
    await expect(page.getByRole("heading", { name: "Masuk ke akun Anda" })).toBeVisible();
    await expect(page.locator("#app")).toBeHidden();
  });

  await test.step("Tidak ada write CRM atau exception JavaScript", async () => {
    expect(blockedWrites).toEqual([]);
    expect(errors).toEqual([]);
  });
});

import { expect, type Browser, type BrowserContext, type Page, devices } from "@playwright/test";

export const PASSWORD = "Demo@campo2026";

export async function login(browser: Browser, email: string, opts: { mobile?: boolean; org?: string } = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext(opts.mobile ? { ...devices["Pixel 7"], locale: "pt-BR", timezoneId: "America/Sao_Paulo" } : {});
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  if (await page.getByRole("heading", { name: "Selecione a empresa" }).isVisible()) {
    if (!opts.org) throw new Error(`${email} tem mais de uma empresa: informe opts.org`);
    await page.getByRole("button", { name: new RegExp(opts.org) }).click();
  }
  await expect(page).toHaveURL(/\/painel/);
  await expect(page.getByRole("heading", { name: "Selecione a empresa" })).toHaveCount(0);
  return { ctx, page };
}

export async function selectByText(page: Page, label: string, text: string) {
  const select = page.getByLabel(label, { exact: true });
  const value = await select.locator("option", { hasText: text }).first().getAttribute("value");
  if (!value) throw new Error(`Opção "${text}" não encontrada em "${label}"`);
  await select.selectOption(value);
}

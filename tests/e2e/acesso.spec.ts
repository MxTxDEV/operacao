import { expect, test } from "@playwright/test";
import { login, PASSWORD } from "./helpers";

test("conta removida perde o acesso imediatamente (sessão revogada)", async ({ browser }) => {
  const olga = await login(browser, "operadora@demo.campo", { mobile: true });
  await olga.page.goto("/apontamentos");
  await expect(olga.page.getByRole("heading", { level: 1 })).toBeVisible();

  const admin = await login(browser, "admin@demo.campo", { org: "Terraplenagem Horizonte" });
  await admin.page.goto("/configuracoes/membros");
  const row = admin.page.locator("li, tr").filter({ hasText: "operadora@demo.campo" }).first();
  await row.getByRole("button", { name: "Remover acesso" }).click();
  await expect(admin.page.locator("li, tr").filter({ hasText: "operadora@demo.campo" }).first()).toContainText(/Removido/i);

  // A sessão anterior não serve mais.
  await olga.page.goto("/apontamentos");
  await expect(olga.page).toHaveURL(/\/entrar/);
  // E não há empresa para entrar de novo.
  await olga.page.getByLabel("E-mail").fill("operadora@demo.campo");
  await olga.page.getByLabel("Senha").fill(PASSWORD);
  await olga.page.getByRole("button", { name: "Entrar" }).click();
  await expect(olga.page).not.toHaveURL(/\/painel/);
  await olga.ctx.close();
  await admin.ctx.close();
});

test("login com senha errada não revela se o e-mail existe", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ninguem@demo.campo");
  await page.getByLabel("Senha").fill("SenhaErrada123");
  await page.getByRole("button", { name: "Entrar" }).click();
  const alert = page.getByRole("alert").filter({ hasText: /incorret|inválid/i });
  await expect(alert).toBeVisible();
  const msg1 = await alert.innerText();
  await page.getByLabel("E-mail").fill("gestor@demo.campo");
  await page.getByLabel("Senha").fill("SenhaErrada123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(alert).toHaveText(msg1);
  await expect(page).toHaveURL(/\/entrar/);
});

test("rotas protegidas exigem sessão e upload exige mesma origem", async ({ page, request }) => {
  await page.goto("/medicoes");
  await expect(page).toHaveURL(/\/entrar/);
  expect((await request.get("/api/medicoes/qualquer/pdf")).status()).toBe(401);
  const r = await request.post("/api/attachments", { headers: { origin: "https://malicioso.example" }, multipart: { kind: "EVIDENCE_PHOTO", fieldEntryId: "x", file: { name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from("x") } } });
  expect([401, 403]).toContain(r.status());
});

import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { extractText, getDocumentProxy } from "unpdf";
import { login, selectByText } from "./helpers";

/**
 * Fluxo central obrigatório, com banco real, servidor de produção e navegador:
 * operador (celular) cria apontamento com foto → gestor devolve com motivo → operador corrige →
 * gestor aprova → financeiro fecha o período → PDF e CSV conferem com o total → aceite → exportação.
 */
test("fluxo completo: campo → aprovação → medição → PDF/CSV → aceite", async ({ browser }) => {
  const photo = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#8a6a3a" } })
    .jpeg()
    .withExif({ IFD0: { Make: "CelularDeTeste" } })
    .toBuffer();

  // 1) Operador no celular
  const op = await login(browser, "operador@demo.campo", { mobile: true });
  await op.page.goto("/apontamentos/novo");
  await selectByText(op.page, "Obra", "OB-01");
  await selectByText(op.page, "Item de contrato (serviço)", "ATR-M3");
  await op.page.getByLabel(/^Quantidade/).fill("12,5");
  await op.page.getByLabel("Observação").fill("Aterro compactado — lote E2E");
  await op.page.getByTestId("gallery-input").setInputFiles({ name: "frente.jpg", mimeType: "image/jpeg", buffer: photo });
  // Duplo toque no envio não pode duplicar.
  const send = op.page.getByRole("button", { name: "Enviar para aprovação" });
  await send.dblclick();
  await expect(op.page).toHaveURL(/\/apontamentos\/[^/]+\?enviado=1/, { timeout: 30_000 });
  const entryUrl = new URL(op.page.url());
  const entryId = entryUrl.pathname.split("/").pop()!;
  await expect(op.page.getByText("Aterro compactado — lote E2E")).toBeVisible();
  // A foto ficou anexada e é servida sem metadados.
  const photoLink = op.page.locator('a[href^="/api/attachments/"]').first();
  const photoHref = (await photoLink.getAttribute("href"))!;
  const photoRes = await op.page.request.get(photoHref);
  expect(photoRes.status()).toBe(200);
  const served = await photoRes.body();
  expect(served.includes(Buffer.from("CelularDeTeste"))).toBe(false);

  // 2) Gestor devolve com motivo
  const ge = await login(browser, "gestor@demo.campo");
  await ge.page.goto(`/apontamentos/${entryId}`);
  await ge.page.getByRole("button", { name: "Devolver", exact: true }).click();
  await ge.page.getByLabel(/Motivo da devolução/).fill("Volume informado não confere com o romaneio");
  await ge.page.getByRole("button", { name: "Devolver ao operador" }).click();
  await expect(ge.page.getByText("Devolvido").first()).toBeVisible();

  // 3) Operador corrige e reenvia
  await op.page.goto(`/apontamentos/${entryId}`);
  await expect(op.page.getByText("Volume informado não confere com o romaneio").first()).toBeVisible();
  await op.page.getByRole("link", { name: "Corrigir e reenviar" }).click();
  await expect(op.page.getByLabel(/^Quantidade/)).toHaveValue(/^12[,.]5/);
  await op.page.getByLabel(/^Quantidade/).fill("14");
  await op.page.getByRole("button", { name: "Enviar para aprovação" }).click();
  await expect(op.page).toHaveURL(new RegExp(`/apontamentos/${entryId}\\?enviado=1`), { timeout: 30_000 });

  // 4) Gestor aprova a versão 2
  await ge.page.goto(`/apontamentos/${entryId}`);
  await expect(ge.page.getByText(/versão 2/i).first()).toBeVisible();
  await ge.page.getByRole("button", { name: "Aprovar", exact: true }).click();
  await ge.page.getByRole("button", { name: "Confirmar aprovação" }).click();
  await expect(ge.page.getByText("Aprovado").first()).toBeVisible();

  // 5) Financeiro abre a medição do dia, confere e fecha
  const fi = await login(browser, "financeiro@demo.campo");
  await fi.page.goto("/medicoes/nova");
  await selectByText(fi.page, "Contrato", "CT-TER-014");
  // O apontamento usa a data de hoje (padrão do formulário), no fuso da empresa.
  const workDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  await fi.page.getByLabel("Início do período").fill(workDate);
  await fi.page.getByLabel("Fim do período").fill(workDate);
  await fi.page.getByRole("button", { name: "Continuar para conferência" }).click();
  await expect(fi.page).toHaveURL(/\/medicoes\/(?!nova)[^/?]+$/);
  const measurementId = new URL(fi.page.url()).pathname.split("/").pop()!;
  // 14 m³ × R$ 18,50 = R$ 259,00
  await expect(fi.page.getByTestId("measurement-total")).toContainText("259,00");
  await fi.page.getByRole("checkbox", { name: /Conferi 1 lançamento/ }).check();
  await fi.page.getByRole("button", { name: /Fechar medição \(R\$\s259,00\)/ }).click();
  await expect(fi.page.getByRole("button", { name: "Publicar para o cliente" })).toBeVisible();

  // 6) PDF e CSV: conteúdo confere com o total
  const pdfRes = await fi.page.request.get(`/api/medicoes/${measurementId}/pdf`);
  expect(pdfRes.status()).toBe(200);
  expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
  const pdf = await getDocumentProxy(new Uint8Array(await pdfRes.body()));
  const { text } = await extractText(pdf, { mergePages: true });
  expect(text).toContain("ATR-M3");
  expect(text).toContain("259,00");
  expect(text).toMatch(/Página 1 de 1/);
  expect(text).toContain("Construtora Vale Verde");

  const csvRes = await fi.page.request.get(`/api/medicoes/${measurementId}/csv`);
  expect(csvRes.status()).toBe(200);
  const csv = (await csvRes.text()).replace(/^﻿/, "");
  const [header, ...rows] = csv.trim().split("\r\n").map((l) => l.split(";"));
  const iCents = header!.indexOf("valor_centavos");
  const iItem = header!.indexOf("item_codigo");
  expect(iCents).toBeGreaterThan(-1);
  expect(rows).toHaveLength(1);
  expect(rows[0]![iItem]).toBe("ATR-M3");
  expect(rows[0]![iCents]).toBe("25900");
  expect(csv).not.toContain("@demo.campo");

  // 7) Publica, registra o aceite e marca como exportada
  await fi.page.getByRole("button", { name: "Publicar para o cliente" }).click();
  await expect(fi.page.getByRole("button", { name: "Publicar para o cliente" })).toHaveCount(0);
  await fi.page.getByLabel("Responsável no cliente").fill("Eng. Carla Fiscal");
  await fi.page.getByRole("button", { name: "Registrar conferência do cliente" }).click();
  await expect(fi.page.getByText("Eng. Carla Fiscal")).toBeVisible();
  await fi.page.getByRole("button", { name: "Marcar como exportada para faturamento" }).click();
  await expect(fi.page.getByRole("button", { name: "Marcar como exportada para faturamento" })).toHaveCount(0);

  // 8) O cliente leitor vê a medição publicada e baixa o PDF; o apontamento de campo não.
  const cl = await login(browser, "cliente@demo.campo");
  const clientPdf = await cl.page.request.get(`/api/medicoes/${measurementId}/pdf`);
  expect(clientPdf.status()).toBe(200);
  expect((await cl.page.request.get(photoHref)).status()).toBe(404);

  // 9) Usuário de outra empresa não descobre nada.
  // Gestor da empresa 2: sem permissão de medição (403 para qualquer id) e 404 no que a permissão alcança.
  const other = await login(browser, "gestor2@demo.campo");
  expect((await other.page.request.get(`/api/medicoes/${measurementId}/pdf`)).status()).toBe(403);
  expect((await other.page.request.get(`/api/medicoes/inexistente/pdf`)).status()).toBe(403);
  expect((await other.page.request.get(photoHref)).status()).toBe(404);
  // Páginas: com streaming (loading.tsx) o status HTTP é 200, mas o conteúdo é o mesmo de um id inexistente.
  const notFoundText = async (path: string) => {
    await other.page.goto(path);
    return other.page.locator("main").innerText();
  };
  const real = await notFoundText(`/apontamentos/${entryId}`);
  expect(real).toBe(await notFoundText(`/apontamentos/id-que-nao-existe`));
  expect(real).toMatch(/não encontrad/i);
  expect(real).not.toContain("Aterro compactado");
  // Mesma pessoa (admin) atuando como Financeiro na empresa 2: medição da empresa 1 é 404.
  const fin2 = await login(browser, "admin@demo.campo", { org: "Locadora Serra Azul" });
  expect((await fin2.page.request.get(`/api/medicoes/${measurementId}/pdf`)).status()).toBe(404);
  expect((await fin2.page.request.get(`/api/medicoes/${measurementId}/csv`)).status()).toBe(404);
  expect((await fin2.page.request.get(photoHref)).status()).toBe(404);
  await fin2.page.goto(`/medicoes/${measurementId}`);
  await expect(fin2.page.locator("main")).toContainText(/não encontrad/i);
  await expect(fin2.page.locator("main")).not.toContainText("259,00");

  for (const c of [op, ge, fi, cl, other, fin2]) await c.ctx.close();
});

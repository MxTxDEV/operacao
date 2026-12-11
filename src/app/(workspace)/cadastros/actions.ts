"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireContext } from "@/modules/identity/context";
import * as svc from "@/modules/contracts/service";
import { formToObject, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/errors";
import { todayInZone } from "@/lib/dates";

type P = ActionResult<unknown> | null;

export async function createCustomerAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await svc.createCustomer(await requireContext("catalog.manage"), formToObject(fd));
    revalidatePath("/cadastros/clientes");
    return null;
  }, "Cliente criado.");
}

export async function updateCustomerAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await svc.updateCustomer(await requireContext("catalog.manage"), formToObject(fd));
    revalidatePath("/cadastros/clientes");
    return null;
  }, "Cliente atualizado.");
}

export async function createContractAction(_p: P, fd: FormData) {
  const r = await runAction(async () => svc.createContract(await requireContext("catalog.manage"), formToObject(fd)));
  if (r.ok) redirect(`/cadastros/contratos/${r.data.id}`);
  return r;
}

export async function contractStatusAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const raw = formToObject(fd);
    await svc.updateContractStatus(await requireContext("catalog.manage"), raw);
    revalidatePath(`/cadastros/contratos/${raw.contractId}`);
    return null;
  }, "Status do contrato atualizado.");
}

export async function createItemAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const raw = formToObject(fd);
    await svc.createItem(await requireContext("catalog.manage"), raw);
    revalidatePath(`/cadastros/contratos/${raw.contractId}`);
    return null;
  }, "Item criado. Cadastre a tarifa para que ele possa ser medido.");
}

export async function updateItemAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const raw = formToObject(fd);
    await svc.updateItem(await requireContext("catalog.manage"), raw);
    revalidatePath(`/cadastros/contratos/${raw.contractId}`);
    return null;
  }, "Item atualizado.");
}

export async function addRateAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const raw = formToObject(fd);
    await svc.addRate(await requireContext("catalog.manage"), raw);
    revalidatePath(`/cadastros/contratos/${raw.contractId}`);
    return null;
  }, "Nova tarifa registrada. Medições já fechadas não são alteradas.");
}

export async function createJobSiteAction(_p: P, fd: FormData) {
  const r = await runAction(async () => svc.createJobSite(await requireContext("catalog.manage"), formToObject(fd)));
  if (r.ok) redirect(`/cadastros/obras/${r.data.id}`);
  return r;
}

export async function jobSiteActiveAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const raw = formToObject(fd);
    await svc.setJobSiteActive(await requireContext("catalog.manage"), raw);
    revalidatePath(`/cadastros/obras/${raw.jobSiteId}`);
    return null;
  }, "Obra atualizada.");
}

export async function createEquipmentAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await svc.createEquipment(await requireContext("catalog.manage"), formToObject(fd));
    revalidatePath("/cadastros/equipamentos");
    return null;
  }, "Equipamento criado.");
}

export async function equipmentStatusAction(_p: P, fd: FormData) {
  return runAction(async () => {
    await svc.setEquipmentStatus(await requireContext("catalog.manage"), formToObject(fd));
    revalidatePath("/cadastros/equipamentos");
    return null;
  }, "Status atualizado.");
}

export async function createAssignmentAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const raw = formToObject(fd);
    await svc.createAssignment(await requireContext("catalog.manage"), raw);
    revalidatePath(`/cadastros/obras/${raw.jobSiteId}`);
    return null;
  }, "Pessoa alocada na obra.");
}

export async function endAssignmentAction(_p: P, fd: FormData) {
  return runAction(async () => {
    const ctx = await requireContext("catalog.manage");
    await svc.endAssignment(ctx, String(fd.get("assignmentId")), todayInZone(ctx.timezone));
    revalidatePath(`/cadastros/obras/${fd.get("jobSiteId")}`);
    return null;
  }, "Alocação encerrada.");
}

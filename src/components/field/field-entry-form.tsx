"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";
import { formatMinutes } from "@/lib/dates";
import { UNIT_LABEL } from "@/lib/money";
import { saveDraftAction, submitEntryAction } from "@/app/(workspace)/apontamentos/actions";
import { ContractItemPicker, EquipmentPicker, type EquipmentOption, type ItemOption } from "./pickers";
import { EvidenceUploader, uploadWithProgress, validatePhoto, type LocalPhoto, type ServerPhoto } from "./evidence-uploader";
import { SyncBadge, useOnline } from "./sync-badge";

export type FormValues = {
  jobSiteId: string;
  contractItemId: string;
  equipmentId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  breakMinutes: string;
  quantity: string;
  hourmeterStart: string;
  hourmeterEnd: string;
  notes: string;
};

type Props = {
  storageKey: string; // isolado por usuário + empresa
  today: string;
  jobSites: { id: string; name: string; code: string; contractId: string }[];
  items: ItemOption[];
  equipment: EquipmentOption[];
  initial?: { entryId: string; rowVersion: number; values: FormValues; photos: ServerPhoto[]; returnedComment?: string | null };
};

const EMPTY = (today: string): FormValues => ({
  jobSiteId: "",
  contractItemId: "",
  equipmentId: "",
  workDate: today,
  startTime: "",
  endTime: "",
  breakMinutes: "0",
  quantity: "",
  hourmeterStart: "",
  hourmeterEnd: "",
  notes: "",
});

function shiftMinutes(start: string, end: string): { minutes: number; crosses: boolean } | null {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || start === end) return null;
  const toM = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  let d = toM(end) - toM(start);
  const crosses = d <= 0;
  if (crosses) d += 24 * 60;
  return { minutes: d, crosses };
}

export function FieldEntryForm({ storageKey, today, jobSites, items, equipment, initial }: Props) {
  const router = useRouter();
  const online = useOnline();
  const localKey = `cm:draft:${storageKey}:${initial?.entryId ?? "novo"}`;

  const [values, setValues] = useState<FormValues>(initial?.values ?? EMPTY(today));
  const [clientRequestId, setClientRequestId] = useState<string>("");
  const [entryId, setEntryId] = useState<string | undefined>(initial?.entryId);
  const [rowVersion, setRowVersion] = useState<number | undefined>(initial?.rowVersion);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<{ tone: "bad" | "ok" | "warn"; text: string } | null>(null);
  const [busy, setBusy] = useState<null | "save" | "submit">(null);
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [serverPhotos, setServerPhotos] = useState<ServerPhoto[]>(initial?.photos ?? []);
  const [sync, setSync] = useState<"idle" | "saved-local" | "synced" | "pending">(initial ? "synced" : "idle");
  const [restored, setRestored] = useState(false);
  const busyRef = useRef(false);

  // Restaura rascunho local (somente deste usuário/empresa) e gera id idempotente de envio.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(localKey);
      if (raw) {
        const saved = JSON.parse(raw) as { values: FormValues; clientRequestId: string };
        if (!initial) {
          setValues(saved.values);
          setRestored(true);
        }
        setClientRequestId(saved.clientRequestId);
        return;
      }
    } catch {
      /* rascunho local corrompido: ignora */
    }
    setClientRequestId(crypto.randomUUID());
  }, [localKey, initial]);

  // Rascunho automático local (debounce).
  useEffect(() => {
    if (!clientRequestId) return;
    const t = setTimeout(() => {
      localStorage.setItem(localKey, JSON.stringify({ values, clientRequestId, savedAt: Date.now() }));
      setSync((s) => (s === "synced" ? "pending" : s === "idle" ? "saved-local" : s));
    }, 600);
    return () => clearTimeout(t);
  }, [values, clientRequestId, localKey]);

  const site = jobSites.find((s) => s.id === values.jobSiteId) ?? null;
  const item = items.find((i) => i.id === values.contractItemId) ?? null;
  const isHour = item?.unit === "HOUR";
  const shift = shiftMinutes(values.startTime, values.endTime);
  const billable = shift ? shift.minutes - (Number(values.breakMinutes) || 0) : null;

  const set = (k: keyof FormValues) => (v: string) => {
    setValues((s) => ({ ...s, [k]: v }));
    setErrors((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  };

  const totalText = useMemo(() => {
    if (!item) return null;
    if (isHour) {
      if (!shift) return "Informe início e fim";
      if (billable === null || billable <= 0) return "Pausas maiores que a duração";
      return `${formatMinutes(billable)} faturáveis${shift.crosses ? " · turno cruza a meia-noite" : ""}`;
    }
    return values.quantity ? `${values.quantity} ${UNIT_LABEL[item.unit]?.short}` : "Informe a quantidade";
  }, [item, isHour, shift, billable, values.quantity]);

  const addPhotos = (files: File[]) => {
    const next: LocalPhoto[] = [];
    for (const f of files) {
      const err = validatePhoto(f);
      next.push({ localId: crypto.randomUUID(), file: f, preview: URL.createObjectURL(f), status: err ? "error" : "pending", progress: 0, error: err ?? undefined });
    }
    setPhotos((p) => [...p, ...next]);
  };

  const uploadPending = useCallback(
    async (id: string, list: LocalPhoto[]) => {
      let failures = 0;
      for (const p of list) {
        if (p.status === "done" || validatePhoto(p.file)) {
          if (p.status !== "done") failures++;
          continue;
        }
        setPhotos((all) => all.map((x) => (x.localId === p.localId ? { ...x, status: "uploading", progress: 0, error: undefined } : x)));
        try {
          const serverId = await uploadWithProgress(id, p.file, (pr) => setPhotos((all) => all.map((x) => (x.localId === p.localId ? { ...x, progress: pr } : x))));
          setPhotos((all) => all.filter((x) => x.localId !== p.localId));
          setServerPhotos((s) => [...s, { id: serverId, name: p.file.name }]);
        } catch (e) {
          failures++;
          setPhotos((all) => all.map((x) => (x.localId === p.localId ? { ...x, status: "error", error: (e as Error).message } : x)));
        }
      }
      return failures;
    },
    [],
  );

  async function save(): Promise<{ id: string; rowVersion: number } | null> {
    const r = await saveDraftAction({ ...values, entryId, clientRequestId, rowVersion });
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      setMessage({ tone: "bad", text: r.message });
      return null;
    }
    setEntryId(r.data.id);
    setRowVersion(r.data.rowVersion);
    setErrors({});
    setSync("synced");
    return { id: r.data.id, rowVersion: r.data.rowVersion };
  }

  async function onSave() {
    if (busyRef.current) return;
    if (!online) {
      setMessage({ tone: "warn", text: "Sem conexão: o rascunho está guardado neste aparelho. Salve no servidor quando a conexão voltar." });
      return;
    }
    busyRef.current = true;
    setBusy("save");
    setMessage(null);
    try {
      const s = await save();
      if (!s) return;
      const failed = await uploadPending(s.id, photos);
      setMessage(failed ? { tone: "warn", text: `Rascunho salvo, mas ${failed} foto(s) não foram enviadas. Use “Tentar de novo”.` } : { tone: "ok", text: "Rascunho salvo no servidor." });
      if (!initial) {
        // O rascunho passa a existir no servidor: o rascunho local de "novo" não pode ser reaproveitado.
        localStorage.removeItem(localKey);
        router.replace(`/apontamentos/${s.id}/editar`, { scroll: false });
      }
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busyRef.current) return; // evita duplo envio
    if (!online) {
      setMessage({ tone: "warn", text: "Sem conexão. O apontamento NÃO foi enviado; o rascunho está guardado neste aparelho." });
      return;
    }
    busyRef.current = true;
    setBusy("submit");
    setMessage(null);
    try {
      const s = await save();
      if (!s) return;
      const failed = await uploadPending(s.id, photos);
      if (failed) {
        setMessage({ tone: "bad", text: `${failed} foto(s) não foram enviadas. Tente de novo ou remova antes de enviar.` });
        return;
      }
      const r = await submitEntryAction({ entryId: s.id, rowVersion: s.rowVersion });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        setMessage({ tone: "bad", text: r.message });
        return;
      }
      localStorage.removeItem(localKey);
      router.push(`/apontamentos/${s.id}?enviado=1`);
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  async function removeServerPhoto(id: string) {
    const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" });
    if (res.ok) setServerPhotos((s) => s.filter((p) => p.id !== id));
    else setMessage({ tone: "bad", text: (await res.json().catch(() => ({}))).error ?? "Não foi possível remover a foto." });
  }

  function discardLocal() {
    localStorage.removeItem(localKey);
    setValues(EMPTY(today));
    setRestored(false);
    setClientRequestId(crypto.randomUUID());
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 pb-24" noValidate aria-busy={busy !== null}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SyncBadge state={sync} />
        {restored && (
          <span className="text-sm">
            Rascunho recuperado deste aparelho.{" "}
            <button type="button" className="font-semibold underline" onClick={discardLocal}>
              Descartar
            </button>
          </span>
        )}
      </div>
      {initial?.returnedComment && (
        <Alert tone="warn" title="Devolvido pelo gestor">
          {initial.returnedComment}
        </Alert>
      )}
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <section className="space-y-4 rounded-lg border border-line bg-white p-4">
        <Select
          label="Obra"
          name="jobSiteId"
          value={values.jobSiteId}
          onChange={(e) => {
            set("jobSiteId")(e.target.value);
            set("contractItemId")("");
          }}
          error={errors.jobSiteId}
        >
          <option value="">Selecione…</option>
          {jobSites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.code})
            </option>
          ))}
        </Select>
        <Input label="Data do serviço" name="workDate" type="date" max={today} value={values.workDate} onChange={(e) => set("workDate")(e.target.value)} error={errors.workDate} />
        <ContractItemPicker items={items} contractId={site?.contractId ?? null} value={values.contractItemId} onChange={set("contractItemId")} error={errors.contractItemId} />
        {item && (
          <EquipmentPicker equipment={equipment} category={item.equipmentCategory} required={item.requiresEquipment} value={values.equipmentId} onChange={set("equipmentId")} error={errors.equipmentId} />
        )}
      </section>

      {item && (
        <section className="space-y-4 rounded-lg border border-line bg-white p-4">
          <h2 className="font-bold">{isHour ? "Horas trabalhadas" : "Quantidade"}</h2>
          <div className="grid grid-cols-2 gap-3">
            <Input label={isHour ? "Início" : "Início (opcional)"} name="startTime" type="time" value={values.startTime} onChange={(e) => set("startTime")(e.target.value)} error={errors.startTime} />
            <Input label={isHour ? "Fim" : "Fim (opcional)"} name="endTime" type="time" value={values.endTime} onChange={(e) => set("endTime")(e.target.value)} error={errors.endTime} />
          </div>
          {(isHour || values.startTime) && (
            <Input label="Pausas (minutos)" name="breakMinutes" type="number" inputMode="numeric" min={0} step={5} value={values.breakMinutes} onChange={(e) => set("breakMinutes")(e.target.value)} error={errors.breakMinutes} />
          )}
          {!isHour && (
            <Input label={`Quantidade (${UNIT_LABEL[item.unit]?.long})`} name="quantity" inputMode="decimal" placeholder="Ex.: 12,5" value={values.quantity} onChange={(e) => set("quantity")(e.target.value)} error={errors.quantity} />
          )}
          <details className="rounded border border-gray-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold">Horímetro (evidência, opcional)</summary>
            <p className="mt-1 text-xs text-muted">A leitura do horímetro é registrada como evidência e não substitui as horas faturáveis informadas acima.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Input label="Leitura inicial" name="hourmeterStart" inputMode="decimal" value={values.hourmeterStart} onChange={(e) => set("hourmeterStart")(e.target.value)} error={errors.hourmeterStart} />
              <Input label="Leitura final" name="hourmeterEnd" inputMode="decimal" value={values.hourmeterEnd} onChange={(e) => set("hourmeterEnd")(e.target.value)} error={errors.hourmeterEnd} />
            </div>
          </details>
          <p className="rounded bg-gray-100 p-3 text-base font-bold" aria-live="polite">
            Total: {totalText}
          </p>
        </section>
      )}

      <section className="space-y-4 rounded-lg border border-line bg-white p-4">
        <Textarea label="Observação" name="notes" value={values.notes} onChange={(e) => set("notes")(e.target.value)} error={errors.notes} maxLength={2000} />
        <EvidenceUploader
          photos={photos}
          serverPhotos={serverPhotos}
          required={item?.requiresPhoto}
          onAdd={addPhotos}
          onRemoveLocal={(id) => setPhotos((p) => p.filter((x) => x.localId !== id))}
          onRemoveServer={removeServerPhoto}
          onRetry={(id) => setPhotos((p) => p.map((x) => (x.localId === id ? { ...x, status: validatePhoto(x.file) ? "error" : "pending" } : x)))}
          disabled={busy !== null}
        />
        {item?.requiresPhoto && serverPhotos.length + photos.length === 0 && (
          <p className="text-sm font-medium text-amber-900">Sem foto, o apontamento será enviado com pendência e não será aprovado sem justificativa do gestor.</p>
        )}
      </section>

      <div className="fixed inset-x-0 bottom-14 z-20 border-t border-line bg-white p-3 md:static md:border-0 md:bg-transparent md:p-0">
        <div className="mx-auto flex max-w-6xl gap-2">
          <button type="button" onClick={onSave} disabled={busy !== null} className="min-h-12 flex-1 rounded-md border border-gray-500 bg-white px-4 font-semibold disabled:opacity-60 md:flex-none">
            {busy === "save" ? "Salvando…" : "Salvar rascunho"}
          </button>
          <button type="submit" disabled={busy !== null} className="min-h-12 flex-[2] rounded-md bg-accent px-4 font-bold text-white disabled:opacity-60 md:flex-none">
            {busy === "submit" ? "Enviando…" : "Enviar para aprovação"}
          </button>
        </div>
      </div>
    </form>
  );
}

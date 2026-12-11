"use client";
import { useEffect, useRef } from "react";

export type LocalPhoto = {
  localId: string;
  file: File;
  preview: string;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
  error?: string;
  serverId?: string;
};

export type ServerPhoto = { id: string; name: string };

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;

export function validatePhoto(f: File): string | null {
  if (!ALLOWED.includes(f.type)) return "Formato não permitido (use JPEG, PNG ou WebP).";
  if (f.size > MAX_BYTES) return "Arquivo maior que 10 MB.";
  return null;
}

/** Upload com progresso via XHR. Resolve com o id do servidor ou lança Error com mensagem. */
export function uploadWithProgress(entryId: string, file: File, onProgress: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "EVIDENCE_PHOTO");
    fd.append("fieldEntryId", entryId);
    xhr.open("POST", "/api/attachments");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText || "{}");
        if (xhr.status === 201) resolve(body.id);
        else reject(new Error(body.error ?? "Falha no envio"));
      } catch {
        reject(new Error("Falha no envio"));
      }
    };
    xhr.onerror = () => reject(new Error("Sem conexão. Tente novamente."));
    xhr.ontimeout = () => reject(new Error("Tempo esgotado. Tente novamente."));
    xhr.timeout = 120_000;
    xhr.send(fd);
  });
}

export function EvidenceUploader({
  photos,
  serverPhotos,
  onAdd,
  onRemoveLocal,
  onRemoveServer,
  onRetry,
  disabled,
  required,
  max = 10,
}: {
  photos: LocalPhoto[];
  serverPhotos: ServerPhoto[];
  onAdd: (files: File[]) => void;
  onRemoveLocal: (localId: string) => void;
  onRemoveServer: (id: string) => void;
  onRetry: (localId: string) => void;
  disabled?: boolean;
  required?: boolean;
  max?: number;
}) {
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const total = photos.length + serverPhotos.length;
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.preview)), [photos]);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    onAdd(files.slice(0, Math.max(0, max - total)));
  };

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold">
        Fotos de evidência {required ? <span className="text-bad">(obrigatória para este item)</span> : <span className="font-normal text-muted">(opcional)</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled || total >= max} onClick={() => camRef.current?.click()} className="min-h-12 rounded-md border border-gray-500 bg-white px-4 font-semibold disabled:opacity-50">
          📷 Tirar foto
        </button>
        <button type="button" disabled={disabled || total >= max} onClick={() => galRef.current?.click()} className="min-h-12 rounded-md border border-gray-500 bg-white px-4 font-semibold disabled:opacity-50">
          🖼 Galeria
        </button>
        <input ref={camRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={pick} data-testid="camera-input" />
        <input ref={galRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-label="Escolher fotos da galeria" onChange={pick} data-testid="gallery-input" />
      </div>
      <p className="text-xs text-muted">
        Até {max} fotos, 10 MB cada. A localização (GPS) e outros metadados são removidos no servidor.
      </p>
      {(serverPhotos.length > 0 || photos.length > 0) && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {serverPhotos.map((p) => (
            <li key={p.id} className="relative overflow-hidden rounded border border-line bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/attachments/${p.id}`} alt={`Foto ${p.name}`} className="aspect-square w-full object-cover" />
              <p className="px-2 py-1 text-xs font-semibold text-green-900">✓ Enviada</p>
              {!disabled && (
                <button type="button" onClick={() => onRemoveServer(p.id)} className="absolute right-1 top-1 min-h-9 rounded bg-white/90 px-2 text-xs font-semibold">
                  Remover
                </button>
              )}
            </li>
          ))}
          {photos.map((p) => (
            <li key={p.localId} className="relative overflow-hidden rounded border border-line bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.preview} alt={`Prévia ${p.file.name}`} className="aspect-square w-full object-cover" />
              <div className="px-2 py-1 text-xs">
                {p.status === "pending" && <span className="font-semibold text-amber-900">⏳ Pendente de envio</span>}
                {p.status === "uploading" && (
                  <span>
                    Enviando… {p.progress}%
                    <progress className="block w-full" value={p.progress} max={100} aria-label="Progresso do envio" />
                  </span>
                )}
                {p.status === "done" && <span className="font-semibold text-green-900">✓ Enviada</span>}
                {p.status === "error" && (
                  <span className="font-semibold text-bad">
                    ✕ {p.error}{" "}
                    <button type="button" className="underline" onClick={() => onRetry(p.localId)}>
                      Tentar de novo
                    </button>
                  </span>
                )}
              </div>
              {p.status !== "uploading" && p.status !== "done" && (
                <button type="button" onClick={() => onRemoveLocal(p.localId)} className="absolute right-1 top-1 min-h-9 rounded bg-white/90 px-2 text-xs font-semibold">
                  Remover
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

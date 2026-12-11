"use client";
import { useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** Estado de conectividade + sincronização, com texto (não depende só de cor). */
export function SyncBadge({ state }: { state: "saved-local" | "synced" | "pending" | "idle" }) {
  const online = useOnline();
  const text = !online
    ? "Sem conexão · rascunho guardado neste aparelho"
    : state === "pending"
      ? "Pendente de envio"
      : state === "synced"
        ? "Salvo no servidor"
        : state === "saved-local"
          ? "Rascunho guardado neste aparelho"
          : "Online";
  return (
    <p role="status" aria-live="polite" className={`inline-flex items-center gap-2 rounded border px-2 py-1 text-xs font-semibold ${online ? "border-gray-400 bg-white text-ink" : "border-amber-500 bg-amber-50 text-amber-950"}`}>
      <span aria-hidden="true">{online ? "●" : "⚠"}</span>
      {text}
    </p>
  );
}

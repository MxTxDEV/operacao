"use client";
import { ErrorState } from "@/components/ui/card";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      description="Não foi possível carregar esta tela. Seus dados salvos não foram afetados."
      action={
        <button type="button" onClick={reset} className="min-h-11 rounded border border-red-400 bg-white px-4 font-semibold">
          Tentar novamente
        </button>
      }
    />
  );
}

const STEPS = ["Período", "Conferência", "Fechamento"] as const;

/** Indicador de etapas do assistente de medição. */
export function MeasurementWizard({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol className="mb-5 grid grid-cols-3 gap-2 text-sm" aria-label="Etapas da medição">
      {STEPS.map((s, i) => {
        const n = i + 1;
        const state = n < step ? "feito" : n === step ? "atual" : "pendente";
        return (
          <li
            key={s}
            aria-current={n === step ? "step" : undefined}
            className={`rounded border px-3 py-2 font-semibold ${state === "atual" ? "border-accent bg-amber-50" : state === "feito" ? "border-green-600 bg-green-50" : "border-line bg-white text-muted"}`}
          >
            <span aria-hidden="true">{state === "feito" ? "✓ " : `${n}. `}</span>
            {s}
            <span className="sr-only"> ({state})</span>
          </li>
        );
      })}
    </ol>
  );
}

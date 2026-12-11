"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui", padding: 32 }}>
        <h1>Erro inesperado</h1>
        <p>Não foi possível carregar a página. Tente novamente.</p>
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 16px" }}>
          Tentar novamente
        </button>
      </body>
    </html>
  );
}

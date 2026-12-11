import Link from "next/link";

export default function NotFound() {
  return (
    <section className="mx-auto max-w-md p-8 text-center" aria-labelledby="nf-title">
      <h1 id="nf-title" className="text-2xl font-bold">Página não encontrada</h1>
      <p className="mt-2 text-muted">O registro não existe ou você não tem acesso a ele.</p>
      <Link href="/painel" className="mt-6 inline-block rounded bg-accent px-4 py-3 font-semibold text-white">
        Ir para o início
      </Link>
    </section>
  );
}

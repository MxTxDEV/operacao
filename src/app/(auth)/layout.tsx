import { brand } from "@/lib/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-900 p-4">
      <div className="w-full max-w-sm">
        <p className="mb-6 text-center text-2xl font-extrabold text-white">
          <span className="text-amber-500" aria-hidden="true">
            ■{" "}
          </span>
          {brand.productName}
        </p>
        <div className="rounded-xl bg-white p-6 shadow-xl">{children}</div>
        <p className="mt-4 text-center text-xs text-gray-400">{brand.tagline}</p>
      </div>
    </main>
  );
}

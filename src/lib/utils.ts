import { clsx, type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function pageParams(searchParams: { page?: string | string[] }, pageSize = 20) {
  const raw = Array.isArray(searchParams.page) ? searchParams.page[0] : searchParams.page;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(raw ?? "1", 10) || 1));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

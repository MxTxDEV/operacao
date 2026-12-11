import { cn } from "@/lib/utils";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const styles: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-strong border-accent-strong",
  secondary: "bg-white text-ink hover:bg-gray-100 border-line",
  danger: "bg-bad text-white hover:bg-red-800 border-red-900",
  ghost: "bg-transparent text-ink hover:bg-gray-200 border-transparent",
};

export function buttonClass(variant: Variant = "primary", size: "md" | "lg" | "sm" = "md", extra?: string) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-md border font-semibold disabled:cursor-not-allowed disabled:opacity-60",
    size === "lg" ? "min-h-12 px-5 text-base" : size === "sm" ? "min-h-9 px-3 text-sm" : "min-h-11 px-4 text-sm",
    styles[variant],
    extra,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "md" | "lg" | "sm" }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

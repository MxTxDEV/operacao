import { cn } from "@/lib/utils";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const inputClass =
  "block w-full min-h-11 rounded-md border border-gray-400 bg-white px-3 text-base text-ink placeholder:text-gray-500 aria-[invalid=true]:border-bad aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-bad";

type FieldProps = { label: string; name: string; error?: string[] | string; hint?: string; children?: ReactNode };

function errText(e?: string[] | string) {
  return Array.isArray(e) ? e.join(" ") : e;
}

export function FieldWrap({ label, name, error, hint, children }: FieldProps) {
  const err = errText(error);
  return (
    <div className="space-y-1">
      <label htmlFor={name} className="block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && !err && (
        <p id={`${name}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {err && (
        <p id={`${name}-error`} className="text-sm font-medium text-bad" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

export function Input({ label, name, error, hint, className, ...props }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const err = errText(error);
  return (
    <FieldWrap label={label} name={name} error={error} hint={hint}>
      <input
        id={name}
        name={name}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `${name}-error` : hint ? `${name}-hint` : undefined}
        className={cn(inputClass, className)}
        {...props}
      />
    </FieldWrap>
  );
}

export function Select({ label, name, error, hint, className, children, ...props }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const err = errText(error);
  return (
    <FieldWrap label={label} name={name} error={error} hint={hint}>
      <select
        id={name}
        name={name}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `${name}-error` : hint ? `${name}-hint` : undefined}
        className={cn(inputClass, className)}
        {...props}
      >
        {children}
      </select>
    </FieldWrap>
  );
}

export function Textarea({ label, name, error, hint, className, ...props }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const err = errText(error);
  return (
    <FieldWrap label={label} name={name} error={error} hint={hint}>
      <textarea
        id={name}
        name={name}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? `${name}-error` : hint ? `${name}-hint` : undefined}
        className={cn(inputClass, "min-h-24 py-2", className)}
        {...props}
      />
    </FieldWrap>
  );
}

export function Checkbox({ label, name, defaultChecked }: { label: string; name: string; defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-5 w-5 accent-accent" />
      {label}
    </label>
  );
}

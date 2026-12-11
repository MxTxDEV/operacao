// CSV compatível com Excel pt-BR: separador ";", UTF-8 com BOM, CRLF.
// Proteção contra injeção de fórmula: campos de texto iniciados por = + - @ TAB CR recebem apóstrofo.

const DANGEROUS = /^[=+\-@\t\r]/;

export function sanitizeText(value: string): string {
  return DANGEROUS.test(value) ? `'${value}` : value;
}

function quote(value: string): string {
  if (/[";\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export type CsvCell = { kind: "text"; value: string } | { kind: "number"; value: string };

export const text = (value: string | null | undefined): CsvCell => ({ kind: "text", value: value ?? "" });
/** Números já formatados (ex.: "225,00"); não recebem proteção de fórmula para manter o valor numérico. */
export const num = (value: string): CsvCell => {
  if (!/^-?\d+(,\d+)?$/.test(value)) throw new Error(`Número CSV inválido: ${value}`);
  return { kind: "number", value };
};

export function toCsv(headers: readonly string[], rows: CsvCell[][]): string {
  const lines = [headers.map((h) => quote(h)).join(";")];
  for (const row of rows) {
    if (row.length !== headers.length) throw new Error("Linha CSV com número de colunas diferente do cabeçalho");
    lines.push(row.map((c) => quote(c.kind === "text" ? sanitizeText(c.value) : c.value)).join(";"));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

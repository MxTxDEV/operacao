// Datas operacionais são strings "YYYY-MM-DD" no fuso da empresa e persistidas como DATE.
// Instantes são Date em UTC (timestamptz).

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isDateString(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isTimeString(s: string): boolean {
  return TIME_RE.test(s);
}

/** "YYYY-MM-DD" → Date (meia-noite UTC), formato usado pelo Prisma para colunas DATE. */
export function dateOnly(s: string): Date {
  if (!isDateString(s)) throw new Error(`Data inválida: ${s}`);
  return new Date(`${s}T00:00:00.000Z`);
}

/** Date de coluna DATE → "YYYY-MM-DD". */
export function toDateString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(s: string, days: number): string {
  const d = dateOnly(s);
  d.setUTCDate(d.getUTCDate() + days);
  return toDateString(d);
}

export function diffDays(a: string, b: string): number {
  return Math.round((dateOnly(a).getTime() - dateOnly(b).getTime()) / 86_400_000);
}

function partsInZone(instant: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p: Record<string, string> = {};
  for (const part of fmt.formatToParts(instant)) p[part.type] = part.value;
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    second: Number(p.second),
  };
}

/** Deslocamento (ms) do fuso em relação ao UTC naquele instante. */
export function zoneOffsetMs(instant: Date, timeZone: string): number {
  const p = partsInZone(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Data + hora locais no fuso → instante UTC. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  if (!isDateString(date) || !isTimeString(time)) throw new Error("Data/hora inválida");
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let result = guess - zoneOffsetMs(new Date(guess), timeZone);
  // Ajuste para transições de horário de verão.
  const second = guess - zoneOffsetMs(new Date(result), timeZone);
  if (second !== result) result = second;
  return new Date(result);
}

/** Instante UTC → { date, time } no fuso. */
export function utcToZoned(instant: Date, timeZone: string): { date: string; time: string } {
  const p = partsInZone(instant, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, time: `${pad(p.hour)}:${pad(p.minute)}` };
}

export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return utcToZoned(now, timeZone).date;
}

/**
 * Turno com início/fim locais na data de trabalho. Se fim <= início, o turno cruza a meia-noite
 * e termina no dia seguinte. A data operacional continua sendo a data de início.
 */
export function shiftInterval(workDate: string, start: string, end: string, timeZone: string) {
  const startAt = zonedToUtc(workDate, start, timeZone);
  const crossesMidnight = end <= start;
  const endAt = zonedToUtc(crossesMidnight ? addDays(workDate, 1) : workDate, end, timeZone);
  const durationMinutes = Math.round((endAt.getTime() - startAt.getTime()) / 60_000);
  return { startAt, endAt, crossesMidnight, durationMinutes };
}

export function formatDateBR(s: string | Date): string {
  const str = typeof s === "string" ? s : toDateString(s);
  const [y, m, d] = str.split("-");
  return `${d}/${m}/${y}`;
}

export function formatDateTimeBR(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(instant);
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h${String(m).padStart(2, "0")}`;
}

export function monthBounds(date: string): { start: string; end: string } {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start, end: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}` };
}

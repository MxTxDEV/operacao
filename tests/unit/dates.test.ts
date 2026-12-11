import { describe, expect, it } from "vitest";
import { addDays, diffDays, monthBounds, shiftInterval, todayInZone, utcToZoned, zonedToUtc } from "@/lib/dates";

const TZ = "America/Sao_Paulo";

describe("datas operacionais", () => {
  it("converte hora local de São Paulo para UTC", () => {
    expect(zonedToUtc("2026-03-10", "07:00", TZ).toISOString()).toBe("2026-03-10T10:00:00.000Z");
    expect(utcToZoned(new Date("2026-03-11T02:30:00Z"), TZ)).toEqual({ date: "2026-03-10", time: "23:30" });
  });
  it("turno 22:00–06:00 cruza a meia-noite e conta 8h na data de início", () => {
    const s = shiftInterval("2026-03-10", "22:00", "06:00", TZ);
    expect(s.crossesMidnight).toBe(true);
    expect((s.endAt.getTime() - s.startAt.getTime()) / 60000).toBe(480);
    expect(s.startAt.toISOString()).toBe("2026-03-11T01:00:00.000Z");
  });
  it("dia limítrofe: 23:30 local ainda é o mesmo dia operacional", () => {
    expect(todayInZone(TZ, new Date("2026-04-01T02:59:00Z"))).toBe("2026-03-31");
    expect(todayInZone(TZ, new Date("2026-04-01T03:00:00Z"))).toBe("2026-04-01");
  });
  it("aritmética de datas DATE sem fuso", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(diffDays("2026-03-05", "2026-03-01")).toBe(4);
    expect(monthBounds("2026-02-15")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
  });
});

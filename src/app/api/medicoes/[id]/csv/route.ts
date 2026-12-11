import { requireContext } from "@/modules/identity/context";
import { loadExportData } from "@/modules/measurements/export-data";
import { measurementCsv } from "@/modules/measurements/csv";
import { audit } from "@/modules/audit/service";
import { errorResponse } from "@/lib/http";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireContext("measurements.view");
    const { id } = await params;
    const data = await loadExportData(ctx, id);
    const csv = measurementCsv(data);
    await audit(db, ctx, { action: "measurement.csv_downloaded", entityType: "Measurement", entityId: id });
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="medicao-${data.number}-v${data.version}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

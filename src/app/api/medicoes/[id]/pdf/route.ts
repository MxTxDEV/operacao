import { requireContext } from "@/modules/identity/context";
import { loadExportData } from "@/modules/measurements/export-data";
import { measurementPdf } from "@/modules/measurements/pdf";
import { measurementEvidencePhotos } from "@/modules/measurements/service";
import { storage } from "@/modules/files/storage";
import { audit } from "@/modules/audit/service";
import { can } from "@/modules/identity/permissions";
import { errorResponse } from "@/lib/http";
import { db } from "@/lib/db";
import { formatDateBR, toDateString } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireContext("measurements.view");
    const { id } = await params;
    const data = await loadExportData(ctx, id);
    // Anexo de fotos somente para quem gerencia medições (cliente não recebe fotos por padrão).
    const withPhotos = new URL(req.url).searchParams.get("fotos") === "1" && can(ctx.role, "measurements.manage");
    const photos = withPhotos
      ? await Promise.all(
          (await measurementEvidencePhotos(ctx, id)).map(async (p) => ({
            buffer: await storage().getBuffer(p.storageKey),
            caption: `${formatDateBR(toDateString(p.fieldEntry!.workDate))} · ${p.fieldEntry!.jobSite.name}`,
          })),
        )
      : [];
    const pdf = await measurementPdf(data, photos);
    await audit(db, ctx, { action: "measurement.pdf_downloaded", entityType: "Measurement", entityId: id, data: { withPhotos } });
    return new Response(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="medicao-${data.number}-v${data.version}.pdf"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

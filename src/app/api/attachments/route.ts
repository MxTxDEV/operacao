import { requireContext } from "@/modules/identity/context";
import { uploadAttachment } from "@/modules/files/service";
import { assertSameOrigin, errorResponse } from "@/lib/http";
import { invalid } from "@/lib/errors";

export const dynamic = "force-dynamic";

/** Upload multipart: campos `file`, `kind`, e `fieldEntryId` ou `measurementId`. */
export async function POST(req: Request) {
  let requestId: string | undefined;
  try {
    assertSameOrigin(req);
    const ctx = await requireContext();
    requestId = ctx.requestId;
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > 12 * 1024 * 1024) throw invalid("Arquivo muito grande.");
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw invalid("Arquivo ausente.");
    const kind = form.get("kind") === "ACCEPTANCE_EVIDENCE" ? "ACCEPTANCE_EVIDENCE" : "EVIDENCE_PHOTO";
    const out = await uploadAttachment(ctx, {
      kind,
      fieldEntryId: (form.get("fieldEntryId") as string) || undefined,
      measurementId: (form.get("measurementId") as string) || undefined,
      fileName: file.name,
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    return Response.json(out, { status: 201 });
  } catch (e) {
    return errorResponse(e, requestId);
  }
}

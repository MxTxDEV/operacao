import { requireContext } from "@/modules/identity/context";
import { openAttachment, removeAttachment } from "@/modules/files/service";
import { assertSameOrigin, errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Download autorizado por streaming (sem URL pública). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireContext();
    const { id } = await params;
    const f = await openAttachment(ctx, id);
    const download = new URL(req.url).searchParams.get("download") === "1";
    return new Response(f.stream, {
      headers: {
        "content-type": f.mimeType,
        "content-length": String(f.size),
        "content-disposition": `${download ? "attachment" : "inline"}; filename="${f.name}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; img-src 'self'; sandbox",
        etag: `"${f.sha256}"`,
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const ctx = await requireContext();
    const { id } = await params;
    await removeAttachment(ctx, id);
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}

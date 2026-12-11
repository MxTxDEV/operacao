import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "@/lib/db";
import { storage } from "@/modules/files/storage";
import { uploadAttachment } from "@/modules/files/service";
import { acceptInviteNewUser, createInvite, lookupInvite, removeMember, revokeInvite } from "@/modules/identity/members";
import { m3Entry, makeOrg, resetDb, today, type OrgFx } from "../support/fixtures";

const code = (p: Promise<unknown>) => p.then(() => "OK", (e: { code?: string }) => e.code ?? String(e));
let A: OrgFx;

beforeAll(async () => {
  await resetDb();
  A = await makeOrg("u");
});

describe("convites e acesso", () => {
  it("convite é de uso único e revogável; só admin convida", async () => {
    expect(await code(createInvite(A.manager, { email: "novo@teste.local", role: "OPERATOR" }))).toBe("FORBIDDEN");
    const { token } = await createInvite(A.admin, { email: "novo@teste.local", role: "OPERATOR" });
    expect((await lookupInvite(token)).state).toBe("valid");
    await acceptInviteNewUser({ token, name: "Novo Operador", password: "SenhaForte123", confirm: "SenhaForte123" }, "1.1.1.1");
    expect((await lookupInvite(token)).state).toBe("used");
    expect(await code(acceptInviteNewUser({ token, name: "Outro", password: "SenhaForte123", confirm: "SenhaForte123" }, "1.1.1.1"))).toBe("CONFLICT");
    const inv2 = await createInvite(A.admin, { email: "outro@teste.local", role: "FINANCE" });
    await revokeInvite(A.admin, inv2.id);
    expect((await lookupInvite(inv2.token)).state).toBe("revoked");
    // Expirado
    const inv3 = await createInvite(A.admin, { email: "exp@teste.local", role: "FINANCE" });
    await db.invite.update({ where: { id: inv3.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await lookupInvite(inv3.token)).state).toBe("expired");
    expect((await lookupInvite("x".repeat(43))).state).toBe("invalid");
  });

  it("remover acesso encerra vínculo, alocações e sessões imediatamente", async () => {
    await db.session.create({ data: { id: "s1", token: "tok-removido", userId: A.operator.userId, expiresAt: new Date(Date.now() + 86400000) } });
    await removeMember(A.admin, A.operator.membershipId);
    const m = await db.membership.findUniqueOrThrow({ where: { id: A.operator.membershipId } });
    expect(m.status).toBe("REMOVED");
    expect(await db.session.count({ where: { userId: A.operator.userId } })).toBe(0);
    expect(await db.jobAssignment.count({ where: { membershipId: A.operator.membershipId, active: true } })).toBe(0);
    // A resolução de contexto só considera vínculos ACTIVE (mesma consulta de getMemberships).
    expect(await db.membership.count({ where: { userId: A.operator.userId, status: "ACTIVE" } })).toBe(0);
    expect(await code(removeMember(A.admin, A.admin.membershipId))).toBe("FORBIDDEN");
  });
});

describe("upload de evidências", () => {
  let entryId: string;
  beforeAll(async () => {
    const { makeMember } = await import("../support/fixtures");
    A.operator = await makeMember(A.org.id, "OPERATOR");
    const cat = await import("@/modules/contracts/service");
    await cat.createAssignment(A.admin, { jobSiteId: A.site.id, membershipId: A.operator.membershipId, siteRole: "OPERATOR", startDate: A.start });
    entryId = (await m3Entry(A, today(), "1")).id;
  });

  it("recusa SVG, HTML disfarçado, vazio e PDF como foto", async () => {
    const up = (bytes: Buffer, fileName: string) => code(uploadAttachment(A.operator, { kind: "EVIDENCE_PHOTO", fieldEntryId: entryId, fileName, bytes }));
    expect(await up(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "a.svg")).toBe("VALIDATION");
    expect(await up(Buffer.from("<html><body>oi</body></html>      "), "foto.jpg")).toBe("VALIDATION");
    expect(await up(Buffer.alloc(0), "vazio.jpg")).toBe("VALIDATION");
    expect(await up(Buffer.from("%PDF-1.4\n%%EOF\n        "), "doc.pdf")).toBe("VALIDATION");
    expect(await up(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]), "corrompida.jpg")).toBe("VALIDATION");
    expect(await db.attachment.count({ where: { fieldEntryId: entryId, status: "READY" } })).toBe(0);
  });

  it("aceita JPEG, remove EXIF/GPS e guarda com chave opaca", async () => {
    const withExif = await sharp({ create: { width: 80, height: 60, channels: 3, background: "#4a7" } })
      .jpeg()
      .withExif({ IFD0: { Make: "CameraTeste", Model: "X1" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "23/1 33/1 0/1" } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    const r = await uploadAttachment(A.operator, { kind: "EVIDENCE_PHOTO", fieldEntryId: entryId, fileName: "../../IMG_0001.JPG", bytes: withExif });
    const a = await db.attachment.findUniqueOrThrow({ where: { id: r.id } });
    expect(a.status).toBe("READY");
    expect(a.storageKey).not.toContain("IMG");
    expect(a.originalName).toBe("IMG_0001.jpg");
    const stored = await storage().getBuffer(a.storageKey);
    const meta = await sharp(stored).metadata();
    expect(meta.exif).toBeUndefined();
    expect(stored.includes(Buffer.from("CameraTeste"))).toBe(false);
  });

  it("outro operador não anexa no apontamento alheio", async () => {
    const { makeMember } = await import("../support/fixtures");
    const other = await makeMember(A.org.id, "OPERATOR");
    const jpeg = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).jpeg().toBuffer();
    expect(await code(uploadAttachment(other, { kind: "EVIDENCE_PHOTO", fieldEntryId: entryId, fileName: "x.jpg", bytes: jpeg }))).toBe("NOT_FOUND");
  });
});

describe("limpeza de órfãos", () => {
  it("remove uploads PENDING antigos e preserva os prontos", async () => {
    const { cleanupOrphans } = await import("@/modules/files/cleanup");
    const key = `org/${A.org.id.toLowerCase()}/orfao0000000000000000`;
    await storage().put(key, Buffer.from("x"), "image/jpeg");
    const orphan = await db.attachment.create({
      data: { orgId: A.org.id, kind: "EVIDENCE_PHOTO", status: "PENDING", storageKey: key, mimeType: "image/jpeg", sizeBytes: 1, sha256: "0".repeat(64), originalName: "x.jpg", uploadedById: A.operator.userId, createdAt: new Date(Date.now() - 48 * 3600_000) },
    });
    const ready = await db.attachment.count({ where: { orgId: A.org.id, status: "READY" } });
    const r = await cleanupOrphans(24);
    expect(r.removed).toBeGreaterThanOrEqual(1);
    expect(await db.attachment.findUnique({ where: { id: orphan.id } })).toBeNull();
    await expect(storage().getBuffer(key)).rejects.toThrow();
    expect(await db.attachment.count({ where: { orgId: A.org.id, status: "READY" } })).toBe(ready);
  });
});

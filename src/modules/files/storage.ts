import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { env } from "@/lib/env";

/** Adaptador de armazenamento privado. Nunca exposto como diretório estático. */
export interface StorageAdapter {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number }>;
  getBuffer(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  check(): Promise<void>;
}

const KEY_RE = /^[a-z0-9][a-z0-9/_-]{8,200}$/;
function assertKey(key: string) {
  if (!KEY_RE.test(key) || key.includes("..")) throw new Error("Chave de armazenamento inválida");
}

class LocalStorage implements StorageAdapter {
  constructor(private readonly root: string) {}
  private file(key: string) {
    assertKey(key);
    const p = path.resolve(this.root, key);
    if (!p.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Caminho inválido");
    return p;
  }
  async put(key: string, body: Buffer) {
    const p = this.file(key);
    await mkdir(path.dirname(p), { recursive: true, mode: 0o700 });
    const tmp = `${p}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(tmp, body, { mode: 0o600 });
    await rename(tmp, p);
  }
  async get(key: string) {
    const p = this.file(key);
    const s = await stat(p);
    const stream = Readable.toWeb(createReadStream(p)) as ReadableStream<Uint8Array>;
    return { stream, size: s.size };
  }
  async getBuffer(key: string) {
    const { readFile } = await import("node:fs/promises");
    return readFile(this.file(key));
  }
  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }
  async check() {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    // Confirma permissão de escrita (volume montado com dono errado falharia só no primeiro upload).
    const probe = path.join(this.root, `.ready-${process.pid}`);
    await writeFile(probe, "ok", { mode: 0o600 });
    await rm(probe, { force: true });
  }
}

class S3Storage implements StorageAdapter {
  private clientPromise: Promise<import("@aws-sdk/client-s3").S3Client>;
  constructor(private readonly bucket: string) {
    this.clientPromise = import("@aws-sdk/client-s3").then(
      ({ S3Client }) =>
        new S3Client({
          region: env().S3_REGION ?? "us-east-1",
          endpoint: env().S3_ENDPOINT || undefined,
          forcePathStyle: env().S3_FORCE_PATH_STYLE === "true",
          credentials:
            env().S3_ACCESS_KEY_ID && env().S3_SECRET_ACCESS_KEY
              ? { accessKeyId: env().S3_ACCESS_KEY_ID!, secretAccessKey: env().S3_SECRET_ACCESS_KEY! }
              : undefined,
        }),
    );
  }
  async put(key: string, body: Buffer, contentType: string) {
    assertKey(key);
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.clientPromise).send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }
  async get(key: string) {
    assertKey(key);
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const out = await (await this.clientPromise).send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!out.Body) throw new Error("Objeto vazio");
    return { stream: out.Body.transformToWebStream() as ReadableStream<Uint8Array>, size: Number(out.ContentLength ?? 0) };
  }
  async getBuffer(key: string) {
    const { stream } = await this.get(key);
    return Buffer.from(await new Response(stream).arrayBuffer());
  }
  async delete(key: string) {
    assertKey(key);
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.clientPromise).send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
  async check() {
    const { HeadBucketCommand } = await import("@aws-sdk/client-s3");
    await (await this.clientPromise).send(new HeadBucketCommand({ Bucket: this.bucket }));
  }
}

/**
 * Vercel Blob em store PRIVADO (o disco das funções da Vercel é efêmero).
 * Credencial: BLOB_READ_WRITE_TOKEN (criado ao conectar o store ao projeto) ou OIDC + BLOB_STORE_ID.
 * Os arquivos continuam sendo servidos só pela rota autenticada da aplicação.
 */
class VercelBlobStorage implements StorageAdapter {
  private sdk = import("@vercel/blob");
  async put(key: string, body: Buffer, contentType: string) {
    assertKey(key);
    const { put } = await this.sdk;
    await put(key, body, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: false });
  }
  private async fetch(key: string) {
    assertKey(key);
    const { get } = await this.sdk;
    const r = await get(key, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200 || !r.stream) throw new Error("Objeto não encontrado no armazenamento");
    return r;
  }
  async get(key: string) {
    const r = await this.fetch(key);
    return { stream: r.stream, size: r.blob.size };
  }
  async getBuffer(key: string) {
    const r = await this.fetch(key);
    return Buffer.from(await new Response(r.stream).arrayBuffer());
  }
  async delete(key: string) {
    assertKey(key);
    const { del } = await this.sdk;
    await del(key);
  }
  async check() {
    const { list } = await this.sdk;
    await list({ limit: 1 });
  }
}

let instance: StorageAdapter | undefined;
export function storage(): StorageAdapter {
  if (!instance) {
    const e = env();
    instance =
      e.STORAGE_DRIVER === "s3"
        ? new S3Storage(e.S3_BUCKET!)
        : e.STORAGE_DRIVER === "vercel-blob"
          ? new VercelBlobStorage()
          : new LocalStorage(path.resolve(e.STORAGE_DIR));
  }
  return instance;
}

export function setStorageForTests(s: StorageAdapter) {
  instance = s;
}

import { randomBytes, randomUUID } from "node:crypto";
import type { Repository } from "@/server/repositories/contracts";
import { serviceClient } from "@/lib/supabase/server";
import { appMode } from "@/server/repositories";
import { hash, signature, safeEqual } from "@/server/security/crypto";
import { assert } from "@/server/security/errors";
import type { Profile, ServiceRequest } from "@/types/portal";
const scope = globalThis as typeof globalThis & { downloadSecret?: string };
function secret() {
  if (process.env.DOWNLOAD_SECRET) return process.env.DOWNLOAD_SECRET;
  assert(appMode() === "demo", "Download signing secret is missing", 503);
  return (scope.downloadSecret ||= randomBytes(32).toString("hex"));
}
export function downloadToken(documentId: string, userId: string, expires = Date.now() + 60000) {
  return { expires, token: signature(`${documentId}:${userId}:${expires}`, secret()) };
}
export function verifyDownloadToken(
  documentId: string,
  userId: string,
  expires: number,
  token: string,
  now = Date.now(),
) {
  return (
    expires > now &&
    expires <= now + 65000 &&
    safeEqual(signature(`${documentId}:${userId}:${expires}`, secret()), token)
  );
}
export async function storeDocument(repo: Repository, request: ServiceRequest, bytes: Uint8Array) {
  const existing = (await repo.list("document_files", { request_id: request.id }))[0];
  if (existing) return existing;
  const id = randomUUID();
  const path = `${request.user_id}/${request.id}/${id}.pdf`;
  const now = new Date().toISOString();
  const settings = await repo.get("application_settings", "portal");
  const retention = Math.max(
    1,
    Math.min(
      168,
      Number(settings?.document_retention_hours || process.env.DOCUMENT_RETENTION_HOURS || 24),
    ),
  );
  if (appMode() === "supabase") {
    const { error } = await serviceClient()
      .storage.from("documents")
      .upload(path, bytes, { contentType: "application/pdf", upsert: false });
    assert(!error, "Document storage is temporarily unavailable", 503);
  }
  return repo.insert("document_files", {
    id,
    request_id: request.id,
    user_id: request.user_id,
    storage_path: path,
    ...(appMode() === "demo" ? { content_base64: Buffer.from(bytes).toString("base64") } : {}),
    content_hash: hash(Buffer.from(bytes).toString("base64")),
    expires_at: new Date(Date.now() + retention * 3600000).toISOString(),
    deleted_at: null,
    created_at: now,
  });
}
export async function authorizeDocument(repo: Repository, user: Profile, requestId: string) {
  const request = await repo.get<ServiceRequest>("service_requests", requestId);
  assert(request && request.user_id === user.id, "Document not found", 404);
  assert(request.status === "success", "Document is not available for this request", 409);
  const document = (await repo.list("document_files", { request_id: request.id }))[0];
  assert(
    document &&
      !document.deleted_at &&
      new Date(String(document.expires_at)).getTime() > Date.now(),
    "This download has expired. Please contact support.",
    410,
  );
  return document;
}
export async function purgeExpiredDocuments(repo: Repository) {
  let count = 0;
  for (const file of await repo.list("document_files")) {
    if (!file.deleted_at && new Date(String(file.expires_at)).getTime() <= Date.now()) {
      if (appMode() === "supabase") {
        const { error } = await serviceClient()
          .storage.from("documents")
          .remove([String(file.storage_path)]);
        if (error) continue;
      }
      await repo.update("document_files", file.id, {
        deleted_at: new Date().toISOString(),
        ...(appMode() === "demo" ? { content_base64: null } : {}),
      });
      count++;
    }
  }
  return count;
}

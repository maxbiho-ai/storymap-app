import { getSupabase } from "@/lib/supabase/client";

/** One prepared R2 upload: PUT the file to uploadUrl, then it is served at url */
export interface R2Slot {
  key: string;
  uploadUrl: string;
  url: string;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please log in again");
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: await authHeaders(), body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? `Request failed (${res.status})`);
  return json;
}

/** Upload slots for a new photo (main + thumbnail) in Cloudflare R2 */
export const signPhotoUpload = () => post<{ id: string; main: R2Slot; thumb: R2Slot }>("/api/storage/sign", { kind: "photo" });
/** Upload slot for a collage image in Cloudflare R2 */
export const signCollageUpload = (file: Blob) => post<R2Slot>("/api/storage/sign", { kind: "collage", contentType: file.type, size: file.size });

/** PUT a JPEG straight to R2 (the presigned address is signed for Content-Type image/jpeg) */
export async function putToR2(slot: R2Slot, file: Blob): Promise<void> {
  const res = await fetch(slot.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: file });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
}

/** Removes the files of an upload whose DB row was never saved. Best effort. */
export async function discardR2(keys: string[]): Promise<void> {
  await post("/api/storage/discard", { keys }).catch((e) => console.warn("[upload] could not remove unsaved files", e));
}

/**
 * Storage paths on a photos row can be written by its owner, so a delete (service credentials) must check each one:
 * it has to sit in the owner's folder (<user_id>/) or in this pin's own folder (pins/<photo_id>/).
 */
export function isOwnedKey(key: string, userId: string, photoId: string): boolean {
  if (!userId || !photoId || key.split("/").some((part) => part === "" || part === "." || part === "..")) return false;
  return key.startsWith(`${userId}/`) || key.startsWith(`pins/${photoId}/`);
}

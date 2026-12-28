import "server-only";

/**
 * The site owner's own account, whose sign-ins can be left out of the alerts (Admin panel): an admin, or the address
 * in ADMIN_EMAIL.
 */
export function isOwnAccount(email: string | null | undefined, isAdmin: boolean): boolean {
  const own = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return isAdmin || (!!own && email?.trim().toLowerCase() === own);
}

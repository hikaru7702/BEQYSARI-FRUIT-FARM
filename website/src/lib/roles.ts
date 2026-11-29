/** Definisi peran murni (aman diimpor komponen klien). */
export type Role = "PUBLIC" | "CASHIER" | "ADMIN" | "MANAGER" | "ACCOUNTANT";

export const ROLES: Role[] = ["PUBLIC", "CASHIER", "ADMIN", "MANAGER", "ACCOUNTANT"];
export const PRIVILEGED_ROLES: Role[] = ["CASHIER", "ADMIN", "MANAGER", "ACCOUNTANT"];

export const ROLE_LABELS: Record<Role, string> = {
  PUBLIC: "Pembeli",
  CASHIER: "Kasir",
  ADMIN: "Admin",
  MANAGER: "Manajer",
  ACCOUNTANT: "Akuntan",
};

export function isPrivileged(role: Role): boolean {
  return PRIVILEGED_ROLES.includes(role);
}

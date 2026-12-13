export const approvedRoles = ["STUDENT", "STAFF", "ADMIN", "TECHNICIAN"] as const;

export type UserRole = (typeof approvedRoles)[number];

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
}

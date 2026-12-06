export const approvedRoles = ["STUDENT", "STAFF", "ADMIN", "TECHNICIAN"] as const;

export type UserRole = (typeof approvedRoles)[number];

export interface UserProfile {
  email: string;
  displayName: string;
  role: UserRole;
}

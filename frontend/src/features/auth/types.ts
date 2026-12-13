export interface SignInCredentials {
  email: string;
  password: string;
}

export interface RegistrationCredentials extends SignInCredentials {
  displayName: string;
  role: "STUDENT" | "STAFF";
}

export interface RegistrationResult {
  emailConfirmationRequired: boolean;
}

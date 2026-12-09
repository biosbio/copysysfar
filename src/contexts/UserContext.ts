import { createContext } from "react";

export type UserRole = "owner" | "admin" | "manager" | "pharmacist" | "cashier" | "viewer";

export interface UserContextType {
  uid: string | null;
  email: string | null;
  displayName: string | null;
  role: UserRole | null;
  tenantId: string | null;
  tenantName: string | null;
  brandColor: string | null;
  secondaryColor: string | null;
  logoPath: string | null;
  pharmacyPhotoPath: string | null;
  lojaId: string | null;
  lojaNome: string | null;
  isPlatformAdmin: boolean;
  mfaRequired: boolean;
  mfaNeedsEnrollment: boolean;
  mfaNeedsChallenge: boolean;
  loading: boolean;
  needsOnboarding: boolean;
  profileError: string | null;
  refreshProfile: () => Promise<void>;
}

export const UserContext = createContext<UserContextType | null>(null);

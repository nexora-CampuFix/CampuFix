import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "../../lib/supabase";
import {
  getCurrentProfile,
  updateCurrentProfile,
} from "../profile/api/profileApi";
import type { UserProfile } from "../profile/types";

interface ProfileResult {
  accessToken: string;
  profile?: UserProfile;
  error?: string;
}

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  profile: UserProfile | null;
  profileLoading: boolean;
  profileError: string;
  signIn: (credentials: { email: string; password: string }) => Promise<void>;
  getAccessToken: () => Promise<string>;
  signOut: () => Promise<void>;
  updateProfile: (displayName: string) => Promise<UserProfile>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [profileResult, setProfileResult] = useState<ProfileResult | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      return;
    }

    let active = true;
    const supabase = getSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) {
          throw error;
        }
        if (active) {
          setSession(data.session);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Could not restore the Supabase session.", error);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const accessToken = session?.access_token;

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let active = true;
    getCurrentProfile(accessToken)
      .then((profile) => {
        if (active) {
          setProfileResult({ accessToken, profile });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setProfileResult({
            accessToken,
            error:
              error instanceof Error
                ? error.message
                : "We couldn't verify your CampuFix profile.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [accessToken]);

  const signIn = useCallback(
    async (credentials: { email: string; password: string }) => {
      const { data, error } = await getSupabaseClient().auth.signInWithPassword(credentials);
      if (error) {
        throw error;
      }
      if (!data.session) {
        throw new Error("Sign-in completed without an authenticated session.");
      }
      setSession(data.session);
    },
    [],
  );

  const getAccessToken = useCallback(async () => {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      throw error;
    }

    let currentSession = data.session;
    if (!currentSession) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    const expiresAt = currentSession.expires_at
      ? currentSession.expires_at * 1000
      : 0;
    if (expiresAt > 0 && expiresAt <= Date.now() + 60_000) {
      const refreshed = await supabase.auth.refreshSession();
      if (refreshed.error) {
        throw refreshed.error;
      }
      if (!refreshed.data.session) {
        throw new Error("Your session could not be refreshed. Please sign in again.");
      }
      currentSession = refreshed.data.session;
    }

    setSession(currentSession);
    return currentSession.access_token;
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) {
      throw error;
    }
    setSession(null);
  }, []);

  const updateProfile = useCallback(
    async (displayName: string) => {
      const currentAccessToken = session?.access_token;
      if (!currentAccessToken) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const updatedProfile = await updateCurrentProfile(currentAccessToken, displayName);
      setProfileResult({ accessToken: currentAccessToken, profile: updatedProfile });
      return updatedProfile;
    },
    [session?.access_token],
  );

  const currentProfileResult =
    profileResult?.accessToken === accessToken ? profileResult : null;
  const profileLoading = Boolean(accessToken && !currentProfileResult);

  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        profile: currentProfileResult?.profile ?? null,
        profileLoading,
        profileError: currentProfileResult?.error ?? "",
        signIn,
        getAccessToken,
        signOut,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}

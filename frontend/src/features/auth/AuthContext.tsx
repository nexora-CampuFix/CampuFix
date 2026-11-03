import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../lib/supabase";
import {
  fetchAuthenticatedProfile,
  loginAccount,
  registerAccount
} from "../../lib/api";
import type { UserProfile, RegisterResponseData } from "../../types/auth";

export interface AuthContextValue {
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  register: (input: {
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<RegisterResponseData>;
  login: (input: { email: string; password: string }) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children
}) => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfileForToken = useCallback(async (accessToken: string) => {
    try {
      const userProfile = await fetchAuthenticatedProfile(accessToken);
      setProfile(userProfile);
      setError(null);
    } catch (err: unknown) {
      setProfile(null);
      setError(
        err instanceof Error ? err.message : "Failed to load user profile"
      );
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function initializeSession() {
      try {
        const {
          data: { session: initialSession }
        } = await supabase.auth.getSession();

        if (!mounted) return;
        setSession(initialSession);

        if (initialSession?.access_token) {
          await loadProfileForToken(initialSession.access_token);
        } else {
          setProfile(null);
        }
      } catch (err: unknown) {
        if (mounted) {
          setError(
            err instanceof Error ? err.message : "Failed to restore session"
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void initializeSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);

      if (nextSession?.access_token) {
        void loadProfileForToken(nextSession.access_token);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfileForToken]);

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      displayName?: string;
    }): Promise<RegisterResponseData> => {
      setError(null);
      const data = await registerAccount(input);

      if (data.session) {
        const { data: sessionResult } = await supabase.auth.setSession({
          access_token: data.session.accessToken,
          refresh_token: data.session.refreshToken
        });
        setSession(sessionResult.session);
        setProfile(data.profile);
      }

      return data;
    },
    []
  );

  const login = useCallback(
    async (input: {
      email: string;
      password: string;
    }): Promise<UserProfile> => {
      setError(null);
      const data = await loginAccount(input);

      const { data: sessionResult } = await supabase.auth.setSession({
        access_token: data.session.accessToken,
        refresh_token: data.session.refreshToken
      });

      setSession(sessionResult.session);
      setProfile(data.profile);
      return data.profile;
    },
    []
  );

  const logout = useCallback(async (): Promise<void> => {
    setError(null);
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async (): Promise<void> => {
    const {
      data: { session: currentSession }
    } = await supabase.auth.getSession();
    if (currentSession?.access_token) {
      await loadProfileForToken(currentSession.access_token);
    } else {
      setProfile(null);
    }
  }, [loadProfileForToken]);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        error,
        register,
        login,
        logout,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}


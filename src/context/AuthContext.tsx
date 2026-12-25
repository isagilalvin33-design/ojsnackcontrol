import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { UserProfile, Branch } from '../types';
import { getSupabaseClient, getSupabaseCredentials } from '../lib/supabase';

export type AppRoute = 'admin' | 'seller' | 'login';

interface AuthContextType {
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  isPasswordRecovery: boolean;
  configurationError: string | null;
  activeRole: UserProfile['role'] | null;
  currentBranch: Branch | null;
  availableBranches: Branch[];
  currentRoute: AppRoute;
  routeNotice: string | null;
  clearRouteNotice: () => void;
  navigateTo: (route: AppRoute) => void;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  setCurrentBranchId: (branchId: string) => void;
  refreshAuthData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const ACTIVE_BRANCH_ID_KEY = 'julienne_active_branch_id';

const readActiveBranchId = (): string | null => {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(ACTIVE_BRANCH_ID_KEY);
};

const writeActiveBranchId = (branchId: string | null): void => {
  if (typeof window === 'undefined') return;
  if (branchId) sessionStorage.setItem(ACTIVE_BRANCH_ID_KEY, branchId);
  else sessionStorage.removeItem(ACTIVE_BRANCH_ID_KEY);
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [availableBranches, setAvailableBranches] = useState<Branch[]>([]);
  const [currentBranch, setCurrentBranch] = useState<Branch | null>(null);
  const [currentRoute, setCurrentRoute] = useState<AppRoute>('login');
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [configurationError, setConfigurationError] = useState<string | null>(null);
  const loadSequence = useRef(0);
  const currentUserRef = useRef<UserProfile | null>(currentUser);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const navigateTo = useCallback((targetRoute: AppRoute) => {
    setCurrentRoute(targetRoute);
    const targetPath = targetRoute === 'login' ? '/login' : `/${targetRoute}`;
    if (typeof window === 'undefined') return;
    try {
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    } catch (error) {
      console.error('Could not update the application route:', error);
      window.location.hash = targetPath;
    }
  }, []);

  const clearAuthState = useCallback(() => {
    setCurrentUser(null);
    setAvailableBranches([]);
    setCurrentBranch(null);
    writeActiveBranchId(null);
    setIsPasswordRecovery(false);
    navigateTo('login');
  }, [navigateTo]);

  const loadUser = useCallback(async (authUser: User | null): Promise<boolean> => {
    const sequence = ++loadSequence.current;
    if (!authUser) {
      clearAuthState();
      setIsInitializing(false);
      return false;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      clearAuthState();
      setConfigurationError('Supabase is not configured. Add the project URL and publishable key to the application environment.');
      setIsInitializing(false);
      return false;
    }

    try {
      if (!authUser.email_confirmed_at) {
        await supabase.auth.signOut();
        if (sequence === loadSequence.current) {
          clearAuthState();
          setRouteNotice('Confirm your invitation or verification email before signing in.');
        }
        return false;
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile || profile.id !== authUser.id || !profile.is_active) {
        await supabase.auth.signOut();
        if (sequence === loadSequence.current) {
          clearAuthState();
          setRouteNotice(
            profile && !profile.is_active
              ? 'Your account has been deactivated. Access is denied.'
              : 'No active shop profile is linked to this Supabase Auth account.'
          );
        }
        return false;
      }

      const { data: assignments, error: assignmentError } = await supabase
        .from('branch_assignments')
        .select('branch_id')
        .eq('user_id', authUser.id);
      if (assignmentError) throw assignmentError;

      const { data: branchData, error: branchError } = await supabase
        .from('branches')
        .select('*')
        .order('created_at', { ascending: true });
      if (branchError) throw branchError;

      const branchIds = new Set((assignments || []).map(assignment => assignment.branch_id));
      const activeBranches = (branchData || []).filter(branch =>
        branch.is_active && (profile.role === 'owner' || branchIds.has(branch.id))
      ) as Branch[];

      if (sequence !== loadSequence.current) return false;

      const activeProfile = profile as UserProfile;
      setCurrentUser(activeProfile);
      setAvailableBranches(activeBranches);
      const selectedBranchId = readActiveBranchId();
      const nextBranch = activeBranches.find(branch => branch.id === selectedBranchId) || activeBranches[0] || null;
      setCurrentBranch(nextBranch);
      writeActiveBranchId(nextBranch?.id || null);
      setConfigurationError(null);
      setRouteNotice(null);
      navigateTo(activeProfile.role === 'seller' ? 'seller' : 'admin');
      return true;
    } catch (error) {
      console.error('Could not load the authenticated staff profile:', error);
      if (sequence === loadSequence.current) {
        clearAuthState();
        setRouteNotice('Could not verify your staff access. Please sign in again or contact an administrator.');
      }
      return false;
    } finally {
      if (sequence === loadSequence.current) setIsInitializing(false);
    }
  }, [clearAuthState, navigateTo]);

  useEffect(() => {
    const credentials = getSupabaseCredentials();
    const supabase = getSupabaseClient();
    if (!credentials.isConfigured || !supabase) {
      setConfigurationError('Supabase is not configured. Add the project URL and publishable key to the application environment.');
      setIsInitializing(false);
      return;
    }

    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true);
      if (event === 'SIGNED_OUT' || !session) {
        if (active) {
          clearAuthState();
          setIsInitializing(false);
        }
        return;
      }
      if (active) void loadUser(session.user);
    });
    let accessRefreshTimeout: ReturnType<typeof setTimeout>;
    const refreshAccess = () => {
      clearTimeout(accessRefreshTimeout);
      accessRefreshTimeout = setTimeout(() => {
        void supabase.auth.getSession().then(({ data, error }) => {
          if (error) {
            console.error('Could not refresh staff permissions:', error);
            return;
          }
          if (active) void loadUser(data.session?.user || null);
        });
      }, 200);
    };
    const accessChannel = supabase
      .channel('authenticated-access-refresh')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, refreshAccess)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'branches' }, refreshAccess)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'branch_assignments' }, refreshAccess)
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Could not subscribe to staff access updates:', error || status);
        }
      });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        console.error('Could not restore the Supabase session:', error);
        clearAuthState();
        setRouteNotice('Your session could not be restored. Please sign in again.');
        setIsInitializing(false);
        return;
      }
      void loadUser(data.session?.user || null);
    });

    const onPopState = () => {
      const activeUser = currentUserRef.current;
      if (activeUser) navigateTo(activeUser.role === 'seller' ? 'seller' : 'admin');
      else navigateTo('login');
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      active = false;
      clearTimeout(accessRefreshTimeout);
      listener.subscription.unsubscribe();
      void supabase.removeChannel(accessChannel);
      window.removeEventListener('popstate', onPopState);
    };
  }, [clearAuthState, loadUser, navigateTo]);

  const login = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { success: false, error: configurationError || 'Supabase is not configured.' };
    }
    if (!password) return { success: false, error: 'Please enter your password.' };

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) return { success: false, error: error.message };
    if (!data.user) return { success: false, error: 'Supabase did not return an authenticated user.' };

    const profileLoaded = await loadUser(data.user);
    if (!data.user.email_confirmed_at) {
      return { success: false, error: 'Please confirm your email before signing in.' };
    }
    if (!profileLoaded) {
      return { success: false, error: 'Your account does not have active Julienne staff access.' };
    }
    return { success: true };
  };

  const resetPassword = async (email: string): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error(configurationError || 'Supabase is not configured.');
    const redirectTo = `${window.location.origin}/login`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo });
    if (error) throw error;
  };

  const updatePassword = async (password: string): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error(configurationError || 'Supabase is not configured.');
    if (password.length < 12) throw new Error('Use a password with at least 12 characters.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    setIsPasswordRecovery(false);
    setRouteNotice('Your password has been updated. You can now sign in with it.');
    await supabase.auth.signOut();
  };

  const logout = async (): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      clearAuthState();
      return;
    }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    clearAuthState();
  };

  const setCurrentBranchId = (branchId: string) => {
    const branch = availableBranches.find(item => item.id === branchId);
    if (!branch) {
      setRouteNotice('You are not authorized to access that branch.');
      return;
    }
    setCurrentBranch(branch);
    writeActiveBranchId(branch.id);
  };

  const refreshAuthData = async (): Promise<void> => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setConfigurationError('Supabase is not configured.');
      clearAuthState();
      return;
    }
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    await loadUser(data.session?.user || null);
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated: Boolean(currentUser),
        isInitializing,
        isPasswordRecovery,
        configurationError,
        activeRole: currentUser?.role || null,
        currentBranch,
        availableBranches,
        currentRoute,
        routeNotice,
        clearRouteNotice: () => setRouteNotice(null),
        navigateTo,
        login,
        resetPassword,
        updatePassword,
        logout,
        setCurrentBranchId,
        refreshAuthData,
      }}
    >
      {isInitializing ? (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center text-xs text-slate-500 font-sans">
          Verifying Supabase authentication and staff permissions...
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

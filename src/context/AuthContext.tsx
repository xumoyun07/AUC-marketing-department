import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { api, setAccessToken, registerAuthCallbacks } from '../api/client';
import { User } from '../types';

interface AuthContextType {
  user: User | null;
  accessToken: string | null;
  isLoading: boolean;
  login: (email: string, password: string, identification_password?: string) => Promise<{ require_identification: boolean }>;
  logout: () => Promise<void>;
  updateAccessToken: (token: string) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Expose token update method
  const updateAccessToken = (token: string) => {
    setToken(token);
    setAccessToken(token);
  };

  // Fetch or refresh latest user profile
  const refreshUser = async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.data);
    } catch (err) {
      console.error('Failed to refresh user attributes:', err);
    }
  };

  // Perform full logout
  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (e) {
      console.error('Silent server logout fail:', e);
    } finally {
      setUser(null);
      setToken(null);
      setAccessToken(null);
      setIsLoading(false);
    }
  };

  // Log in with email and password
  const login = async (email: string, password: string, identification_password?: string) => {
    const { data } = await api.post('/auth/login', { email, password, identification_password });
    if (data.data?.require_identification) {
      return { require_identification: true };
    }
    const { accessToken: newToken, user: newUser } = data.data;
    setUser(newUser);
    setToken(newToken);
    setAccessToken(newToken);
    return { require_identification: false };
  };

  // Silent restore at application startup
  useEffect(() => {
    // Register Axios hook callbacks so API automatically logs us out or syncing tokens
    registerAuthCallbacks(
      () => {
        setUser(null);
        setToken(null);
        setAccessToken(null);
      },
      (newToken) => {
        setToken(newToken);
        setAccessToken(newToken);
      }
    );

    const restoreSession = async () => {
      try {
        // Try getting user profile directly (in case access token is already set or held)
        const { data } = await api.get('/auth/me');
        setUser(data.data);
      } catch (err) {
        // If 401, axios automatic interceptor will attempt silent refresh
        // If refresh succeeded, we retry bringing the 'me' details
        try {
          const { data } = await api.get('/auth/me');
          setUser(data.data);
        } catch {
          // If refresh or auth/me both fail, set session empty
          setUser(null);
          setToken(null);
          setAccessToken(null);
        }
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
  }, []);

  return (
    <AuthContext.Provider value={{ user, accessToken, isLoading, login, logout, updateAccessToken, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

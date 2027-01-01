import { createContext, useContext, useState, type ReactNode } from 'react';
import type { User, UserRole } from '../types';

interface AuthContextValue {
  user: User | null;
  login: (params: { name: string; email: string; role: UserRole; organisationName?: string }) => void;
  logout: () => void;
}

const STORAGE_KEY = 'spacereviz_auth_user';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const DEFAULT_ORG_BY_ROLE: Record<UserRole, string> = {
  builder_owner: 'Skyline Builders Pvt Ltd',
  sales_executive: 'Skyline Builders Pvt Ltd',
  interior_designer: 'Aayushi Interior Studio',
  admin: 'J4_Innovate Admin',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {

      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });

  const login: AuthContextValue['login'] = ({ name, email, role, organisationName }) => {
    const nextUser: User = {
      id: `user-${Date.now()}`,
      name: name.trim() || 'Team Member',
      email: email.trim() || 'staff@spacereviz.ai',
      role,
      organisationName: organisationName || DEFAULT_ORG_BY_ROLE[role],
    };
    setUser(nextUser);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextUser));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

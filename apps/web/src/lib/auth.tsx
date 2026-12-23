import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, definirJeton, renouvelerSession } from './api';
import type { AuthUser } from './types';

type EtatAuth =
  | { status: 'chargement' }
  | { status: 'anonyme' }
  | { status: 'auth'; user: AuthUser };

interface ContexteAuth {
  auth: EtatAuth;
  connexion: (email: string, password: string) => Promise<void>;
  deconnexion: () => Promise<void>;
}

const AuthContext = createContext<ContexteAuth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [auth, setAuth] = useState<EtatAuth>({ status: 'chargement' });

  useEffect(() => {
    let actif = true;
    void (async () => {
      const utilisateur = await renouvelerSession();
      if (!actif) return;
      if (utilisateur) setAuth({ status: 'auth', user: utilisateur });
      else setAuth({ status: 'anonyme' });
    })();
    return () => {
      actif = false;
    };
  }, []);

  const connexion = useCallback(
    async (email: string, password: string) => {
      const data = await apiFetch<{ accessToken: string; user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: { email, password },
        auth: false,
        retry: false,
      });
      definirJeton(data.accessToken);
      queryClient.clear();
      setAuth({ status: 'auth', user: data.user });
    },
    [queryClient],
  );

  const deconnexion = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', auth: false, retry: false });
    } catch {
      // Déconnexion locale même si le serveur n'est pas joignable.
    }
    definirJeton(null);
    queryClient.clear();
    setAuth({ status: 'anonyme' });
  }, [queryClient]);

  const valeur = useMemo<ContexteAuth>(
    () => ({ auth, connexion, deconnexion }),
    [auth, connexion, deconnexion],
  );

  return <AuthContext.Provider value={valeur}>{children}</AuthContext.Provider>;
}

export function useAuth(): ContexteAuth {
  const contexte = useContext(AuthContext);
  if (!contexte) throw new Error('useAuth doit être utilisé dans <AuthProvider>.');
  return contexte;
}

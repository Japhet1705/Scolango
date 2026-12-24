import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import type {
  ChangerStatutPayload,
  ClasseItem,
  CreerClassePayload,
  CreerElevePayload,
  CreerUtilisateurPayload,
  DashboardData,
  EleveDetail,
  ElevesPage,
  EtablissementInfo,
  JournalPage,
  MatiereItem,
  ModifierClassePayload,
  ModifierElevePayload,
  ModifierUtilisateurPayload,
  RapportImportEleves,
  Referentiel,
  UtilisateurCree,
  UtilisateurItem,
} from './types';

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardData>('/dashboard'),
  });
}

export function useClasses() {
  return useQuery({
    queryKey: ['classes'],
    queryFn: () => apiFetch<{ data: ClasseItem[]; anneeScolaireId: string | null }>('/classes'),
    staleTime: 60_000,
  });
}

export interface ParametresEleves {
  page: number;
  pageSize: number;
  search?: string;
  classeId?: string;
}

export function useEleves(params: ParametresEleves) {
  const recherche = new URLSearchParams();
  recherche.set('page', String(params.page));
  recherche.set('pageSize', String(params.pageSize));
  if (params.search) recherche.set('search', params.search);
  if (params.classeId) recherche.set('classeId', params.classeId);

  return useQuery({
    queryKey: ['eleves', params.page, params.pageSize, params.search ?? '', params.classeId ?? ''],
    queryFn: () => apiFetch<ElevesPage>(`/eleves?${recherche.toString()}`),
    placeholderData: keepPreviousData,
  });
}

export function useEleve(id: string) {
  return useQuery({
    queryKey: ['eleve', id],
    queryFn: () => apiFetch<EleveDetail>(`/eleves/${encodeURIComponent(id)}`),
    retry: false,
  });
}

export function useUtilisateurs() {
  return useQuery({
    queryKey: ['utilisateurs'],
    queryFn: () => apiFetch<{ data: UtilisateurItem[] }>('/utilisateurs'),
    staleTime: 60_000,
  });
}

export function useJournal(page: number, pageSize = 20) {
  return useQuery({
    queryKey: ['journal', page, pageSize],
    queryFn: () => apiFetch<JournalPage>(`/journal?page=${page}&pageSize=${pageSize}`),
    placeholderData: keepPreviousData,
  });
}

export function useEtablissement() {
  return useQuery({
    queryKey: ['etablissement'],
    queryFn: () => apiFetch<EtablissementInfo>('/etablissement'),
    staleTime: 120_000,
  });
}

export function useReferentiel() {
  return useQuery({
    queryKey: ['referentiel'],
    queryFn: () => apiFetch<Referentiel>('/referentiel'),
    staleTime: 120_000,
  });
}

/** Crée une classe (et ses matières, frais) puis rafraîchit les listes concernées. */
export function useCreerClasse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerClassePayload) =>
      apiFetch<{ id: string; nom: string }>('/classes', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

/** Inscrit un nouvel élève (identité, tuteur, inscription) ; le matricule est généré par l'API. */
export function useCreerEleve() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerElevePayload) =>
      apiFetch<{ id: string; matricule: string }>('/eleves', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['eleves'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useClasse(id: string) {
  return useQuery({
    queryKey: ['classe', id],
    queryFn: () => apiFetch<ClasseItem>(`/classes/${encodeURIComponent(id)}`),
    enabled: Boolean(id),
    retry: false,
  });
}

export function useModifierClasse(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ModifierClassePayload) =>
      apiFetch<ClasseItem>(`/classes/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['classe', id] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useSupprimerClasse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/classes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useMatieres() {
  return useQuery({
    queryKey: ['matieres'],
    queryFn: () => apiFetch<{ data: MatiereItem[] }>('/matieres'),
    staleTime: 60_000,
  });
}

export function useCreerMatiere() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { code: string; nom: string; groupe: string | null }) =>
      apiFetch<MatiereItem>('/matieres', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['matieres'] }),
        queryClient.invalidateQueries({ queryKey: ['referentiel'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useModifierMatiere() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...payload
    }: {
      id: string;
      code?: string;
      nom?: string;
      groupe: string | null;
    }) => apiFetch<MatiereItem>(`/matieres/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['matieres'] }),
        queryClient.invalidateQueries({ queryKey: ['referentiel'] }),
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useSupprimerMatiere() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/matieres/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['matieres'] }),
        queryClient.invalidateQueries({ queryKey: ['referentiel'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useModifierEleve(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ModifierElevePayload) =>
      apiFetch<{ ok: boolean }>(`/eleves/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['eleve', id] }),
        queryClient.invalidateQueries({ queryKey: ['eleves'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useChangerStatutEleve(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ChangerStatutPayload) =>
      apiFetch<{ ok: boolean }>(`/eleves/${encodeURIComponent(id)}/statut`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['eleve', id] }),
        queryClient.invalidateQueries({ queryKey: ['eleves'] }),
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useImporterEleves() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      csv: string;
      anneeScolaireId: string;
      classeId?: string;
      dryRun?: boolean;
    }) => apiFetch<RapportImportEleves>('/eleves/import', { method: 'POST', body: payload }),
    onSuccess: async (resultat) => {
      if (resultat.importes > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['eleves'] }),
          queryClient.invalidateQueries({ queryKey: ['classes'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
          queryClient.invalidateQueries({ queryKey: ['journal'] }),
        ]);
      }
    },
  });
}

export function useCreerUtilisateur() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerUtilisateurPayload) =>
      apiFetch<UtilisateurCree>('/utilisateurs', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['utilisateurs'] }),
        queryClient.invalidateQueries({ queryKey: ['referentiel'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useModifierUtilisateur() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & ModifierUtilisateurPayload) =>
      apiFetch<UtilisateurItem>(`/utilisateurs/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['utilisateurs'] }),
        queryClient.invalidateQueries({ queryKey: ['referentiel'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useReinitialiserMotDePasse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ id: string; motDePasse: string }>(
        `/utilisateurs/${encodeURIComponent(id)}/reinitialiser-mot-de-passe`,
        { method: 'POST', body: {} },
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['journal'] });
    },
  });
}

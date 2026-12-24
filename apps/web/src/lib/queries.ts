import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import type {
  BulletinClasseData,
  BulletinEleveData,
  ChangerStatutPayload,
  ClasseItem,
  CreerClassePayload,
  CreerElevePayload,
  CreerPeriodePayload,
  CreerUtilisateurPayload,
  DashboardData,
  EleveDetail,
  ElevesPage,
  EnregistrerNotesPayload,
  EtablissementInfo,
  GrilleNotes,
  ImportNotesPayload,
  JournalPage,
  MatiereItem,
  MesBulletins,
  ModifierClassePayload,
  ModifierElevePayload,
  ModifierPeriodePayload,
  ModifierUtilisateurPayload,
  PeriodeItem,
  PeriodesResponse,
  RapportImportEleves,
  RapportImportNotes,
  Referentiel,
  TypeNote,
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

// ─── Phase 3 : périodes, notes, bulletins ──────────────────────────────────

export function usePeriodes() {
  return useQuery({
    queryKey: ['periodes'],
    queryFn: () => apiFetch<PeriodesResponse>('/periodes'),
    staleTime: 30_000,
  });
}

export function useCreerPeriode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerPeriodePayload) =>
      apiFetch<PeriodeItem>('/periodes', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['periodes'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useModifierPeriode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & ModifierPeriodePayload) =>
      apiFetch<PeriodeItem>(`/periodes/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['periodes'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useVerrouillerPeriode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, verrouillee }: { id: string; verrouillee: boolean }) =>
      apiFetch<PeriodeItem>(`/periodes/${encodeURIComponent(id)}/verrouiller`, {
        method: 'POST',
        body: { verrouillee },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['periodes'] }),
        queryClient.invalidateQueries({ queryKey: ['grille-notes'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useSupprimerPeriode() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/periodes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['periodes'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export interface ParametresGrille {
  classeMatiereId: string;
  periodeId: string;
  type: TypeNote;
}

export function useGrilleNotes(params: ParametresGrille | null) {
  const recherche = new URLSearchParams();
  if (params) {
    recherche.set('classeMatiereId', params.classeMatiereId);
    recherche.set('periodeId', params.periodeId);
    recherche.set('type', params.type);
  }
  return useQuery({
    queryKey: ['grille-notes', params?.classeMatiereId ?? '', params?.periodeId ?? '', params?.type ?? ''],
    queryFn: () => apiFetch<GrilleNotes>(`/notes/grille?${recherche.toString()}`),
    enabled: Boolean(params?.classeMatiereId && params.periodeId),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

function invaliderNotes(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['grille-notes'] }),
    queryClient.invalidateQueries({ queryKey: ['periodes'] }),
    queryClient.invalidateQueries({ queryKey: ['bulletins-classe'] }),
    queryClient.invalidateQueries({ queryKey: ['bulletin-eleve'] }),
    queryClient.invalidateQueries({ queryKey: ['journal'] }),
  ]);
}

export function useEnregistrerNotes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: EnregistrerNotesPayload) =>
      apiFetch<{ ok: boolean; enregistrees: number; supprimees: number }>('/notes/grille', {
        method: 'PUT',
        body: payload,
      }),
    onSuccess: async () => {
      await invaliderNotes(queryClient);
    },
  });
}

export function useImporterNotes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ImportNotesPayload) =>
      apiFetch<RapportImportNotes>('/notes/import', { method: 'POST', body: payload }),
    onSuccess: async (rapport) => {
      if (rapport.enregistrees > 0) await invaliderNotes(queryClient);
    },
  });
}

export function useBulletinsClasse(classeId: string | null, periodeId: string | null) {
  return useQuery({
    queryKey: ['bulletins-classe', classeId ?? '', periodeId ?? ''],
    queryFn: () =>
      apiFetch<BulletinClasseData>(
        `/bulletins/classe/${encodeURIComponent(classeId ?? '')}?periodeId=${encodeURIComponent(periodeId ?? '')}`,
      ),
    enabled: Boolean(classeId && periodeId),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useBulletinEleve(eleveId: string | null, periodeId: string | null) {
  return useQuery({
    queryKey: ['bulletin-eleve', eleveId ?? '', periodeId ?? ''],
    queryFn: () =>
      apiFetch<BulletinEleveData>(
        `/bulletins/${encodeURIComponent(eleveId ?? '')}?periodeId=${encodeURIComponent(periodeId ?? '')}`,
      ),
    enabled: Boolean(eleveId && periodeId),
    retry: false,
  });
}

export function useMesBulletins() {
  return useQuery({
    queryKey: ['mes-bulletins'],
    queryFn: () => apiFetch<MesBulletins>('/bulletins/mes'),
    staleTime: 60_000,
  });
}

export function useEnregistrerAppreciation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      eleveId,
      ...payload
    }: {
      eleveId: string;
      periodeId: string;
      classeMatiereId?: string | null;
      texte: string;
    }) =>
      apiFetch<{ ok: boolean; texte: string }>(
        `/bulletins/${encodeURIComponent(eleveId)}/appreciations`,
        { method: 'PUT', body: payload },
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bulletins-classe'] }),
        queryClient.invalidateQueries({ queryKey: ['bulletin-eleve'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

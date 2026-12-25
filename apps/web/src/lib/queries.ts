import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './api';
import { toast } from './toast';
import type {
  AppelJour,
  BulletinClasseData,
  BulletinEleveData,
  ChangerStatutPayload,
  ClasseItem,
  CreerClassePayload,
  CreerCreneauPayload,
  CreerDisciplinePayload,
  CreerElevePayload,
  CreerPeriodePayload,
  CreerUtilisateurPayload,
  CreneauEmploiDuTemps,
  DashboardData,
  DisciplineItem,
  DisciplinePage,
  EleveDetail,
  ElevesPage,
  EmploiDuTempsResponse,
  EnregistrerAppelPayload,
  EnregistrerNotesPayload,
  EtablissementInfo,
  GrilleNotes,
  ImportNotesPayload,
  JournalPage,
  MatiereItem,
  MesBulletins,
  MesPresences,
  ModifierClassePayload,
  ModifierDisciplinePayload,
  ModifierElevePayload,
  ModifierPeriodePayload,
  ModifierUtilisateurPayload,
  CreerPaiementPayload,
  CreerRemisePayload,
  DossierFinancier,
  FraisClassesResponse,
  MesFinancesResponse,
  ModifierFraisPayload,
  PaiementItem,
  PaiementsResponse,
  PeriodeItem,
  PeriodesResponse,
  PresenceEleveDetail,
  RapportImportEleves,
  RapportImportNotes,
  RemiseItem,
  RemisesResponse,
  Referentiel,
  ApercuCloture,
  ArchivesAnnee,
  CloturePayload,
  ClotureResultat,
  InscriptionOptionAnnee,
  StatistiquesPilotage,
  PerformanceEleveResponse,
  EcolesListeResponse,
  CreerEcolePayload,
  CreerEcoleResponse,
  SousSeuilResponse,
  EtatInscriptionsResponse,
  BilanParCycleResponse,
  CaisseResponse,
  SituationFinanciereResponse,
  SuiviPresences,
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
  anneeScolaireId?: string;
}

export function useEleves(params: ParametresEleves) {
  const recherche = new URLSearchParams();
  recherche.set('page', String(params.page));
  recherche.set('pageSize', String(params.pageSize));
  if (params.search) recherche.set('search', params.search);
  if (params.classeId) recherche.set('classeId', params.classeId);
  if (params.anneeScolaireId) recherche.set('anneeScolaireId', params.anneeScolaireId);

  return useQuery({
    queryKey: ['eleves', params.page, params.pageSize, params.search ?? '', params.classeId ?? '', params.anneeScolaireId ?? ''],
    queryFn: () => apiFetch<ElevesPage>(`/eleves?${recherche.toString()}`),
    placeholderData: keepPreviousData,
  });
}

export function useAnneesEleves() {
  return useQuery({
    queryKey: ['eleves', 'annees'],
    queryFn: () =>
      apiFetch<{ annees: Array<{ id: string; libelle: string; active: boolean; clotureeLe: string | null }> }>(
        '/eleves/annees',
      ),
    retry: false,
  });
}

export function useClassesAnnee(anneeId: string | null) {
  return useQuery({
    queryKey: ['classes', 'annee', anneeId ?? ''],
    queryFn: () => apiFetch<{ anneeScolaireId: string | null; data: ClasseItem[] }>(`/classes?anneeScolaireId=${encodeURIComponent(anneeId ?? '')}`),
    enabled: anneeId !== null,
    retry: false,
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

// ─── Paramétrage de l'établissement (P6.5 — lot 6 / lot 3) ─────────────────

export function useModifierEcole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      nom?: string;
      adresse?: string | null;
      ville?: string | null;
      pays?: string;
      devise?: string;
      telephone?: string | null;
      email?: string | null;
      dateCartes?: string | null;
    }) =>
      apiFetch<{ ecole: EtablissementInfo['ecole'] }>('/etablissement', { method: 'PUT', body: payload }),
    onSuccess: async () => {
      toast('Paramètres de l’établissement enregistrés.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['etablissement'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useModifierParametresEcole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: import('./types').ParametresEcole) =>
      apiFetch<{ ecole: EtablissementInfo['ecole'] }>('/etablissement/parametres', { method: 'PUT', body: payload }),
    onSuccess: async () => {
      toast('Paramètres de l’établissement enregistrés.');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['etablissement'] }),
        queryClient.invalidateQueries({ queryKey: ['bulletins'] }),
        queryClient.invalidateQueries({ queryKey: ['pilotage'] }),
        queryClient.invalidateQueries({ queryKey: ['presences'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useModifierAssets() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { type: 'logo' | 'signature' | 'cachet'; dataUrl: string | null }) =>
      apiFetch<{ ecole: EtablissementInfo['ecole'] }>('/etablissement/assets', { method: 'PUT', body: payload }),
    onSuccess: async (_data, variables) => {
      toast(variables.dataUrl ? 'Image enregistrée.' : 'Image retirée.', 'info');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['etablissement'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

function useMutationReferentiel<TVariables>(
  mutationFn: (variables: TVariables) => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['referentiel'] }),
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export interface CyclePayload {
  code?: string;
  libelle?: string;
  ministere?: string | null;
  dren?: string | null;
  iep?: string | null;
}

export function useCreerCycle() {
  return useMutationReferentiel((payload: CyclePayload) =>
    apiFetch('/referentiel/cycles', { method: 'POST', body: payload }));
}
export function useModifierCycle() {
  return useMutationReferentiel(({ id, ...payload }: { id: string } & CyclePayload) =>
    apiFetch(`/referentiel/cycles/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }));
}
export function useSupprimerCycle() {
  return useMutationReferentiel((id: string) =>
    apiFetch(`/referentiel/cycles/${encodeURIComponent(id)}`, { method: 'DELETE' }));
}

export interface NiveauPayload {
  libelle?: string;
  ordre?: number;
  cycleId?: string;
}

export function useCreerNiveau() {
  return useMutationReferentiel((payload: NiveauPayload) =>
    apiFetch('/referentiel/niveaux', { method: 'POST', body: payload }));
}
export function useModifierNiveau() {
  return useMutationReferentiel(({ id, ...payload }: { id: string } & NiveauPayload) =>
    apiFetch(`/referentiel/niveaux/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }));
}
export function useSupprimerNiveau() {
  return useMutationReferentiel((id: string) =>
    apiFetch(`/referentiel/niveaux/${encodeURIComponent(id)}`, { method: 'DELETE' }));
}

export interface SeriePayload {
  code?: string;
  libelle?: string | null;
  niveauId?: string;
}

export function useCreerSerie() {
  return useMutationReferentiel((payload: SeriePayload) =>
    apiFetch('/referentiel/series', { method: 'POST', body: payload }));
}
export function useModifierSerie() {
  return useMutationReferentiel(({ id, ...payload }: { id: string } & SeriePayload) =>
    apiFetch(`/referentiel/series/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }));
}
export function useSupprimerSerie() {
  return useMutationReferentiel((id: string) =>
    apiFetch(`/referentiel/series/${encodeURIComponent(id)}`, { method: 'DELETE' }));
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

export function usePeriodes(enabled = true) {
  return useQuery({
    queryKey: ['periodes'],
    queryFn: () => apiFetch<PeriodesResponse>('/periodes'),
    staleTime: 30_000,
    enabled,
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
      toast('Notes enregistrées.');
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

// ─── Phase 4 : vie scolaire (présences, discipline, emploi du temps) ───────

function invaliderVieScolaire(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['appel'] }),
    queryClient.invalidateQueries({ queryKey: ['suivi-presences'] }),
    queryClient.invalidateQueries({ queryKey: ['presence-eleve'] }),
    queryClient.invalidateQueries({ queryKey: ['mes-presences'] }),
    queryClient.invalidateQueries({ queryKey: ['discipline'] }),
    queryClient.invalidateQueries({ queryKey: ['journal'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
  ]);
}

export interface ParametresAppel {
  classeId: string;
  date: string;
  creneauId?: string | null;
}

export function useAppel(params: ParametresAppel | null) {
  const recherche = new URLSearchParams();
  if (params) {
    recherche.set('classeId', params.classeId);
    recherche.set('date', params.date);
    if (params.creneauId) recherche.set('creneauId', params.creneauId);
  }
  return useQuery({
    queryKey: ['appel', params?.classeId ?? '', params?.date ?? '', params?.creneauId ?? ''],
    queryFn: () => apiFetch<AppelJour>(`/presences/appel?${recherche.toString()}`),
    enabled: Boolean(params?.classeId && params.date),
    retry: false,
  });
}

export function useEnregistrerAppel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: EnregistrerAppelPayload) =>
      apiFetch<{ ok: boolean; enregistres: number; statistiques: { presents: number; absents: number; retards: number } }>(
        '/presences/appel',
        { method: 'PUT', body: payload },
      ),
    onSuccess: async () => {
      toast('Appel enregistré.');
      await invaliderVieScolaire(queryClient);
    },
  });
}

export function useJustifierPresence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...payload
    }: {
      id: string;
      justifie: boolean;
      motif?: string | null;
    }) =>
      apiFetch<{ ok: boolean; id: string; justifie: boolean; motif: string | null }>(
        `/presences/${encodeURIComponent(id)}/justifier`,
        { method: 'POST', body: payload },
      ),
    onSuccess: async () => {
      await invaliderVieScolaire(queryClient);
    },
  });
}

export function useSuiviPresences(classeId: string | null, periodeId: string | null) {
  const recherche = new URLSearchParams();
  if (classeId) recherche.set('classeId', classeId);
  if (periodeId) recherche.set('periodeId', periodeId);
  return useQuery({
    queryKey: ['suivi-presences', classeId ?? '', periodeId ?? ''],
    queryFn: () => apiFetch<SuiviPresences>(`/presences/suivi?${recherche.toString()}`),
    enabled: Boolean(classeId),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function usePresenceEleve(eleveId: string | null, periodeId: string | null) {
  return useQuery({
    queryKey: ['presence-eleve', eleveId ?? '', periodeId ?? ''],
    queryFn: () =>
      apiFetch<PresenceEleveDetail>(
        `/presences/eleves/${encodeURIComponent(eleveId ?? '')}` +
          (periodeId ? `?periodeId=${encodeURIComponent(periodeId)}` : ''),
      ),
    enabled: Boolean(eleveId),
    retry: false,
  });
}

export function useMesPresences() {
  return useQuery({
    queryKey: ['mes-presences'],
    queryFn: () => apiFetch<MesPresences>('/presences/mes'),
    staleTime: 60_000,
  });
}

export interface ParametresDiscipline {
  page: number;
  pageSize: number;
  classeId?: string;
  eleveId?: string;
}

export function useDiscipline(params: ParametresDiscipline) {
  const recherche = new URLSearchParams();
  recherche.set('page', String(params.page));
  recherche.set('pageSize', String(params.pageSize));
  if (params.classeId) recherche.set('classeId', params.classeId);
  if (params.eleveId) recherche.set('eleveId', params.eleveId);
  return useQuery({
    queryKey: ['discipline', params.page, params.pageSize, params.classeId ?? '', params.eleveId ?? ''],
    queryFn: () => apiFetch<DisciplinePage>(`/discipline?${recherche.toString()}`),
    placeholderData: keepPreviousData,
  });
}

export function useCreerDiscipline() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerDisciplinePayload) =>
      apiFetch<DisciplineItem>('/discipline', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await invaliderVieScolaire(queryClient);
    },
  });
}

export function useModifierDiscipline() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & ModifierDisciplinePayload) =>
      apiFetch<DisciplineItem>(`/discipline/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
    onSuccess: async () => {
      await invaliderVieScolaire(queryClient);
    },
  });
}

export function useSupprimerDiscipline() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/discipline/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await invaliderVieScolaire(queryClient);
    },
  });
}

export interface ParametresEmploiDuTemps {
  classeId?: string | null;
  enseignantId?: string | null;
}

export function useEmploiDuTemps(params: ParametresEmploiDuTemps | null) {
  const recherche = new URLSearchParams();
  if (params?.classeId) recherche.set('classeId', params.classeId);
  if (params?.enseignantId) recherche.set('enseignantId', params.enseignantId);
  return useQuery({
    queryKey: ['emploi-du-temps', params?.classeId ?? '', params?.enseignantId ?? ''],
    queryFn: () => apiFetch<EmploiDuTempsResponse>(`/emploi-du-temps?${recherche.toString()}`),
    enabled: params !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useCreerCreneau() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerCreneauPayload) =>
      apiFetch<CreneauEmploiDuTemps>('/emploi-du-temps', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['emploi-du-temps'] }),
        queryClient.invalidateQueries({ queryKey: ['appel'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useModifierCreneau() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & CreerCreneauPayload) =>
      apiFetch<CreneauEmploiDuTemps>(`/emploi-du-temps/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['emploi-du-temps'] }),
        queryClient.invalidateQueries({ queryKey: ['appel'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

export function useSupprimerCreneau() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/emploi-du-temps/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['emploi-du-temps'] }),
        queryClient.invalidateQueries({ queryKey: ['appel'] }),
        queryClient.invalidateQueries({ queryKey: ['journal'] }),
      ]);
    },
  });
}

// ─── Finance (P5) ────────────────────────────────────────────────────────────

export interface ParametresSituation {
  page?: number;
  pageSize?: number;
  classeId?: string;
  statut?: string;
  recherche?: string;
}

export function useSituationFinanciere(params: ParametresSituation) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const recherche = new URLSearchParams();
  recherche.set('page', String(page));
  recherche.set('pageSize', String(pageSize));
  if (params.classeId) recherche.set('classeId', params.classeId);
  if (params.statut) recherche.set('statut', params.statut);
  if (params.recherche) recherche.set('recherche', params.recherche);
  return useQuery({
    queryKey: ['finance', 'situation', page, pageSize, params.classeId ?? '', params.statut ?? '', params.recherche ?? ''],
    queryFn: () => apiFetch<SituationFinanciereResponse>(`/finance/situation?${recherche.toString()}`),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useDossierFinancier(eleveId: string | null) {
  return useQuery({
    queryKey: ['finance', 'dossier', eleveId ?? ''],
    queryFn: () => apiFetch<DossierFinancier>(`/finance/eleves/${encodeURIComponent(eleveId ?? '')}`),
    enabled: eleveId !== null,
    retry: false,
  });
}

function invaliderFinance(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['finance'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['journal'] }),
    queryClient.invalidateQueries({ queryKey: ['eleve'] }),
  ]);
}

export function useEncaisserPaiement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerPaiementPayload) =>
      apiFetch<PaiementItem & { dejaEnregistre?: boolean }>('/finance/paiements', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: async () => {
      toast('Paiement encaissé, reçu émis.');
      await invaliderFinance(queryClient);
    },
  });
}

export function useAnnulerPaiement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, motif }: { id: string; motif: string }) =>
      apiFetch<PaiementItem>(`/finance/paiements/${encodeURIComponent(id)}/annuler`, {
        method: 'POST',
        body: { motif },
      }),
    onSuccess: async () => {
      toast('Paiement annulé.', 'info');
      await invaliderFinance(queryClient);
    },
  });
}

export interface ParametresPaiements {
  page?: number;
  pageSize?: number;
  classeId?: string;
  mode?: string;
  statut?: string;
  dateDu?: string;
  dateAu?: string;
  recherche?: string;
}

export function usePaiements(params: ParametresPaiements) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const recherche = new URLSearchParams();
  recherche.set('page', String(page));
  recherche.set('pageSize', String(pageSize));
  if (params.classeId) recherche.set('classeId', params.classeId);
  if (params.mode) recherche.set('mode', params.mode);
  if (params.statut) recherche.set('statut', params.statut);
  if (params.dateDu) recherche.set('dateDu', params.dateDu);
  if (params.dateAu) recherche.set('dateAu', params.dateAu);
  if (params.recherche) recherche.set('recherche', params.recherche);
  return useQuery({
    queryKey: [
      'finance',
      'paiements',
      page,
      pageSize,
      params.classeId ?? '',
      params.mode ?? '',
      params.statut ?? '',
      params.dateDu ?? '',
      params.dateAu ?? '',
      params.recherche ?? '',
    ],
    queryFn: () => apiFetch<PaiementsResponse>(`/finance/paiements?${recherche.toString()}`),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useRemises(params: { classeId?: string; actif?: string } = {}) {
  const recherche = new URLSearchParams();
  if (params.classeId) recherche.set('classeId', params.classeId);
  if (params.actif) recherche.set('actif', params.actif);
  const suffixe = recherche.toString();
  return useQuery({
    queryKey: ['finance', 'remises', params.classeId ?? '', params.actif ?? ''],
    queryFn: () => apiFetch<RemisesResponse>(`/finance/remises${suffixe ? `?${suffixe}` : ''}`),
    retry: false,
  });
}

export function useCreerRemise() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerRemisePayload) =>
      apiFetch<RemiseItem>('/finance/remises', { method: 'POST', body: payload }),
    onSuccess: async () => {
      await invaliderFinance(queryClient);
    },
  });
}

export function useModifierRemise() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string; actif?: boolean; valeur?: number; motif?: string }) =>
      apiFetch<RemiseItem>(`/finance/remises/${encodeURIComponent(id)}`, { method: 'PATCH', body: payload }),
    onSuccess: async () => {
      await invaliderFinance(queryClient);
    },
  });
}

export function useFraisClasses() {
  return useQuery({
    queryKey: ['finance', 'frais'],
    queryFn: () => apiFetch<FraisClassesResponse>('/finance/frais'),
    retry: false,
  });
}

export function useModifierFrais() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ classeId, ...payload }: { classeId: string } & ModifierFraisPayload) =>
      apiFetch<{
        classeId: string;
        frais: { montantInscription: number; montantScolarite: number; facture: number };
        echeances: unknown[];
      }>(`/finance/frais/${encodeURIComponent(classeId)}`, { method: 'PUT', body: payload }),
    onSuccess: async () => {
      await invaliderFinance(queryClient);
    },
  });
}

export function useMesFinances() {
  return useQuery({
    queryKey: ['finance', 'mes'],
    queryFn: () => apiFetch<MesFinancesResponse>('/finance/mes'),
    retry: false,
  });
}

// ─── Pilotage & clôture (P6) ────────────────────────────────────────────────

export function useStatistiquesPilotage(anneeId: string | null) {
  return useQuery({
    queryKey: ['pilotage', 'statistiques', anneeId ?? 'active'],
    queryFn: () =>
      apiFetch<StatistiquesPilotage>(
        `/pilotage/statistiques${anneeId ? `?anneeId=${encodeURIComponent(anneeId)}` : ''}`,
      ),
    retry: false,
  });
}

export function useArchivesAnnee(anneeId: string | null) {
  return useQuery({
    queryKey: ['pilotage', 'archives', anneeId ?? ''],
    queryFn: () => apiFetch<ArchivesAnnee>(`/pilotage/archives?anneeId=${encodeURIComponent(anneeId ?? '')}`),
    enabled: anneeId !== null,
    retry: false,
  });
}

export function useApercuCloture(enabled: boolean) {
  return useQuery({
    queryKey: ['pilotage', 'cloture', 'apercu'],
    queryFn: () => apiFetch<ApercuCloture>('/pilotage/cloture/apercu'),
    enabled,
    retry: false,
  });
}

export function useCloturerAnnee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CloturePayload) =>
      apiFetch<ClotureResultat>('/pilotage/cloture', { method: 'POST', body: payload }),
    onSuccess: async () => {
      // Nouvelle année active : toutes les données (classes, périodes, élèves,
      // finance, tableau de bord, journal) changent de référentiel.
      await queryClient.invalidateQueries();
    },
  });
}

export function useInscriptionOptions(eleveId: string | null) {
  return useQuery({
    queryKey: ['eleve', eleveId ?? '', 'inscription-options'],
    queryFn: () =>
      apiFetch<{ annees: InscriptionOptionAnnee[] }>(
        `/eleves/${encodeURIComponent(eleveId ?? '')}/inscription-options`,
      ),
    enabled: eleveId !== null,
    retry: false,
  });
}

function invaliderInscriptionsEleve(queryClient: ReturnType<typeof useQueryClient>, eleveId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['eleve', eleveId] }),
    queryClient.invalidateQueries({ queryKey: ['eleves'] }),
    queryClient.invalidateQueries({ queryKey: ['classes'] }),
    queryClient.invalidateQueries({ queryKey: ['classe'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['journal'] }),
    queryClient.invalidateQueries({ queryKey: ['pilotage'] }),
  ]);
}

export function useReinscrireEleve(eleveId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { anneeScolaireId: string; classeId: string; dateEntree?: string }) =>
      apiFetch<{ inscriptionId: string; annee: string; classe: string }>(
        `/eleves/${encodeURIComponent(eleveId)}/inscriptions`,
        { method: 'POST', body: payload },
      ),
    onSuccess: async () => {
      await invaliderInscriptionsEleve(queryClient, eleveId);
    },
  });
}

export function useChangerClasseEleve(eleveId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ inscriptionId, classeId }: { inscriptionId: string; classeId: string }) =>
      apiFetch<{ ok: boolean; inscriptionId: string; classe: { id: string; nom: string } }>(
        `/eleves/${encodeURIComponent(eleveId)}/inscriptions/${encodeURIComponent(inscriptionId)}`,
        { method: 'PATCH', body: { classeId } },
      ),
    onSuccess: async () => {
      toast('Élève changé de classe.');
      await invaliderInscriptionsEleve(queryClient, eleveId);
    },
  });
}

// ─── États financiers (P6.5 — lot 1) ────────────────────────────────────────

export interface ParametresSousSeuil {
  classeId?: string;
  cycleId?: string;
  mode: 'montant' | 'pourcentage';
  seuil: number;
}

export function useSousSeuil(params: ParametresSousSeuil) {
  const recherche = new URLSearchParams();
  recherche.set('mode', params.mode);
  recherche.set('seuil', String(params.seuil));
  if (params.classeId) recherche.set('classeId', params.classeId);
  if (params.cycleId) recherche.set('cycleId', params.cycleId);
  return useQuery({
    queryKey: ['finance', 'etats', 'sous-seuil', params.mode, params.seuil, params.classeId ?? '', params.cycleId ?? ''],
    queryFn: () => apiFetch<SousSeuilResponse>(`/finance/etats/sous-seuil?${recherche.toString()}`),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useEtatInscriptions() {
  return useQuery({
    queryKey: ['finance', 'etats', 'inscriptions'],
    queryFn: () => apiFetch<EtatInscriptionsResponse>('/finance/etats/inscriptions'),
    retry: false,
  });
}

export function useBilanParCycle() {
  return useQuery({
    queryKey: ['finance', 'etats', 'par-cycle'],
    queryFn: () => apiFetch<BilanParCycleResponse>('/finance/etats/par-cycle'),
    retry: false,
  });
}

export function useCaisse(date: string) {
  return useQuery({
    queryKey: ['finance', 'etats', 'caisse', date],
    queryFn: () => apiFetch<CaisseResponse>(`/finance/etats/caisse?date=${encodeURIComponent(date)}`),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

// ─── Courbe de performance d'un élève (P6.5 — lot 2) ────────────────────────

export function usePerformanceEleve(eleveId: string | null) {
  return useQuery({
    queryKey: ['bulletins', 'performance', eleveId],
    queryFn: () => apiFetch<PerformanceEleveResponse>(`/bulletins/${encodeURIComponent(eleveId ?? '')}/performance`),
    enabled: Boolean(eleveId),
    retry: false,
  });
}

// ─── Multi-établissements (P6.5 — L6.8, super administrateur) ───────────────

export function useEcoles() {
  return useQuery({
    queryKey: ['ecoles'],
    queryFn: () => apiFetch<EcolesListeResponse>('/ecoles'),
    retry: false,
  });
}

export function useCreerEcole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreerEcolePayload) =>
      apiFetch<CreerEcoleResponse>('/ecoles', { method: 'POST', body: payload }),
    onSuccess: async (reponse) => {
      toast(`Établissement « ${reponse.ecole.nom} » créé.`);
      await queryClient.invalidateQueries({ queryKey: ['ecoles'] });
    },
  });
}

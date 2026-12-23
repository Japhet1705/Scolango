import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';
import type {
  ClasseItem,
  DashboardData,
  EleveDetail,
  ElevesPage,
  EtablissementInfo,
  JournalPage,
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

import type { Tonalite } from '@/components/ui';
import type { StatutEcheance, StatutSolde } from '@/lib/types';

/** Couleurs de badge partagées par les écrans Finance. */
export const TONS_SOLDE: Record<StatutSolde, Tonalite> = {
  solde: 'ok',
  partiel: 'warn',
  impaye: 'danger',
  trop_percu: 'accent',
};

export const TONS_ECHEANCE: Record<StatutEcheance, Tonalite> = {
  payee: 'ok',
  partielle: 'warn',
  en_retard: 'danger',
  a_venir: 'neutral',
};

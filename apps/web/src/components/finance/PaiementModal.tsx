import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, Receipt } from 'lucide-react';
import { ApiError, telechargerFichier } from '@/lib/api';
import { useDossierFinancier, useEncaisserPaiement } from '@/lib/queries';
import {
  dateLocaleIso,
  formatMontant,
  libelleModePaiement,
  libelleTypePaiement,
  nomComplet,
} from '@/lib/format';
import type { ModePaiement, PaiementItem, TypePaiement } from '@/lib/types';
import { Alert, Button, Input, Modal, Select, Skeleton } from '@/components/ui';

const MODES: ModePaiement[] = ['Especes', 'Wave', 'OrangeMoney', 'MTN', 'Cheque', 'Virement'];
const TYPES: TypePaiement[] = ['scolarite', 'inscription', 'autre'];

/**
 * Modale d'encaissement : montant, type, date, mode, référence, échéance.
 * Une clé d'idempotence est générée à l'ouverture pour qu'un double clic
 * n'écrive qu'un seul paiement.
 */
export function PaiementModal({ eleveId, onFermer }: { eleveId: string; onFermer: () => void }) {
  const dossier = useDossierFinancier(eleveId);
  const encaisser = useEncaisserPaiement();

  const [montant, setMontant] = useState('');
  const [montantTouche, setMontantTouche] = useState(false);
  const [type, setType] = useState<TypePaiement>('scolarite');
  const [datePaiement, setDatePaiement] = useState(dateLocaleIso());
  const [mode, setMode] = useState<ModePaiement>('Especes');
  const [reference, setReference] = useState('');
  const [echeanceId, setEcheanceId] = useState('');
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGlobale, setErreurGlobale] = useState<string | null>(null);
  const [resultat, setResultat] = useState<PaiementItem | null>(null);
  const [telechargement, setTelechargement] = useState(false);
  const [erreurRecu, setErreurRecu] = useState<string | null>(null);
  const [cleIdempotence] = useState(() =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `paiement-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );

  const data = dossier.data;

  useEffect(() => {
    if (data && !montantTouche) {
      const reste = Math.max(0, data.resume.solde);
      setMontant(reste > 0 ? String(reste) : '');
    }
  }, [data, montantTouche]);

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const locaux: Record<string, string> = {};
    const valeur = Number(montant);
    if (!montant.trim() || !Number.isFinite(valeur) || valeur <= 0) {
      locaux.montant = 'Saisissez un montant supérieur à zéro.';
    }
    if (!datePaiement) locaux.datePaiement = 'La date est requise.';
    setErreurs(locaux);
    setErreurGlobale(null);
    if (Object.keys(locaux).length > 0) return;

    try {
      const cree = await encaisser.mutateAsync({
        eleveId,
        montant: valeur,
        type,
        datePaiement,
        mode,
        reference: reference.trim() || null,
        echeanceId: echeanceId || null,
        cleIdempotence,
      });
      setResultat(cree);
    } catch (err) {
      if (err instanceof ApiError) {
        setErreurGlobale(err.message);
        if (Array.isArray(err.details)) {
          const champs: Record<string, string> = {};
          for (const detail of err.details as Array<{ path?: string | null; message?: string }>) {
            if (detail.path) champs[detail.path.split('.').pop() ?? detail.path] = detail.message ?? 'Valeur invalide.';
          }
          setErreurs(champs);
        }
      } else {
        setErreurGlobale('Encaissement impossible. Réessayez.');
      }
    }
  }

  async function telechargerRecu() {
    if (!resultat) return;
    setTelechargement(true);
    setErreurRecu(null);
    try {
      await telechargerFichier(
        `/finance/paiements/${encodeURIComponent(resultat.id)}/recu`,
        `recu-${resultat.recuNumero}.pdf`,
      );
    } catch (err) {
      setErreurRecu(err instanceof ApiError ? err.message : 'Téléchargement impossible. Réessayez.');
    } finally {
      setTelechargement(false);
    }
  }

  if (resultat) {
    return (
      <Modal
        ouvert
        onFermer={onFermer}
        titre="Paiement enregistré"
        description={data ? `${nomComplet(data.eleve)} · ${data.eleve.classe.nom}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={onFermer}>
              Fermer
            </Button>
            <Button icon={Download} loading={telechargement} onClick={() => void telechargerRecu()}>
              Télécharger le reçu
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-ok/25 bg-ok-soft px-4 py-3">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
            <div>
              <p className="text-[13.5px] font-semibold text-ink">Paiement encaissé</p>
              <p className="mt-0.5 text-[12.5px] text-ink-2">
                Reçu n° <span className="font-mono">{resultat.recuNumero}</span> ·{' '}
                {formatMontant(resultat.montant, data?.devise)} · {libelleModePaiement(resultat.mode)}
              </p>
            </div>
          </div>
          {data ? (
            <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-paper px-3 py-2.5 text-[12.5px] sm:grid-cols-3">
              <div>
                <p className="text-muted">Net à payer</p>
                <p className="font-mono text-[13px] text-ink tabular">{formatMontant(data.resume.montantDu, data.devise)}</p>
              </div>
              <div>
                <p className="text-muted">Total encaissé</p>
                <p className="font-mono text-[13px] text-ink tabular">{formatMontant(data.resume.paye, data.devise)}</p>
              </div>
              <div>
                <p className="text-muted">{data.resume.solde < 0 ? 'Trop-perçu' : 'Reste à payer'}</p>
                <p className="font-mono text-[13px] font-semibold text-ink tabular">
                  {formatMontant(Math.abs(data.resume.solde), data.devise)}
                </p>
              </div>
            </div>
          ) : null}
          {erreurRecu ? <Alert>{erreurRecu}</Alert> : null}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      ouvert
      onFermer={onFermer}
      large
      titre="Encaisser un paiement"
      description={
        data
          ? `${nomComplet(data.eleve)} · ${data.eleve.classe.nom} · ${data.eleve.matricule}`
          : 'Chargement de la situation de l’élève…'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onFermer}>
            Annuler
          </Button>
          <Button type="submit" form="form-paiement" icon={Receipt} loading={encaisser.isPending}>
            Encaisser le paiement
          </Button>
        </>
      }
    >
      <form id="form-paiement" onSubmit={soumettre} noValidate className="space-y-4">
        {dossier.isLoading ? (
          <Skeleton className="h-20" />
        ) : dossier.isError ? (
          <Alert>
            {dossier.error instanceof ApiError ? dossier.error.message : 'Situation financière indisponible.'}
          </Alert>
        ) : data ? (
          <div className="grid grid-cols-2 gap-3 rounded-md border border-line bg-paper px-3 py-2.5 text-[12.5px] sm:grid-cols-4">
            <div>
              <p className="text-muted">Facturé</p>
              <p className="font-mono text-[13px] text-ink tabular">{formatMontant(data.resume.facture, data.devise)}</p>
            </div>
            <div>
              <p className="text-muted">Remises</p>
              <p className="font-mono text-[13px] text-ink tabular">
                {formatMontant(data.resume.remiseTotale, data.devise)}
              </p>
            </div>
            <div>
              <p className="text-muted">Net à payer</p>
              <p className="font-mono text-[13px] text-ink tabular">
                {formatMontant(data.resume.montantDu, data.devise)}
              </p>
            </div>
            <div>
              <p className="text-muted">{data.resume.solde < 0 ? 'Trop-perçu' : 'Reste à payer'}</p>
              <p className="font-mono text-[13px] font-semibold text-ink tabular">
                {formatMontant(Math.abs(data.resume.solde), data.devise)}
              </p>
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Montant"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={montant}
            onChange={(evenement) => {
              setMontant(evenement.target.value);
              setMontantTouche(true);
            }}
            error={erreurs.montant}
            hint={data && data.resume.solde > 0 ? `Reste à payer : ${formatMontant(data.resume.solde, data.devise)}` : undefined}
            autoFocus
          />
          <Select
            label="Type de paiement"
            value={type}
            onChange={(evenement) => setType(evenement.target.value as TypePaiement)}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {libelleTypePaiement(t)}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Date du paiement"
            type="date"
            value={datePaiement}
            onChange={(evenement) => setDatePaiement(evenement.target.value)}
            error={erreurs.datePaiement}
          />
          <Select
            label="Mode de paiement"
            value={mode}
            onChange={(evenement) => setMode(evenement.target.value as ModePaiement)}
          >
            {MODES.map((m) => (
              <option key={m} value={m}>
                {libelleModePaiement(m)}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Référence (facultative)"
            value={reference}
            onChange={(evenement) => setReference(evenement.target.value)}
            placeholder="N° de transaction, chèque…"
            maxLength={80}
            error={erreurs.reference}
          />
          <Select
            label="Échéance concernée (facultative)"
            value={echeanceId}
            onChange={(evenement) => setEcheanceId(evenement.target.value)}
            disabled={!data || data.echeances.length === 0}
          >
            <option value="">Non affectée</option>
            {(data?.echeances ?? []).map((echeance) => (
              <option key={echeance.id} value={echeance.id}>
                {echeance.libelle} · reste {formatMontant(Math.max(0, echeance.montant - echeance.paye), data?.devise)}
              </option>
            ))}
          </Select>
        </div>

        {erreurGlobale ? <Alert>{erreurGlobale}</Alert> : null}

        <p className="text-[11.5px] leading-snug text-muted">
          Un reçu numéroté est généré automatiquement. Une seule écriture par clic : le formulaire
          est protégé contre les doubles envois.
        </p>
      </form>
    </Modal>
  );
}

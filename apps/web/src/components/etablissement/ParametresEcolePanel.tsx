import { useState, type FormEvent } from 'react';
import { CalendarOff, Calculator, Percent, Save, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useModifierParametresEcole } from '@/lib/queries';
import type { ParametresEcole } from '@/lib/types';
import { formatDate } from '@/lib/format';
import { Alert, Button, Card, Input } from '@/components/ui';

const JOURS: Array<{ valeur: number; libelle: string }> = [
  { valeur: 1, libelle: 'Lundi' },
  { valeur: 2, libelle: 'Mardi' },
  { valeur: 3, libelle: 'Mercredi' },
  { valeur: 4, libelle: 'Jeudi' },
  { valeur: 5, libelle: 'Vendredi' },
  { valeur: 6, libelle: 'Samedi' },
];

const nombre = (valeur: string): number => {
  const propre = valeur.trim().replace(',', '.');
  return propre === '' ? Number.NaN : Number(propre);
};

function Ligne({ label, valeur, aide }: { label: string; valeur: string; aide?: string }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-2.5 last:border-b-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
      <dt className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">{label}</dt>
      <dd className="text-[13.5px] text-ink-2 sm:text-right">
        {valeur}
        {aide ? <span className="block text-[11px] text-muted">{aide}</span> : null}
      </dd>
    </div>
  );
}

/**
 * Paramètres de l'établissement (P6.5 — lot 6) : barèmes de mentions et de
 * décisions, jours de classe et fériés, préfixes de numérotation et
 * pondération de la formule de moyenne.
 */
export function ParametresEcolePanel({
  parametres,
  peutGerer,
}: {
  parametres: ParametresEcole;
  peutGerer: boolean;
}) {
  const modifier = useModifierParametresEcole();
  const [mentions, setMentions] = useState({ ...parametres.mentions });
  const [decisions, setDecisions] = useState({ ...parametres.decisions });
  const [joursClasse, setJoursClasse] = useState<number[]>([...parametres.joursClasse]);
  const [feries, setFeries] = useState<string[]>([...parametres.feries]);
  const [nouveauFerie, setNouveauFerie] = useState('');
  const [prefixeMatricule, setPrefixeMatricule] = useState(parametres.prefixes.matricule);
  const [prefixeRecu, setPrefixeRecu] = useState(parametres.prefixes.recu);
  const [poidsDevoirs, setPoidsDevoirs] = useState(String(parametres.notation.poidsDevoirs));
  const [poidsCompositions, setPoidsCompositions] = useState(String(parametres.notation.poidsCompositions));
  const [erreur, setErreur] = useState<string | null>(null);

  if (!peutGerer) {
    return (
      <Card title="Barèmes et paramètres de l’établissement" description="Réglages appliqués aux bulletins, statistiques et documents.">
        <dl>
          <Ligne label="Mentions" valeur={`Très Bien ≥ ${parametres.mentions.tb} · Bien ≥ ${parametres.mentions.b} · Assez Bien ≥ ${parametres.mentions.ab} · Passable ≥ ${parametres.mentions.passable}`} />
          <Ligne label="Décisions" valeur={`Admis ≥ ${parametres.decisions.admis} · Passage ≥ ${parametres.decisions.passageConditionnel} · Redoublement ≥ ${parametres.decisions.redouble}`} aide="En dessous du seuil de redoublement : exclusion." />
          <Ligne label="Jours de classe" valeur={JOURS.filter((j) => parametres.joursClasse.includes(j.valeur)).map((j) => j.libelle).join(', ') || '—'} />
          <Ligne label="Jours fériés" valeur={parametres.feries.length > 0 ? parametres.feries.map((f) => formatDate(f)).join(', ') : 'Aucun'} />
          <Ligne label="Numérotation" valeur={`Matricule ${parametres.prefixes.matricule}-AA-NNNN · Reçu ${parametres.prefixes.recu}-AAAA-NNNNN`} />
          <Ligne label="Formule de moyenne" valeur={`(${parametres.notation.poidsDevoirs} × devoirs + ${parametres.notation.poidsCompositions} × compositions) / ${parametres.notation.poidsDevoirs + parametres.notation.poidsCompositions}`} aide="Notes sur 20." />
        </dl>
      </Card>
    );
  }

  function basculerJour(valeur: number) {
    setJoursClasse((jours) => (jours.includes(valeur) ? jours.filter((j) => j !== valeur) : [...jours, valeur].sort((a, b) => a - b)));
  }

  function ajouterFerie() {
    const date = nouveauFerie.trim();
    if (!date) return;
    setFeries((liste) => (liste.includes(date) ? liste : [...liste, date].sort()));
    setNouveauFerie('');
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    setErreur(null);
    const valeursMentions = { tb: nombre(String(mentions.tb)), b: nombre(String(mentions.b)), ab: nombre(String(mentions.ab)), passable: nombre(String(mentions.passable)) };
    if (Object.values(valeursMentions).some((v) => !Number.isFinite(v))) {
      setErreur('Renseignez les quatre seuils de mention (nombres entre 0 et 20).');
      return;
    }
    if (!(valeursMentions.tb > valeursMentions.b && valeursMentions.b > valeursMentions.ab && valeursMentions.ab > valeursMentions.passable)) {
      setErreur('Les seuils de mention doivent être strictement décroissants (Très Bien > Bien > Assez Bien > Passable).');
      return;
    }
    const valeursDecisions = {
      admis: nombre(String(decisions.admis)),
      passageConditionnel: nombre(String(decisions.passageConditionnel)),
      redouble: nombre(String(decisions.redouble)),
    };
    if (Object.values(valeursDecisions).some((v) => !Number.isFinite(v))) {
      setErreur('Renseignez les trois seuils de décision (nombres entre 0 et 20).');
      return;
    }
    if (!(valeursDecisions.admis > valeursDecisions.passageConditionnel && valeursDecisions.passageConditionnel > valeursDecisions.redouble)) {
      setErreur('Les seuils de décision doivent être strictement décroissants (Admis > Passage conditionnel > Redoublement).');
      return;
    }
    if (joursClasse.length === 0) {
      setErreur('Sélectionnez au moins un jour de classe.');
      return;
    }
    const pDevoirs = nombre(poidsDevoirs);
    const pCompositions = nombre(poidsCompositions);
    if (!Number.isFinite(pDevoirs) || pDevoirs < 0.1 || pDevoirs > 10 || !Number.isFinite(pCompositions) || pCompositions < 0.1 || pCompositions > 10) {
      setErreur('Les poids de la formule de moyenne doivent être compris entre 0,1 et 10.');
      return;
    }
    try {
      await modifier.mutateAsync({
        mentions: valeursMentions,
        decisions: valeursDecisions,
        joursClasse: [...joursClasse].sort((a, b) => a - b),
        feries: [...feries].sort(),
        prefixes: { matricule: prefixeMatricule.trim().toUpperCase(), recu: prefixeRecu.trim().toUpperCase() },
        notation: { poidsDevoirs: pDevoirs, poidsCompositions: pCompositions },
        affectations: parametres.affectations,
      });
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    }
  }

  return (
    <Card
      title="Barèmes et paramètres de l’établissement"
      description="Ces réglages s’appliquent aux bulletins, aux statistiques, aux décisions de clôture et à la numérotation."
      actions={<Button type="submit" form="form-parametres" icon={Save} loading={modifier.isPending}>Enregistrer</Button>}
    >
      <form id="form-parametres" onSubmit={soumettre} noValidate className="space-y-6">
        <section>
          <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Percent size={14} className="text-accent" aria-hidden="true" /> Barème des mentions
          </h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <Input label="Très Bien à partir de" type="number" min={0} max={20} step={0.5} value={String(mentions.tb)} onChange={(e) => setMentions({ ...mentions, tb: Number(e.target.value) })} />
            <Input label="Bien à partir de" type="number" min={0} max={20} step={0.5} value={String(mentions.b)} onChange={(e) => setMentions({ ...mentions, b: Number(e.target.value) })} />
            <Input label="Assez Bien à partir de" type="number" min={0} max={20} step={0.5} value={String(mentions.ab)} onChange={(e) => setMentions({ ...mentions, ab: Number(e.target.value) })} />
            <Input label="Passable à partir de" type="number" min={0} max={20} step={0.5} value={String(mentions.passable)} onChange={(e) => setMentions({ ...mentions, passable: Number(e.target.value) })} hint="En dessous : Insuffisant." />
          </div>
        </section>

        <section>
          <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Calculator size={14} className="text-accent" aria-hidden="true" /> Décisions de fin d’année
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Admis à partir de" type="number" min={0} max={20} step={0.5} value={String(decisions.admis)} onChange={(e) => setDecisions({ ...decisions, admis: Number(e.target.value) })} />
            <Input label="Passage conditionnel à partir de" type="number" min={0} max={20} step={0.5} value={String(decisions.passageConditionnel)} onChange={(e) => setDecisions({ ...decisions, passageConditionnel: Number(e.target.value) })} />
            <Input label="Redoublement à partir de" type="number" min={0} max={20} step={0.5} value={String(decisions.redouble)} onChange={(e) => setDecisions({ ...decisions, redouble: Number(e.target.value) })} hint="En dessous : exclusion." />
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-[13px] font-semibold text-ink">Jours de classe</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Jours de classe">
            {JOURS.map((jour) => {
              const actif = joursClasse.includes(jour.valeur);
              return (
                <button
                  key={jour.valeur}
                  type="button"
                  aria-pressed={actif}
                  onClick={() => basculerJour(jour.valeur)}
                  className={
                    actif
                      ? 'rounded-md border border-accent bg-accent-soft px-3 py-1.5 text-[12.5px] font-medium text-accent'
                      : 'rounded-md border border-line bg-surface px-3 py-1.5 text-[12.5px] text-ink-2 hover:border-line-strong'
                  }
                >
                  {jour.libelle}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11.5px] text-muted">
            Sert au calcul des jours ouvrés (taux de présence, assiduité dans les statistiques).
          </p>
        </section>

        <section>
          <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink">
            <CalendarOff size={14} className="text-accent" aria-hidden="true" /> Jours fériés
          </h3>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-48">
              <Input label="Ajouter une date" type="date" value={nouveauFerie} onChange={(e) => setNouveauFerie(e.target.value)} />
            </div>
            <Button type="button" variant="secondary" onClick={ajouterFerie} disabled={!nouveauFerie}>Ajouter</Button>
          </div>
          {feries.length === 0 ? (
            <p className="mt-2 text-[12px] text-muted">Aucun jour férié enregistré.</p>
          ) : (
            <ul className="mt-3 flex flex-wrap gap-2">
              {feries.map((date) => (
                <li key={date} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-paper px-2.5 py-1 text-[12px] text-ink-2">
                  {formatDate(date)}
                  <button
                    type="button"
                    onClick={() => setFeries((liste) => liste.filter((f) => f !== date))}
                    aria-label={`Retirer le ${formatDate(date)}`}
                    className="rounded p-0.5 text-muted hover:bg-surface-2 hover:text-ink"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[13px] font-semibold text-ink">Numérotation</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Préfixe matricule"
                value={prefixeMatricule}
                maxLength={8}
                onChange={(e) => setPrefixeMatricule(e.target.value.toUpperCase())}
                hint={`Exemple : ${(prefixeMatricule || 'MAT').toUpperCase()}-26-0001`}
              />
              <Input
                label="Préfixe reçu"
                value={prefixeRecu}
                maxLength={8}
                onChange={(e) => setPrefixeRecu(e.target.value.toUpperCase())}
                hint={`Exemple : ${(prefixeRecu || 'REC').toUpperCase()}-2026-00001`}
              />
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-[13px] font-semibold text-ink">Formule de moyenne (notes sur 20)</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Poids des devoirs"
                type="number"
                min={0.1}
                max={10}
                step={0.5}
                value={poidsDevoirs}
                onChange={(e) => setPoidsDevoirs(e.target.value)}
              />
              <Input
                label="Poids des compositions"
                type="number"
                min={0.1}
                max={10}
                step={0.5}
                value={poidsCompositions}
                onChange={(e) => setPoidsCompositions(e.target.value)}
              />
            </div>
            <p className="mt-2 text-[11.5px] text-muted">
              Moyenne = ({poidsDevoirs || '1'} × devoirs + {poidsCompositions || '2'} × compositions) /{' '}
              {Number(poidsDevoirs || 1) + Number(poidsCompositions || 2)}. Par défaut 1 / 2 : (devoirs + 2 × compositions) / 3.
            </p>
          </div>
        </section>

        {erreur ? <Alert>{erreur}</Alert> : null}
      </form>
    </Card>
  );
}

import { useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useModifierAssets } from '@/lib/queries';
import type { EtablissementInfo } from '@/lib/types';
import { Alert, Button, Card } from '@/components/ui';

type TypeAsset = 'logo' | 'signature' | 'cachet';

const LIBELLES: Record<TypeAsset, { titre: string; description: string }> = {
  logo: {
    titre: 'Logo de l’établissement',
    description: 'Affiché en tête des bulletins (PNG ou JPEG, 500 Ko max).',
  },
  signature: {
    titre: 'Signature du chef d’établissement',
    description: 'Apposée au-dessus de la ligne « Le Proviseur » des bulletins.',
  },
  cachet: {
    titre: 'Cachet officiel',
    description: 'Apposé à côté de la signature sur les bulletins.',
  },
};

const CHAMPS: Record<TypeAsset, 'logoPath' | 'signaturePath' | 'cachetPath'> = {
  logo: 'logoPath',
  signature: 'signaturePath',
  cachet: 'cachetPath',
};

const TAILLE_MAX = 500 * 1024;
const TYPES: TypeAsset[] = ['logo', 'signature', 'cachet'];

/** Téléversement du logo, de la signature et du cachet officiels (data URL, ≤ 500 Ko). */
export function AssetsEcolePanel({
  ecole,
  peutGerer,
}: {
  ecole: EtablissementInfo['ecole'];
  peutGerer: boolean;
}) {
  const modifier = useModifierAssets();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<TypeAsset | null>(null);
  const refs = {
    logo: useRef<HTMLInputElement>(null),
    signature: useRef<HTMLInputElement>(null),
    cachet: useRef<HTMLInputElement>(null),
  };

  async function envoyer(type: TypeAsset, dataUrl: string | null) {
    setErreur(null);
    setEnCours(type);
    try {
      await modifier.mutateAsync({ type, dataUrl });
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Enregistrement impossible. Réessayez.');
    } finally {
      setEnCours(null);
    }
  }

  function lireFichier(type: TypeAsset, fichier: File) {
    setErreur(null);
    if (fichier.type !== 'image/png' && fichier.type !== 'image/jpeg') {
      setErreur('Formats acceptés : PNG ou JPEG.');
      return;
    }
    if (fichier.size > TAILLE_MAX) {
      setErreur('Image trop volumineuse (500 Ko maximum).');
      return;
    }
    const lecteur = new FileReader();
    lecteur.onload = () => {
      const dataUrl = typeof lecteur.result === 'string' ? lecteur.result : null;
      if (!dataUrl) {
        setErreur('Lecture du fichier impossible.');
        return;
      }
      void envoyer(type, dataUrl);
    };
    lecteur.onerror = () => setErreur('Lecture du fichier impossible.');
    lecteur.readAsDataURL(fichier);
  }

  return (
    <Card
      title="Logo, signature et cachet officiels"
      description="Images apposées sur les bulletins et documents officiels (PNG ou JPEG, 500 Ko maximum)."
    >
      {erreur ? (
        <div className="mb-4">
          <Alert>{erreur}</Alert>
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        {TYPES.map((type) => {
          const dataUrl = ecole[CHAMPS[type]];
          return (
            <div key={type} className="flex flex-col gap-3 rounded-lg border border-line bg-paper/50 p-3">
              <div>
                <p className="text-[13px] font-medium text-ink">{LIBELLES[type].titre}</p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{LIBELLES[type].description}</p>
              </div>
              <div className="flex h-24 items-center justify-center rounded-md border border-dashed border-line bg-surface">
                {dataUrl ? (
                  <img src={dataUrl} alt={LIBELLES[type].titre} className="max-h-20 max-w-full object-contain" />
                ) : (
                  <span className="text-[11.5px] text-muted">Aucune image</span>
                )}
              </div>
              {peutGerer ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={refs[type]}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(evenement) => {
                      const fichier = evenement.target.files?.[0];
                      if (fichier) lireFichier(type, fichier);
                      evenement.target.value = '';
                    }}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Upload}
                    loading={enCours === type}
                    onClick={() => refs[type].current?.click()}
                  >
                    {dataUrl ? 'Remplacer' : 'Choisir une image'}
                  </Button>
                  {dataUrl ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      disabled={enCours !== null}
                      onClick={() => void envoyer(type, null)}
                    >
                      Retirer
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

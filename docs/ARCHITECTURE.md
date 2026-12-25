# Architecture — Scolango v2

## Vue d'ensemble

```
apps/web (React 19, Vite)
   │  fetch /api/* (Bearer court + cookie httpOnly pour le renouvellement)
   ▼
apps/api (Fastify 5)
   │  @scolango/domain : règles pures, schémas Zod, permissions
   │  @scolango/db     : client Prisma 7
   ▼
PostgreSQL 16+
```

- **`packages/domain`** ne dépend ni de la base, ni de React : ce sont des fonctions pures
  (`calculerMoyenneMatiere`, `calculerMoyenneGenerale`, `calculerClassement`, `decisionFinAnnee`,
  `montantDu`, `solde`, `statutEcheance`, `tauxRecouvrement`, `nombreEnLettres`, `formatMatricule`,
  `formatRecu`, `can`, …) et des schémas Zod partagés. Couverture : 98,6 % des lignes.
- **`packages/db`** contient l'unique schéma Prisma, les migrations et le seed. Le client est
  construit par la fonction `createPrismaClient(connectionString)` : l'application l'injecte,
  les tests peuvent fournir une autre base.
- **`apps/api`** expose des routes REST sous `/api`, filtrées par `ecoleId` issu du jeton.
  Les gardes `authenticate` et `requirePermission(permission)` sont enregistrées comme
  décorateurs Fastify.
- **`apps/web`** garde le jeton d'accès en mémoire et s'appuie sur le cookie `scolango_rt`
  (httpOnly, rotation) pour retrouver la session au chargement.

## Multi-tenant

Toutes les tables métier portent `ecoleId`. Les contraintes d'unicité sont composées avec
`ecoleId` (matricule, e-mail, numéro de reçu). L'API ne lit jamais un `ecoleId` fourni par le
client : il vient du jeton signé. L'interface est mono-école au lancement ; le schéma accepte
plusieurs écoles sans migration.

## Modèle de données (P1)

- **Référentiel** : `Ecole`, `AnneeScolaire`, `Cycle`, `Niveau`, `Serie`, `Classe`, `Matiere`,
  `ClasseMatiere` (coefficient + enseignant portés par le couple classe × matière).
- **Scolarité** : `Eleve`, `Tuteur`, `EleveTuteur`, `Inscription` (élève × année × classe × statut
  — cœur de l'historique), `Periode`, `Note`, `Appreciation` (texte par élève × période × matière,
  ou appréciation générale), `Presence`, `Creneau`, `EvenementDiscipline`.
- **Finance** : `FraisScolaire`, `Echeance`, `Remise`, `Paiement` (annulation par écriture
  inverse, clé d'idempotence, numéro de reçu unique par école).
- **Comptes & traçabilité** : `Utilisateur` (10 rôles), `RefreshToken` (haché, rotation),
  `JournalAudit`, `PieceJointe`, `Sequence` (compteurs matricule / reçu par école).

Choix structurants :
1. **`Decimal`** pour tous les montants, jamais `Float`.
2. **Pas de suppression dure** des faits (notes, paiements, présences) : on annule ou on archive.
3. **`Inscription`** porte le parcours : une réinscription crée une nouvelle ligne, l'ancienne
   reste consultable.
4. Les dates d'échéance et de naissance sont des `date` (sans heure) ; les horodatages sont des
   `timestamp`.

## Authentification

1. `POST /api/auth/login` vérifie Argon2id, incrémente les échecs, verrouille 15 min après 5
   échecs, crée un jeton de rafraîchissement aléatoire (48 octets), stocke son **SHA-256**,
   pose le cookie `scolango_rt` (`httpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Secure` en
   production) et renvoie un JWT d'accès de 15 min.
2. `POST /api/auth/refresh` fait tourner le jeton dans une transaction (l'ancien est révoqué,
   un nouveau est émis, `remplaceParId` relie les deux). Rejouer un ancien cookie renvoie 401.
3. `POST /api/auth/logout` révoque le jeton courant et efface le cookie.
4. Le front ne stocke jamais le jeton d'accès dans `localStorage`.

## Permissions

`ROLE_PERMISSIONS` (dans `packages/domain/src/rbac.ts`) est l'unique source de vérité :
l'API l'utilise dans `requirePermission`, le front dans `<Guard>` et pour construire le menu.
Permissions ajoutées ou retirées → les deux côtés suivent immédiatement.

## Inscription d'un élève et matricule

`POST /api/eleves` (permission `eleves.ecrire`) crée en une transaction : la séquence de
matricule de l'année (`Sequence`, clé `MATRICULE:AAAA`, incrément atomique), l'élève, le tuteur
et le lien `EleveTuteur` s'il est fourni, puis l'`Inscription` dans la classe. Le matricule
suit `formatMatricule` (`MAT-25-0033`). Le contrôle vérifie que la classe appartient bien à
l'année demandée et que la date de naissance n'est pas dans le futur.

`POST /api/classes` (permission `classes.ecrire`) crée la classe, ses `ClasseMatiere`
(coefficient, enseignant) et, si fournis, ses `FraisScolaire`. Refus : nom déjà pris dans
l'année (409), série d'un autre niveau (400), matière ou enseignant hors établissement (400).
Le référentiel des formulaires est exposé par `GET /api/referentiel`.

### Cycle de vie (P2)

- `GET /api/classes/:id`, `PATCH /api/classes/:id` (nom, niveau, série, capacité, professeur
  principal, matières et frais) : une matière qui porte déjà des notes ne peut pas être retirée
  de la classe (`MATIERE_AVEC_NOTES`, 409) ; `frais: null` supprime les frais de l'année.
  `DELETE /api/classes/:id` est refusé dès qu'une inscription existe (`CLASSE_UTILISEE`).
- `PATCH /api/eleves/:id` : identité + tuteur prioritaire (créé s'il n'existe pas, mis à jour
  sinon) ; `POST /api/eleves/:id/statut` : `{ statut, motif?, dateSortie? }` sur l'inscription
  active (ou `inscriptionId`) ; le retour à `actif` efface la date de sortie et le motif.
- `POST /api/eleves/import` : `{ csv, anneeScolaireId, classeId?, dryRun? }`. L'analyse est faite
  dans le domaine (`analyserImportEleves`) : séparateur détecté (`;`, `,`, tabulation), en-têtes
  normalisés (accents/casse), dates `AAAA-MM-JJ` ou `JJ/MM/AAAA`, sexe M/F/Fille/Garçon. L'API
  ajoute la résolution de classe (colonne `classe` ou classe par défaut) et la détection des
  doublons (nom + prénom + date de naissance, dans la base et dans le fichier). `dryRun: true`
  renvoie le rapport sans écrire ; sinon les lignes valides sont créées en une transaction
  (séquence de matricule incrémentée du nombre de lignes) et les lignes en erreur sont ignorées
  puis listées.
- `GET/POST/PATCH/DELETE /api/matieres` (`matieres.lire` / `matieres.ecrire`) : code en
  majuscules unique par école, refus de suppression si une `ClasseMatiere` ou un `Creneau`
  l'utilise (`MATIERE_UTILISEE`, 409).
- `POST /api/utilisateurs`, `PATCH /api/utilisateurs/:id`,
  `POST /api/utilisateurs/:id/reinitialiser-mot-de-passe` (`utilisateurs.gerer`) : mot de passe
  généré (12 caractères) s'il n'est pas fourni et renvoyé une seule fois ; un compte désactivé
  perd ses sessions ; garde-fous : pas d'auto-désactivation ni d'auto-changement de rôle, il
  reste toujours au moins un administrateur actif, le rôle `superadmin` n'est pas attribuable
  par l'API.
- **Cartes scolaires** : composant `CarteEleve` (340 × 214 px) utilisé par
  `/eleves/:id/carte` et `/cartes` (planche par classe). L'impression est gérée en CSS
  (`@media print` dans `styles.css`) : masquage de la navigation, palette claire forcée,
  `print-color-adjust: exact`, 2 cartes par ligne et `break-inside: avoid`.

### Notes, bulletins et appréciations (P3)

- **Périodes** (`GET/POST/PATCH/DELETE /api/periodes`, `POST /api/periodes/:id/verrouiller`) :
  lecture avec `notes.lire`, écriture avec `notes.verrouiller`. Le rang (`ordre`) est unique par
  année (409 `ORDRE_EXISTANT`) ; une période qui porte des notes ou des appréciations ne peut pas
  être supprimée (409 `PERIODE_UTILISEE`) ; le verrouillage fige notes et appréciations
  (409 `PERIODE_VERROUILLEE`).
- **Grille de saisie** : `GET /api/notes/grille?classeMatiereId=&periodeId=&type=` renvoie les
  élèves actifs de la classe, la note existante pour ce type d'évaluation (`interro1`, `interro2`,
  `devoir`, `composition`, `examen`) et les statistiques (moyenne, min, max, taux de réussite) ;
  `PUT /api/notes/grille` enregistre un lot `{ notes: [{ eleveId, valeur | null }] }` en
  transaction (valeur `null` = efface la note). Un enseignant n'écrit que pour les matières dont
  il est responsable ; les rôles portant `notes.verrouiller` (censeur, directeur, admin) peuvent
  tout saisir. Un élève hors classe est refusé (`ELEVE_HORS_CLASSE`), une note hors 0–20 aussi
  (`VALIDATION`).
- **Import CSV de notes** : `POST /api/notes/import` analyse le fichier dans le domaine
  (`analyserImportNotes`, colonnes `matricule` et `note`, séparateur `;`, tabulation ou `,`),
  résout les matricules dans la classe, ignore les lignes en erreur et les notes vides (une note
  existante est conservée), puis enregistre les lignes valides. `modeleCsvImportNotes` génère le
  modèle pré-rempli avec les matricules de la classe.
- **Bulletins** (`apps/api/src/lib/evaluation.ts`) : `construireBulletinsClasse` calcule avec le
  moteur du domaine les moyennes par matière (devoirs / compositions), la moyenne générale
  pondérée, les rangs par matière et le rang général avec ex-aequo, la mention, les absences et
  retards de la période, puis les statistiques de classe (moyenne, min, max, taux de réussite,
  par matière). Routes : `GET /api/bulletins/classe/:classeId?periodeId=` (personnel
  pédagogique), `GET /api/bulletins/:eleveId?periodeId=`, `GET /api/bulletins/mes` (parent : ses
  enfants ; élève : lui-même). Un parent ou un élève ne voit que ses propres bulletins (403 sinon).
- **PDF** (`apps/api/src/lib/pdf-bulletin.ts`) : `GET /api/bulletins/:eleveId/pdf` et
  `GET /api/bulletins/classe/:classeId/pdf` produisent un PDF pdfkit (polices DejaVu embarquées
  dans `apps/api/assets/fonts`), un élève par page : en-tête de l'école, identification, tableau
  des matières (devoirs, composition, moyenne, points, rang, appréciation), synthèse et bloc
  signatures. Le front télécharge ces fichiers via `telechargerFichier` (fetch authentifié puis
  `blob`), en réutilisant le nom de fichier du `Content-Disposition`.
- **Appréciations** : `PUT /api/bulletins/:eleveId/appreciations`
  `{ periodeId, classeMatiereId?, texte }` — une appréciation par matière (l'enseignant de la
  matière ou un rôle `notes.verrouiller`) et une appréciation générale de conseil (rôles
  `notes.verrouiller`). Un texte vide supprime l'appréciation. La route met à jour l'appréciation
  existante pour le même couple (élève, période, matière) plutôt que d'en créer une seconde.

### Vie scolaire — présences, discipline, emploi du temps (P4)

- **Règles pures** (`packages/domain/src/vie-scolaire.ts`) : `jourSemaine` (1 = lundi … 6 = samedi),
  `nombreJoursOuvres(du, au)` (jours ouvrés lundi–vendredi), `tauxPresence(absences, joursOuvres)`,
  `compterAssiduite` (absences, justifiées / non justifiées, retards), `joursAbsenceDistincts`,
  `dureeMinutes`, `plagesSeChevauchent`, `detecterConflitsCreneaux` (conflit de classe,
  d'enseignant ou de salle) et `trierCreneaux`.
- **Appel** : `GET /api/presences/appel?classeId=&date=&creneauId=` (personnel uniquement,
  `personnelVieScolaire`) renvoie la classe, les élèves actifs de l'année avec leur présence
  enregistrée pour la date et la séance (`creneauId` absent ou nul = appel de la journée),
  les créneaux du jour (`creneauxJour`), les statistiques (`effectif`, `appeles`, `presents`,
  `absents`, `retards`, `nonAppeles`) et `peutSaisir`. Un créneau d'une autre classe
  (`CRENEAU_INVALIDE`) ou d'un autre jour (`CRENEAU_HORS_JOUR`) est refusé en 400.
  `PUT /api/presences/appel` `{ classeId, date, creneauId?, lignes: [{ eleveId, statut, motif?, justifie? }] }`
  (`presences.saisir`) enregistre en une transaction des `upsert` sur la clé (élève, date,
  créneau) : une ligne par élève et par séance, réenregistrer met à jour le statut, le motif et
  la justification. Un élève hors de la classe active est refusé (`ELEVE_HORS_CLASSE`). L'appel
  d'une journée et l'appel d'un créneau sont indépendants : enregistrer l'un n'écrase pas l'autre.
- **Suivi** : `GET /api/presences/suivi?classeId=&periodeId=` agrège par élève les absences
  (justifiées / non justifiées) et les retards sur la période ou l'année, calcule les jours
  ouvrés écoulés (`min(aujourd'hui, fin de période)`) et le taux de présence ; la réponse porte
  `du`, `au`, `joursOuvres`, `statistiques` et les lignes `eleves` triées par absences. La
  période est bornée par ses dates (ou par l'année scolaire si `periodeId` est absent).
  `GET /api/presences/eleves/:eleveId?periodeId=` détaille les événements d'un élève (date,
  statut, motif, justifié, créneau) ; `POST /api/presences/:id/justifier` `{ justifie, motif? }`
  bascule la justification d'une absence ou d'un retard (audit).
  `GET /api/presences/mes` renvoie `{ annee, eleves: [...] }` pour les comptes **parent** (tous
  leurs enfants) et **élève** (lui-même) : compteurs, taux de présence et cinq dernières
  absences / retards ; les autres rôles reçoivent 403.
- **Discipline** (`/api/discipline`, lecture `presences.lire`, écriture `presences.saisir`) :
  `GET ?classeId=&eleveId=&type=&page=&pageSize=` (liste paginée, classe résolue par
  inscription active de l'année en cours), `POST` (201), `PATCH /:id`, `DELETE /:id`.
  Champs d'un événement : date, type (`avertissement`, `blame`, `exclusion`, `autre`), motif
  (3–500 caractères), sanction facultative (200 max), durée en jours (0–60), `saisiPar`
  (utilisateur). Un **enseignant** ne peut consigner que pour un élève d'une de ses classes et
  ne peut modifier ou supprimer que les événements qu'il a lui-même saisis (403 sinon) ; le
  censeur, le surveillant, l'administration et le directeur voient et gèrent tout. Chaque
  écriture est journalisée (`discipline.creer`, `discipline.modifier`, `discipline.supprimer`).
- **Emploi du temps** (`/api/emploi-du-temps`, lecture `emploi_du_temps.lire`, écriture
  `emploi_du_temps.ecrire` pour directeur et admin) : `GET ?classeId=` ou `?enseignantId=`
  (un élève reçoit toujours l'emploi du temps de sa classe active ; un `classeId` différent est
  refusé en 403) ; la réponse
  porte `{ classe, enseignant, data }` avec les créneaux triés par jour et heure, enrichis de
  la matière, de l'enseignant et de la salle. `POST`, `PATCH /:id`, `DELETE /:id` vérifient
  d'abord l'appartenance à l'école puis, via `verifierConflits` (qui recharge les créneaux de
  l'école et applique `detecterConflitsCreneaux`), les chevauchements de **classe**, d'**enseignant**
  et de **salle** → 409 `CONFLIT_EMPLOI_DU_TEMPS` avec le détail (`details.conflits`). Le schéma
  Zod `creneauSchema` impose jour 1–6, heures `HH:MM` et `heureFin > heureDebut`. La suppression
  d'un créneau laisse les présences déjà saisies sur ce créneau (rattachées à la journée).

### Finance — situation, encaissements, remises et frais (P5)

- **Règles pures** (`packages/domain/src/finance.ts`) : `montantFacture`, `montantRemise`
  (pourcentage ou montant, plafonné au facturé), `montantDu`, `totalPaye` (les paiements annulés
  sont ignorés), `solde`, `statutSolde` (`solde`, `partiel`, `impaye`, `trop_percu`),
  `tauxRecouvrement`, `statutEcheance` (`payee`, `partielle`, `en_retard`, `a_venir`),
  `nombreEnLettres` / `montantEnLettres` (règles françaises : « deux cent cinquante mille »,
  « quatre-vingts », « soixante et onze ») et `formatRecu` (`REC-AAAA-NNNNN`).
- **Situation des paiements** : `GET /api/finance/situation?classeId=&statut=&recherche=&page=&pageSize=`
  (personnel, `personnelFinance`) agrège pour chaque élève actif de l'année : frais de sa classe,
  remises actives, paiements validés → `facture`, `remise`, `montantDu`, `paye`, `solde`, `statut`.
  Les filtres (classe, statut, recherche insensible aux accents sur nom / prénom / matricule)
  s'appliquent avant la pagination ; les statistiques (facturé, remises, net à payer, encaissé,
  reste, taux de recouvrement, nombre d'impayés / partiels / soldés / trop-perçus) sont calculées
  sur la sélection courante. Tri par solde décroissant puis nom.
- **Dossier financier** : `GET /api/finance/eleves/:eleveId` renvoie l'identité et la classe de
  l'élève, les frais de la classe, les remises (actives et inactives), les échéances de la classe
  avec le montant reçu par échéance et son statut, les paiements (validés et annulés) avec le
  caissier et l'échéance, et le résumé `{ facture, remiseTotale, montantDu, paye, solde, statut }`.
- **Encaissements** : `POST /api/finance/paiements` (`finance.encaisser` — comptable et admin) :
  `{ eleveId, montant, type, datePaiement, mode, reference?, echeanceId?, cleIdempotence? }`.
  L'élève doit avoir une inscription active sur l'année (`ELEVE_NON_INSCRIT`, 400) et l'échéance,
  si fournie, appartenir aux frais de sa classe (`ECHEANCE_INVALIDE`, 400). Dans une transaction :
  la séquence `RECU:AAAA` est incrémentée (`Sequence`, `upsert` atomique), le numéro
  `REC-AAAA-NNNNN` est calculé (`formatRecu`, année de la date de paiement) et le paiement est créé
  (`caissierId` = auteur). Une clé d'idempotence déjà vue (même école) renvoie 200 avec le paiement
  existant (`dejaEnregistre: true`) sans nouvelle écriture — y compris en cas de course sur l'index
  unique. `POST /api/finance/paiements/:id/annuler` `{ motif }` (3–300 caractères) pose
  `statut = annule`, `annuleLe`, `annuleParId` et `motifAnnulation` ; un paiement déjà annulé
  renvoie 409. Aucune suppression dure : le paiement annulé reste dans le journal et n'est plus
  compté dans les encaissements. Chaque opération est journalisée (`finance.paiement`,
  `finance.annulation`).
- **Journal des encaissements** : `GET /api/finance/paiements?classeId=&mode=&statut=&dateDu=&dateAu=&recherche=&page=&pageSize=`
  (personnel) : liste paginée triée par date de paiement décroissante, avec élève, classe, objet
  (type + échéance), mode, référence, caissier, montant, statut, motif d'annulation ; statistiques
  de la sélection (`total`, `encaisse`, `nbEncaisse`, `nbAnnules`).
- **Reçu PDF** : `GET /api/finance/paiements/:id/recu` (`finance.lire`) produit un reçu A5 pdfkit
  (`apps/api/src/lib/pdf-recu.ts`) : en-tête de l'école, numéro et date, bloc élève, objet, mode,
  caissier, montant réglé, montant en lettres, signatures, pied de page ; un bandeau rouge
  « PAIEMENT ANNULÉ » est ajouté pour un paiement annulé. Un compte parent ne télécharge que les
  reçus de ses propres enfants (403 sinon), le personnel voit tous les reçus de l'école.
- **Remises** : `GET /api/finance/remises?classeId=&eleveId=&actif=` (personnel),
  `POST /api/finance/remises` et `PATCH /api/finance/remises/:id` (`finance.gerer` — comptable et
  admin). Champs : `type` (`montant` | `pourcentage`), `valeur` (> 0, ≤ 100 pour un pourcentage),
  `motif` (3–200 caractères), `actif`. La désactivation est douce (`actif: false`) : la remise
  reste dans l'historique mais n'est plus déduite. `autoriseParId` = auteur de la création.
- **Frais et échéanciers** : `GET /api/finance/frais` (personnel) liste les classes de l'année avec
  leurs frais (`montantInscription`, `montantScolarite`, `facture`), leurs échéances (montant reçu
  par échéance, statut, date limite) et leur effectif. `PUT /api/finance/frais/:id` (`finance.gerer`,
  `id` = classe) : `{ montantInscription, montantScolarite, echeances?: [{ libelle, montant, dateLimite }] }`.
  Le schéma Zod impose que la somme des échéances égale la scolarité (`VALIDATION`, 400). Les
  échéances sont réconciliées par `ordre` (mise à jour en place, création des nouvelles, suppression
  des échéances en trop) ; une échéance qui porte des paiements ne peut pas être supprimée
  (`ECHEANCE_UTILISEE`, 409, vérifié avant toute écriture). `frais` est créé par `upsert` si la
  classe n'en avait pas. Audit `finance.frais.modifier`.
- **Espace parent** : `GET /api/finance/mes` (rôle `parent` uniquement) renvoie, pour chaque enfant
  inscrit sur l'année, le résumé (`facture`, `remiseTotale`, `montantDu`, `paye`, `solde`, `statut`),
  l'échéancier avec les montants reçus et les six derniers paiements.

### Pilotage, clôture d'année et archives (P6)

- **Règles pures** (`packages/domain/src/pilotage.ts`) : `statistiquesMoyennes` (effectif, évalués,
  moyenne, min/max, taux de réussite ≥ seuil, mentions), `decalerDateUnAn` (29 février → 28),
  `anneeSuivanteLibelle` / `proposerAnneeSuivante` (libellé « AAAA-AAAA » incrémenté, dates +1 an),
  `classeSuivanteProposee` (niveau d'ordre + 1, même série préférée, sinon première classe du
  niveau, sinon `null`), `estDernierNiveau`, `propositionReinscription` (exclusion → sortie ;
  redouble → même classe ; admis / passage conditionnel / décision manuelle → classe suivante),
  `statutSortieCloture` (exclusion → `exclu` ; admis en classe terminale → `diplome`), libellés
  `LIBELLES_DECISION`. Schémas Zod : `clotureSchema` (dates cohérentes, ordres de périodes
  uniques, pas de doublon d'élève, `reinscrire` ⇔ `classeCibleId`), `creerInscriptionSchema`,
  `changerClasseSchema`, `inscriptionParamsSchema`, `statistiquesQuerySchema`, `archivesQuerySchema`.
- **Statistiques** : `GET /api/pilotage/statistiques?anneeId=` (permission `statistiques.lire` —
  admin, directeur, censeur, comptable) agrège pour l'année active ou une année archivée :
  effectifs et parité par classe ; réussite par période et par classe (moyennes générales
  recalculées avec `calculerMoyenneGenerale`, moyennes annuelles avec `calculerMoyenneAnnuelle`,
  `statistiquesMoyennes`) ; finances par classe et par mode d'encaissement (mêmes formules que la
  situation : `montantFacture`, `montantDu`, `totalPaye`, `tauxRecouvrement`) ; assiduité
  (`nombreJoursOuvres`, `compterAssiduite`, `joursAbsenceDistincts`, `tauxPresence`) ; discipline
  (`parType`) ; **impayés** (`impayes.liste` : pour chaque élève actif, échéances dont la date
  limite est passée et dont le reste dû > 0 — paiements rattachés à l'échéance déduits —, montant
  échu, solde total, jours de retard max, tuteur prioritaire ; `disponible` seulement pour l'année
  en cours). Réponse : `{ annee, annees, devise, effectifs, reussite, finances, assiduite,
  discipline, impayes }`.
- **Archives** : `GET /api/pilotage/archives?anneeId=` renvoie l'année, ses classes (effectif
  actif), ses périodes et `peutImprimerBulletins` (`can(role, 'notes.lire')`). Un comptable
  consulte les archives sans bouton d'impression ; les bulletins restent générés par
  `GET /api/bulletins/classe/:classeId/pdf?periodeId=` (fonctionne sur une année clôturée).
- **Aperçu de clôture** : `GET /api/pilotage/cloture/apercu` (`etablissement.gerer` — admin,
  directeur) exige une année active non clôturée (`AUCUNE_ANNEE_ACTIVE` / `ANNEE_DEJA_CLOTUREE`,
  409). Il propose : année suivante (libellé, dates +1 an), périodes clonées (dates +1 an),
  classes cibles (`classesSuivantes[].sourceId` = classe de l'année à clôturer dont le clone
  accueillera l'élève, avec `serieId` pour recalculer la proposition côté front) et pour chaque
  inscription active : moyenne annuelle, `decisionFinAnnee` proposée, réinscription et classe
  cible proposées (`propositionReinscription`).
- **Clôture** : `POST /api/pilotage/cloture` `{ anneeSuivante: { libelle, dateDebut, dateFin },
  eleves: [{ inscriptionId, decision, reinscrire, classeCibleId }] }`. Validations hors
  transaction : libellé déjà pris (`ANNEE_EXISTANTE`, 409), inscription hors année active
  (`INSCRIPTION_INVALIDE`, 400), classe cible hors année (`CLASSE_INVALIDE`, 400). Une seule
  transaction (`timeout` 60 s) : re-vérification de l'année active, création et activation de
  l'année suivante, ancienne année `active = false` + `clotureeLe`, clonage des classes (niveau,
  série, capacité, prof principal) avec `classeMatieres`, `fraisScolaires` et `echeances` décalées
  d'un an, `periodes` décalées d'un an (non verrouillées), puis pour chaque élève : décision
  enregistrée sur l'ancienne inscription (`decisionFinAnnee`), sortie motivée si non réinscrit
  (`statutSortieCloture` → `exclu` ou `diplome`, `dateSortie` = fin de l'année, motif), nouvelle
  inscription (`statut: actif`, `dateEntree` = début de l'année suivante) dans le clone de la
  classe cible. Aucune suppression ; audit `annee.cloturer`. Réponse 201 : `{ anneeCloturee,
  anneeSuivante, classesClonnees, periodesCreees, reinscrits, nonReinscrits }`.
- **Réinscription et changement de classe** (routes `eleves`) : `GET /api/eleves/annees`
  (liste des années pour le filtre de la liste des élèves), `GET /api/eleves/:id/inscription-options`
  (années non clôturées avec `dejaInscrit` et classes), `POST /api/eleves/:id/inscriptions`
  (`{ anneeScolaireId, classeId, dateEntree? }` → 201 ; 409 `ELEVE_DEJA_INSCRIT` ; 409
  `ANNEE_CLOTUREE` ; 400 `CLASSE_INVALIDE` si la classe n'appartient pas à l'année) et
  `PATCH /api/eleves/:id/inscriptions/:inscriptionId` `{ classeId }` (changement de classe dans
  la même année ; 409 `ANNEE_CLOTUREE` sur une année clôturée ; même classe → 200 sans écriture).
  Audits `eleve.inscrire` et `eleve.changer_classe`.

## Gestion des erreurs

Toutes les erreurs sortent au format :

```json
{ "error": { "code": "IDENTIFIANTS_INCORRECTS", "message": "E-mail ou mot de passe incorrect." } }
```

`details` apparaît pour les erreurs de validation (`400 VALIDATION`, liste `path` / `message`).
Les codes Prisma connus sont traduits : `P2002` → 409, `P2025` → 404, `P2003` → 409.

## Front

- **Routes** (TanStack Router, code-based) : `/`, `/login`, `/eleves`, `/eleves/nouveau`,
  `/eleves/import`, `/eleves/$eleveId`, `/eleves/$eleveId/modifier`, `/eleves/$eleveId/carte`,
  `/classes`, `/classes/nouvelle`, `/classes/$classeId/modifier`, `/matieres`, `/cartes`,
  `/notes`, `/presences`, `/emploi-du-temps`, `/finance`, `/pilotage`, `/etablissement`,
  `/utilisateurs`, `/journal`.
- **État serveur** : TanStack Query (`useDashboard`, `useEleves`, `useClasses`, `useClasse`,
  `useMatieres`, `useEleve`, `useUtilisateurs`, `useJournal`, `useEtablissement`,
  `useReferentiel`, `usePeriodes`, `useGrilleNotes`, `useBulletinsClasse`, `useBulletinEleve`,
  `useMesBulletins`, `useAppel`, `useSuiviPresences`, `usePresenceEleve`, `useMesPresences`,
  `useDiscipline`, `useEmploiDuTemps`, `useSituationFinanciere`, `useDossierFinancier`,
  `usePaiements`, `useRemises`, `useFraisClasses`, `useMesFinances`, `useAnneesEleves`,
  `useClassesAnnee`, `useInscriptionOptions`, `useStatistiquesPilotage`, `useArchivesAnnee`,
  `useApercuCloture`) et mutations avec invalidation
  (`useCreerClasse`, `useModifierClasse`, `useSupprimerClasse`, `useCreerEleve`, `useModifierEleve`,
  `useChangerStatutEleve`, `useImporterEleves`, `useCreerMatiere`, `useModifierMatiere`,
  `useSupprimerMatiere`, `useCreerUtilisateur`, `useModifierUtilisateur`,
  `useReinitialiserMotDePasse`, `useCreerPeriode`, `useModifierPeriode`, `useVerrouillerPeriode`,
  `useSupprimerPeriode`, `useEnregistrerNotes`, `useImporterNotes`, `useEnregistrerAppreciation`,
  `useEnregistrerAppel`, `useJustifierPresence`, `useCreerDiscipline`, `useModifierDiscipline`,
  `useSupprimerDiscipline`, `useCreerCreneau`, `useModifierCreneau`, `useSupprimerCreneau`,
  `useEncaisserPaiement`, `useAnnulerPaiement`, `useCreerRemise`, `useModifierRemise`,
  `useModifierFrais`, `useReinscrireEleve`, `useChangerClasseEleve`, `useCloturerAnnee`).
  Les pages sont chargées à la demande (chunks séparés ; Recharts n'est téléchargé qu'avec le
  tableau de bord et les statistiques).
- **Écran Notes & bulletins** (`/notes`) : onglets « Saisie des notes » (grille éditable,
  statistiques en direct, import CSV), « Bulletins & classement » (cartes de synthèse, classement,
  modale de bulletin avec appréciations et PDF) et « Périodes » (`notes.verrouiller`). Les comptes
  parent / élève y voient uniquement leurs bulletins ; « Mon espace » (`/`) leur sert d'accueil.
- **Écran Présences** (`/presences`) : pour le personnel, trois onglets — « Appel »
  (`AppelPanel` : classe, date, séance journée ou créneau, boutons Présent / Absent / Retard,
  motif et case « Justifié » pour les absents et retards, compteurs en direct, « Tout présent »,
  bannière de confirmation), « Suivi des absences » (`SuiviPresencesPanel` : statistiques,
  tableau par élève, modale de détail avec Justifier / Déjustifier) et « Discipline »
  (`DisciplinePanel` : liste filtrable par classe, création / édition / suppression ; un
  enseignant ne voit les actions que sur ses propres événements). Les comptes parent et élève
  voient `MesPresencesPanel` à la place (cartes par enfant : taux de présence, jours de classe,
  absences justifiées ou non, retards, dernières absences). « Mon espace » (`/`) ajoute une
  section « Assiduité » sous les bulletins.
- **Écran Emploi du temps** (`/emploi-du-temps`) : grille lundi–samedi par classe ou par
  enseignant (sélecteur segmenté, choix limité à la classe de l'élève pour ce rôle), cartes de
  cours (horaire, matière, enseignant ou classe, salle) avec actions modifier / supprimer pour
  `emploi_du_temps.ecrire`, formulaire de créneau (classe, matière, enseignant pré-rempli depuis
  la matière, jour, heures, salle) affichant en tête de formulaire les conflits renvoyés par
  l'API. Un parent n'a pas accès à l'écran (403 API, entrée absente du menu).
- **Écran Comptabilité** (`/finance`) : pour le personnel ayant `finance.lire`, quatre onglets —
  « Situation des paiements » (`SituationPanel` : quatre cartes de statistiques, filtres classe /
  statut / recherche, tableau par élève avec solde coloré et statut, boutons Dossier et Encaisser),
  « Encaissements » (`PaiementsPanel` : filtres date / mode / statut / classe / recherche, bandeau
  d'encaissements, journal avec téléchargement du reçu et annulation motivée),
  « Remises » (`RemisesPanel` : liste, création, désactivation / réactivation) et « Frais &
  échéances » (`FraisPanel` : cartes par classe, formulaire de frais et d'échéancier avec contrôle
  de somme en direct et « Répartir en 3 tranches »). Les modales `PaiementModal` (clé d'idempotence
  générée à l'ouverture, écran de succès avec numéro de reçu et nouveau solde) et
  `DossierFinancierModal` (résumé, échéancier, remises, paiements avec reçus PDF) complètent
  l'écran. Un compte **parent** voit sur `/finance` et dans « Mon espace » le panneau
  `MesFinancesPanel` (situation, échéancier, derniers paiements et reçus de ses enfants).
- **Écran Pilotage** (`/pilotage`, permission `statistiques.lire`) : trois onglets —
  « Statistiques » (`StatistiquesPanel` : sélecteur d'année active ou archivée, cinq cartes KPI
  — effectif, moyenne générale, taux de réussite, recouvrement, présence —, quatre graphiques
  Recharts — moyenne par période, moyenne annuelle par classe, effectifs et parité empilés,
  recouvrement par classe encaissé / reste —, tableaux réussite par classe, finances par classe,
  encaissements par mode, assiduité par classe, tableau « Impayés à relancer » avec échéances,
  jours de retard et tuteur, export CSV de chaque tableau via `lib/csv.ts`), « Archives »
  (`ArchivesPanel` : année clôturée, matrice classes × périodes avec téléchargement des
  bulletins PDF si `notes.lire`) et « Clôture d'année » (`CloturePanel`, réservé à
  `etablissement.gerer` : formulaire année suivante, tableau des élèves avec sélecteurs
  Décision et Classe de l'année suivante — la décision recalcule la proposition avec
  `propositionReinscription`, modale de confirmation avec récapitulatif, écran de succès).
- **Fiche élève** : la carte « Scolarité » porte les actions « Changer de classe » (année active
  uniquement) et « Inscrire dans une année » (années non clôturées où l'élève n'est pas inscrit),
  chacune avec sa modale. La liste des élèves (`/eleves`) filtre par année scolaire
  (`useAnneesEleves`, classes de l'année chargées via `useClassesAnnee`).
- **Design system** : tokens CSS (`--paper`, `--surface`, `--ink`, `--accent`…) exposés à
  Tailwind 4 via `@theme inline`, thème clair par défaut + thème sombre (`data-theme="dark"`),
  primitives dans `components/ui.tsx` (Button, Input, Select, Card, Badge, BadgeMoyenne, Avatar,
  StatCard, ProgressBar, Table, Pagination, Skeleton, EmptyState, ErrorState, Alert, Modal).

### États financiers, paramétrage, pédagogie et confort (P6.5)

- **États financiers** (`GET /api/finance/etats/...`, permission `finance.lire`, personnel uniquement —
  parents, élèves et enseignants refusés) : `sous-seuil?mode=pourcentage|montant&seuil=&classeId=&cycleId=`
  (élèves dont le payé est inférieur au seuil, tri par pourcentage croissant, tuteur prioritaire joint) ;
  `inscriptions` (frais d'inscription dus / encaissés / reste par classe, hors remises) ; `par-cycle`
  (facturé, remises, net, encaissé, reste, taux par cycle → niveau → classe) ; `caisse?date=` (journal
  d'une journée : encaissements, annulations, ventilation par mode, net). L'onglet « États & bilans » de
  Comptabilité expose ces quatre états (exports CSV, impression du journal de caisse).
- **Courbe de performance** : `GET /api/bulletins/:eleveId/performance` (moyenne générale par période face
  à la moyenne de la classe, rang, effectif, mention) — carte Recharts sur la fiche élève (rôles `notes.lire`).
- **Listes de moyennes PDF** (A4 paysage, pdfkit, `lib/pdf-listes.ts`) :
  `GET /api/bulletins/classe/:classeId/liste-moyennes/pdf` (élèves × périodes, moyenne annuelle pondérée
  par le coefficient des périodes évaluées, mention, tri par moyenne) et
  `GET /api/bulletins/classe/:classeId/moyennes-matieres/pdf?periodeId=` (élèves × matières, moyenne
  générale, rang, légende code → intitulé).
- **Paramétrage de l'établissement** : `PUT /api/etablissement` (`etablissement.gerer`) modifie nom,
  adresse, ville, pays, devise (normalisée en majuscules), téléphone, e-mail et `dateCartes` (imprimée sur
  les cartes scolaires : « Émise le … ») ; `PUT /api/etablissement/assets` enregistre logo, signature et
  cachet officiels en data URL (PNG/JPEG ≤ 500 Ko, `bodyLimit` 1,5 Mo) — le logo est dessiné dans l'en-tête
  des bulletins PDF, la signature et le cachet près des visas. Le référentiel devient éditable :
  `POST/PATCH/DELETE /api/referentiel/cycles`, `/niveaux`, `/series` (`etablissement.gerer`), suppressions
  protégées dès qu'un enfant existe (409 `CYCLE_UTILISE`, `NIVEAU_UTILISE`, `SERIE_UTILISEE`), `GET
  /api/referentiel` renvoie désormais `cycles` et les compteurs `nbClasses` / `nbSeries` / `nbNiveaux`.
  Les périodes acceptent `dateConseil`, imprimée sur le bulletin (« séance du … »).
- **Confort & performance** : compression HTTP (`@fastify/compress`, seuil 1 Ko) ; index
  `Paiement(ecoleId, anneeScolaireId, statut)`, `Paiement(datePaiement)` et
  `Inscription(ecoleId, anneeScolaireId, statut)` (migration `index_performance`) ; toasts de confirmation
  (`lib/toast.ts`, `<Toaster/>` monté dans `AppShell`) branchés sur les mutations clés (paiement, annulation,
  notes, appel, changement de classe, établissement, images) ; palette de commandes `Ctrl+K` / `Cmd+K`
  (écrans autorisés, classes, élèves via recherche serveur) et raccourcis `g` puis lettre
  (`e` élèves, `c` classes, `m` matières, `k` cartes, `n` notes, `p` présences, `f` finance, `s` statistiques,
  `b` établissement, `u` utilisateurs, `j` journal, `t` accueil) — `components/CommandPalette.tsx` et `AppShell.tsx`.

### Paramètres par établissement et multi-écoles (P6.5 — lot 6)

- **Paramètres** (`Ecole.parametres`, JSON ; défauts dans `packages/domain/src/parametres.ts`,
  lecture tolérante `lireParametres`, écriture stricte `parametresEcoleSchema`,
  `GET/PUT /api/etablissement/parametres`, permission `etablissement.gerer`, panneau
  `ParametresEcolePanel`) : barèmes de mentions (`tb`, `b`, `ab`, `passable` strictement
  décroissants → `seuilsMentions`), seuils de décision (`admis`, `passageConditionnel`,
  `redouble`), jours de classe (1 = lundi … 6 = samedi) et jours fériés (dates ISO, utilisés par
  `nombreJoursOuvres` / l'assiduité), préfixes de numérotation (`matricule`, `recu` — appliqués
  par `formatMatricule` et la séquence des reçus), pondération de la moyenne
  (`poidsDevoirs`, `poidsCompositions`, défaut 1 et 2). Ces réglages sont consommés par les
  bulletins (`construireBulletinsClasse` → `mention`, `calculerMoyenneMatiere`,
  `calculerMoyenneGenerale`), les statistiques et l'aperçu de clôture (`decisionFinAnnee`), le
  tableau de bord, l'appel et les présences (via `chargerParametresEcole`).
- **Affectations par défaut** : `parametres.affectations` = matrice `niveauId × matiereId →
  enseignantId` (unicité par couple, 500 entrées max, validation dans `PUT
  /api/etablissement/parametres` : niveau, matière et enseignant actif de l'école, sinon 400
  `AFFECTATION_INVALIDE`). Panneau `AffectationsPanel` (onglet par niveau) dans Établissement ;
  le formulaire de classe (`FormulaireClasse`, `appliquerAffectations`) pré-remplit l'enseignant
  de chaque matière dès qu'on choisit le niveau, sans écraser un choix existant.
- **Multi-écoles** : permission `ecoles.gerer` réservée au rôle `superadmin` (l'`admin` garde
  toutes les autres permissions) ; `GET /api/ecoles` (liste : effectifs, utilisateurs, année
  active, dates de création) et `POST /api/ecoles` (`creerEcoleSchema` : nom, slug unique,
  coordonnées, devise, année scolaire active, compte administrateur). Création transactionnelle
  école + année active + admin (rôle `admin`), mot de passe temporaire de 12 caractères généré
  et renvoyé une seule fois (`motDePasseGenere`), connexion via `ecoleSlug` ; écran
  `/ecoles` (`EcolesPage`, `Guard permission="ecoles.gerer"`, entrée de navigation « Écoles »).
  Le compte de démonstration `superadmin@le-phare.ci` est ajouté au seed.

## Décisions (ADR courts)

| # | Décision | Raison |
|---|---|---|
| 1 | Fastify plutôt qu'Express | Validation et injection de tests natives, performances, écosystème de plugins maintenu |
| 2 | JWT court + refresh opaque haché en base | Révocation immédiate possible, pas de jeton longue durée lisible |
| 3 | Argon2id (@node-rs/argon2) | Recommandation OWASP 2024, binaire précompilé (pas de compilation native) |
| 4 | `Decimal` en base | Éviter les erreurs d'arrondi sur les montants |
| 5 | Moteur de calcul dans un package partagé | Une seule implémentation testée, utilisée par l'API et le front |
| 6 | PDF via pdfkit + polices DejaVu embarquées (P3) | Rendu déterministe sans Chromium, dépendance légère, un élève par page |
| 7 | Migration des données métier hors du navigateur | Le `localStorage` n'est plus la source de vérité (P1) |
| 8 | Vite 8 + plugin-react 6 | Cohérence d'une seule version de Vite dans tout le monorepo |

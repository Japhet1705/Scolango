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
  `montantDu`, `solde`, `tauxRecouvrement`, `formatMatricule`, `formatRecu`, `can`, …) et des
  schémas Zod partagés. Couverture : 100 % des lignes.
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
  — cœur de l'historique), `Periode`, `Note`, `Presence`, `Creneau`, `EvenementDiscipline`.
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

## Gestion des erreurs

Toutes les erreurs sortent au format :

```json
{ "error": { "code": "IDENTIFIANTS_INCORRECTS", "message": "E-mail ou mot de passe incorrect." } }
```

`details` apparaît pour les erreurs de validation (`400 VALIDATION`, liste `path` / `message`).
Les codes Prisma connus sont traduits : `P2002` → 409, `P2025` → 404, `P2003` → 409.

## Front

- **Routes** (TanStack Router, code-based) : `/`, `/login`, `/eleves`, `/eleves/nouveau`,
  `/eleves/$eleveId`, `/classes`, `/classes/nouvelle`, `/notes`, `/presences`,
  `/emploi-du-temps`, `/finance`, `/etablissement`, `/utilisateurs`, `/journal`.
- **État serveur** : TanStack Query (`useDashboard`, `useEleves`, `useClasses`, `useEleve`,
  `useUtilisateurs`, `useJournal`, `useEtablissement`). Les pages sont chargées à la demande
  (chunks séparés ; Recharts n'est téléchargé qu'avec le tableau de bord).
- **Design system** : tokens CSS (`--paper`, `--surface`, `--ink`, `--accent`…) exposés à
  Tailwind 4 via `@theme inline`, thème clair par défaut + thème sombre (`data-theme="dark"`),
  primitives dans `components/ui.tsx` (Button, Input, Select, Card, Badge, Avatar, StatCard,
  ProgressBar, Table, Pagination, Skeleton, EmptyState, ErrorState, Alert).

## Décisions (ADR courts)

| # | Décision | Raison |
|---|---|---|
| 1 | Fastify plutôt qu'Express | Validation et injection de tests natives, performances, écosystème de plugins maintenu |
| 2 | JWT court + refresh opaque haché en base | Révocation immédiate possible, pas de jeton longue durée lisible |
| 3 | Argon2id (@node-rs/argon2) | Recommandation OWASP 2024, binaire précompilé (pas de compilation native) |
| 4 | `Decimal` en base | Éviter les erreurs d'arrondi sur les montants |
| 5 | Moteur de calcul dans un package partagé | Une seule implémentation testée, utilisée par l'API et le front |
| 6 | PDF via `@react-pdf/renderer` (phase 3) | Pas de Chromium à embarquer, rendu déterministe |
| 7 | Migration des données métier hors du navigateur | Le `localStorage` n'est plus la source de vérité (P1) |
| 8 | Vite 8 + plugin-react 6 | Cohérence d'une seule version de Vite dans tout le monorepo |

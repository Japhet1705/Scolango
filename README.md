# Scolango v2

**ERP scolaire pour les établissements d'Afrique subsaharienne francophone.**
Élèves, classes, notes, présences, finance et pilotage — servis par une API unique, pensés pour
plusieurs postes et pour l'impression.

> **État : phases 1 (Socle), 2 (Référentiel & élèves), 3 (Notes & bulletins), 4 (Vie scolaire),
> 5 (Finance) et 6 (Pilotage & clôture) livrées.** Connexion, rôles et permissions, API, base
> PostgreSQL, design system, seed réaliste, écrans Élèves / Classes / Matières / Cartes scolaires /
> Établissement / Utilisateurs / Journal d'audit, création et modification de classes, inscription
> et modification d'élèves, import CSV, gestion des comptes, **notes, périodes, bulletins PDF et
> appréciations**, **appel, suivi des absences, discipline et emploi du temps**, **situation des
> paiements, encaissements avec reçus PDF, remises et échéanciers par classe**, **statistiques de
> pilotage (réussite, recouvrement, assiduité, impayés à relancer), clôture d'année transactionnelle
> et archives (bulletins d'une année clôturée réimprimables)**. Reste la phase 7 (Finitions).

---

## Ce qui fonctionne aujourd'hui

| Domaine | Écran | Contenu |
|---|---|---|
| Socle | Connexion | E-mail + mot de passe (Argon2id), session par jeton court + cookie httpOnly renouvelé par rotation |
| Pilotage | Tableau de bord | Élèves, classes, enseignants, taux de recouvrement, effectifs par classe, répartition par sexe, moyennes par période, dernières inscriptions et activités |
| Pilotage | Statistiques | Pour l'année en cours ou une **année archivée** : effectifs et parité par classe, **réussite par période** (moyenne, taux ≥ 10/20, min–max, mentions) et **par classe**, **finances** par classe et par mode d'encaissement, **assiduité** et discipline, **impayés à relancer** (échéances échues, jours de retard, tuteur à contacter) ; graphiques Recharts, tableaux détaillés, **exports CSV** |
| Pilotage | Clôture & archives | **Clôture d'année** réservée à la direction (admin, directeur) : décisions de fin d'année proposées d'après la moyenne annuelle (admis, passage conditionnel, redouble, exclusion — **modifiables élève par élève**), réinscription dans la classe de l'année suivante ou sortie, année suivante créée et activée, **classes dupliquées avec matières, frais, échéances et périodes (dates +1 an)**, décisions archivées, sorties motivées (diplômé, exclu), aucune suppression. **Archives** : réimpression des **bulletins d'une année clôturée** (classe × période, PDF), consultation des statistiques archivées |
| Scolarité | Élèves | Liste paginée, recherche (nom, prénom, matricule), filtres par **année scolaire** et par classe, fiche détaillée (scolarité, tuteurs, situation financière, discipline), **inscription** (identité, tuteur, classe — matricule automatique), **modification de la fiche et du tuteur**, **changement de statut d'inscription** (transféré, abandon, exclu, diplômé, réactivation), **changement de classe** et **inscription dans une autre année** depuis la fiche élève, **import CSV** avec rapport d'erreurs ligne par ligne et détection des doublons |
| Scolarité | Classes | Effectif / capacité, professeur principal, matières avec coefficients et enseignants, frais et échéances, **création** (pré-remplissage depuis une classe existante), **modification** (matières, coefficients, frais, capacité), **suppression** (refusée si la classe porte des inscriptions) |
| Scolarité | Matières | Référentiel des matières (code, nom, groupe), nombre de classes utilisatrices, **création, modification, suppression protégée** (refusée si utilisée par une classe ou un créneau) |
| Scolarité | Cartes scolaires | Carte imprimable par élève (340 × 214 px, palette conservée à l'impression) et planche de toute une classe (2 cartes par ligne A4) |
| Évaluation | Notes & bulletins | Saisie par classe, matière, période et type d'évaluation (grille avec statistiques en direct, enchaînement au clavier, import CSV avec rapport ligne par ligne), **périodes** (création, modification, verrouillage, suppression protégée), **bulletins** individuels et de toute la classe en **PDF** (un élève par page), classement avec rangs ex-aequo et mentions, **appréciations** par matière et synthèse du conseil de classe |
| Vie scolaire | Présences | **Appel** d'une classe par date et par séance (journée ou créneau de l'emploi du temps) : statut par élève (présent / absent / retard), motif et justification, compteurs en direct, « tout présent », enregistrement idempotent. **Suivi des absences** par classe et période : taux de présence, absences justifiées / non justifiées, retards, détail par élève avec bascule de justification. **Discipline** : avertissement, blâme, exclusion, autre — motif, sanction, durée, filtre par classe, création / modification / suppression (un enseignant ne gère que ses propres faits) |
| Vie scolaire | Emploi du temps | Grille hebdomadaire par **classe** ou par **enseignant** (l'élève ne voit que sa classe), création / modification / suppression de créneaux avec détection des conflits de classe, d'enseignant et de salle |
| Finance | Comptabilité | **Situation des paiements** par élève (facturé, remises, net à payer, encaissé, solde, statut ; filtres classe / statut / recherche, statistiques de recouvrement), **dossier financier** (échéancier, remises, paiements, reçus PDF), **encaissements** (création avec clé d'idempotence et numéro de reçu séquentiel `REC-AAAA-NNNNN`, reçu de paiement PDF A5 avec montant en lettres, annulation motivée sans suppression), **remises** (montant ou pourcentage, activation / désactivation, déduction plafonnée au facturé), **frais & échéanciers par classe** (montants, tranches, contrôle somme = scolarité, échéance payée non supprimable) |
| Espace personnel | Mon espace / Notes & bulletins / Présences | Pour les comptes parent et élève : bulletins de l'année en cours, par enfant et par période, avec téléchargement PDF, et **assiduité** (taux de présence, absences justifiées ou non, retards, dernières absences) ; l'emploi du temps est consultable par l'élève ; les **parents** suivent en plus la **situation financière** (frais, échéancier, paiements, reçus PDF) |
| Administration | Établissement | Identité de l'école, années scolaires |
| Administration | Utilisateurs | Comptes, rôles, spécialités, dernier accès, **création de compte** (mot de passe temporaire généré et affiché une seule fois), **modification** (rôle, spécialité, activation/désactivation), **réinitialisation de mot de passe** (sessions révoquées) |
| Administration | Journal d'audit | Connexions, échecs de connexion, actions sensibles (paginé) |

Les rôles `parent` et `eleve` accèdent à « Mon espace », « Notes & bulletins » et « Présences » :
ils consultent les bulletins et l'assiduité de leurs enfants (ou les leurs) et téléchargent les
bulletins en PDF ; l'élève voit en plus son emploi du temps, et les parents consultent la situation
financière et les reçus de leurs enfants (écran « Scolarité »). Chaque écran et chaque route API
vérifie les permissions déclarées dans `packages/domain/src/rbac.ts`.

## Stack

- **Monorepo** npm workspaces : `apps/web`, `apps/api`, `packages/domain`, `packages/db`
- **Front** : React 19 · Vite 8 · TypeScript strict · Tailwind CSS 4 · TanStack Router & Query · Recharts · lucide-react · fonts auto-hébergées (Instrument Sans, JetBrains Mono)
- **API** : Node 22 · Fastify 5 · Zod · jose (JWT) · Argon2id (`@node-rs/argon2`) · rate limiting · Helmet · CORS
- **Base** : PostgreSQL 16+ · Prisma 7 (un schéma, migrations versionnées)
- **PDF** : pdfkit, polices DejaVu embarquées (`apps/api/assets/fonts`) — bulletins générés côté serveur
- **Qualité** : Vitest (domaine + intégration API) · ESLint · Prettier · GitHub Actions
- **Déploiement** : Docker multi-stage · docker-compose (app + PostgreSQL) · voir [`DEPLOIEMENT.md`](./DEPLOIEMENT.md)

## Démarrage rapide

Prérequis : Node.js 22+, npm, PostgreSQL 16+ (ou Docker).

```bash
# 1. Dépendances
npm install

# 2. Configuration
cp .env.example .env
#   → renseigner DATABASE_URL et générer JWT_SECRET :  openssl rand -hex 48

# 3. Base de données
npm run db:generate        # client Prisma
npm run db:migrate         # crée le schéma (migration initiale)
npm run db:seed            # jeu de démonstration : 1 école, 4 classes, 32 élèves, notes, paiements…

# 4. Lancer (API sur :4000, front sur :5173)
npm run dev
```

- Front : <http://localhost:5173> (Vite proxifie `/api` vers l'API)
- API : <http://localhost:4000/api/health>

En production, `npm run build && npm start` : l'API sert le front compilé (`apps/web/dist`)
sur la même origine.

### Comptes de démonstration

Créés par le seed uniquement. Mot de passe commun : **`Scolango!2026`** (`DEMO_PASSWORD`).
L'écran de connexion n'affiche ces comptes que si `DEMO_MODE=true` (dev / démo).

| Rôle | E-mail |
|---|---|
| Administrateur | `admin@le-phare.ci` |
| Directeur | `directeur@le-phare.ci` |
| Censeur | `censeur@le-phare.ci` |
| Surveillant | `surveillant@le-phare.ci` |
| Secrétaire | `secretaire@le-phare.ci` |
| Comptable | `comptable@le-phare.ci` |
| Enseignant | `prof.maths@le-phare.ci` |
| Parent | `parent1@le-phare.ci` |
| Élève | `eleve1@le-phare.ci` |

## Scripts

| Commande | Effet |
|---|---|
| `npm run dev` | API (tsx watch) + front (Vite) en parallèle |
| `npm run build` | Compile domaine, base, API et front |
| `npm start` | Démarre l'API compilée (`NODE_ENV=production` sert le front) |
| `npm run lint` | ESLint sur tout le dépôt |
| `npm run typecheck` | `tsc --noEmit` sur les 4 workspaces |
| `npm test` | Tests domaine + tests d'intégration API |
| `npm run test:coverage` | Couverture du domaine (seuils : 90 % lignes, 88 % branches) |
| `npm run db:generate` / `db:migrate` / `db:deploy` / `db:seed` / `db:reset` / `db:studio` | Cycle de vie Prisma |

## Tests

- **Domaine** (`packages/domain`) : 147 tests, 98,6 % des lignes, 92,4 % des branches —
  moyennes pondérées, rangs avec ex-aequo, mentions, décisions de fin d'année, remises,
  soldes, numérotation, matrice de permissions, analyse d'un fichier CSV d'import
  (séparateurs, guillemets, dates françaises, erreurs par ligne, doublons), jours ouvrés,
  taux de présence, comptage d'assiduité, durée et chevauchement de créneaux, détection des
  conflits d'emploi du temps, statut d'échéance (payée, partielle, en retard, à venir),
  montants en lettres pour les reçus, statistiques de moyennes (effectifs, taux de réussite,
  mentions), année suivante (libellé, dates +1 an, 29 février), classe suivante proposée
  (même série ou non), proposition de réinscription par décision, schéma de clôture.
- **API** (`apps/api`) : 62 tests d'intégration sur un vrai PostgreSQL (Fastify `inject`) —
  connexion, verrouillage après 5 échecs, rotation et révocation des sessions, RBAC par rôle,
  pagination et filtres des élèves, dossier élève et situation financière, référentiel,
  création/modification/suppression de classe (matières, frais, doublons, séries incohérentes,
  matière déjà notée), inscription puis modification d'élève et changement de statut,
  import CSV (analyse à blanc, import, doublons), CRUD des matières, gestion des comptes
  (mot de passe généré, désactivation, réinitialisation, garde-fous), notes, périodes,
  bulletins et appréciations, appel (journée et créneau, isolement des séances, mise à jour),
  suivi et justification des absences, accès « mes présences » parent / élève, discipline
  (création, filtre classe, droits de l'enseignant), emploi du temps (conflits classe /
  enseignant / salle, lecture par classe ou enseignant), **finance** (situation cohérente et
  filtres, dossier avec remise, encaissement + rejeu idempotent + reçu PDF + annulation,
  validations et rôles autorisés, journal des encaissements, remises, frais et échéanciers
  avec échéance payée protégée, situation parent et accès aux reçus), **pilotage** (statistiques
  cohérentes avec la finance, rôles autorisés, impayés, archives et droit d'impression,
  aperçu de clôture, refus sans écriture, clôture complète avec clone des classes / matières /
  frais / échéances / périodes, réinscriptions, diplômés et exclus, bulletin d'une année
  archivée réimprimable, statistiques de l'année archivée, réinscription et changement de
  classe, refus sur année clôturée), tableau de bord.

Les tests d'intégration ont besoin d'une base dédiée (migrations + seed appliqués) :

```bash
createdb scolango_test
DATABASE_URL="postgresql://scolango@127.0.0.1:5432/scolango_test?schema=public" npm run db:deploy
DATABASE_URL="postgresql://scolango@127.0.0.1:5432/scolango_test?schema=public" npm run db:seed
TEST_DATABASE_URL="postgresql://scolango@127.0.0.1:5432/scolango_test?schema=public" npm test
```

En CI (GitHub Actions), PostgreSQL 16 est fourni comme service et ces étapes sont automatiques
(`.github/workflows/ci.yml`).

## Structure du dépôt

```
.
├── apps/
│   ├── api/                  # Fastify : routes, gardes RBAC, erreurs normalisées, tests
│   │   └── src/
│   │       ├── lib/          # crypto (Argon2id), jwt, erreurs, validation, audit
│   │       ├── plugins/      # authenticate + requirePermission
│   │       └── routes/       # health, auth, etablissement, annees, referentiel, classes, matieres, eleves, notes, periodes, bulletins, presences, discipline, emploi-du-temps, finance, pilotage, dashboard, journal, utilisateurs
│   └── web/                  # React 19 + Vite + Tailwind 4 + TanStack
│       └── src/
│           ├── components/   # design system (ui.tsx), AppShell, Guard, FormulaireClasse, CarteEleve, evaluation/, vie-scolaire/, finance/, pilotage/
│           ├── lib/          # client API, auth, requêtes, formats, navigation, csv
│           └── pages/        # Login, Dashboard, Élèves (+ Nouvel élève, Modifier, Import), Fiche élève (+ Carte), Classes (+ Nouvelle, Modifier), Matières, Cartes scolaires, Notes & bulletins, Présences, Emploi du temps, Comptabilité, Pilotage, Mon espace, Utilisateurs, Journal, Établissement
├── packages/
│   ├── domain/               # règles métier pures + schémas Zod + permissions (partagé API/front)
│   └── db/                   # schéma Prisma, migrations, seed
├── docs/ARCHITECTURE.md      # modèle de domaine et décisions
├── .github/workflows/ci.yml
├── Dockerfile · docker-compose.yml
└── DEPLOIEMENT.md
```

## Sécurité

- Mots de passe **Argon2id** (19 Mio, 2 passes) ; hash factice vérifié pour égaliser le temps
  de réponse quand l'e-mail est inconnu.
- Jeton d'accès JWT **15 min**, gardé en mémoire uniquement (jamais dans `localStorage`) ;
  jeton de rafraîchissement opaque (48 octets) **haché en base**, cookie `httpOnly` `SameSite=Lax`,
  **rotation à chaque renouvellement**, révocation de l'ancien, détection de rejeu.
- Verrouillage du compte 15 minutes après 5 échecs ; rate limiting global (600 req/min) et
  renforcé sur `/api/auth/login` (30 req/min).
- Toute entrée est validée par Zod ; erreurs normalisées `{ error: { code, message, details? } }`.
- Chaque requête est filtrée par `ecoleId` issu du jeton (pas du client).
- Helmet + CSP en production, CORS restreint à `WEB_ORIGIN`.
- Audit : connexions, échecs, actions sensibles (`JournalAudit`).
- Aucun secret ni mot de passe par défaut hors mode démo ; le seed refuse de s'exécuter en
  production si `DEMO_MODE` n'est pas explicitement `true`.

## Feuille de route

| Phase | Contenu | État |
|---|---|---|
| P1 — Socle | monorepo, CI, schéma + migration, auth/RBAC, design system, seed, écrans de lecture | **livrée** |
| P2 — Référentiel & élèves | CRUD classes/matières/enseignants, inscriptions, import Excel, tuteurs, cartes | **livrée** — import CSV compatible Excel/LibreOffice, cartes scolaires imprimables ; la réinscription et le changement de classe sont livrés avec P6 ; reste la photo élève |
| P3 — Notes & bulletins | saisie, verrouillage, bulletins PDF, appréciations | **livrée** — grille de saisie et import CSV, périodes verrouillables, bulletins individuels et de classe en PDF (pdfkit), appréciations par matière et synthèse du conseil, espace parent / élève ; restent les appréciations assistées par IA (P7) |
| P4 — Vie scolaire | présences, discipline, emploi du temps | **livrée** — appel par journée ou créneau (présent / absent / retard, motif, justification), suivi des absences par classe et période avec bascule de justification, discipline (avertissement, blâme, exclusion, autre) avec sanction et durée, emploi du temps par classe ou enseignant avec détection des conflits ; espaces parent / élève : assiduité et emploi du temps |
| P5 — Finance | frais, échéances, remises, encaissements, reçus PDF, caisse | **livrée** — frais et échéanciers par classe, remises (montant / pourcentage), encaissements avec clé d'idempotence et numéro de reçu séquentiel, reçu PDF A5 avec montant en lettres, annulation motivée (écriture inverse), journal des encaissements filtrable, dossier financier par élève, situation financière et reçus côté parent ; les relances d'impayés sont livrées avec P6 |
| P6 — Pilotage & clôture | statistiques avancées, clôture d'année transactionnelle, archives | **livrée** — statistiques par année (active ou archivée) : réussite par période et par classe, effectifs et parité, finances par classe et par mode, assiduité, discipline, impayés à relancer avec tuteur et jours de retard, exports CSV ; clôture d'année en une transaction : décisions proposées puis modifiables élève par élève, réinscriptions, année suivante créée et activée, classes / matières / frais / échéances / périodes clonés (dates +1 an), décisions archivées, diplômés et exclus motivés, aucune suppression ; archives : bulletins d'une année clôturée réimprimables (classe × période), statistiques de l'année archivée ; réinscription individuelle et changement de classe depuis la fiche élève, filtre par année dans la liste des élèves |
| P6.5 — États, paramétrage & confort | états financiers, courbe de performance, listes de moyennes, référentiel éditable, logo/signature/cachet, palette Ctrl+K, toasts, compression HTTP, paramètres et multi-écoles | **livrée (cœur)** — seuil de recouvrement, état des frais d'inscription, bilan des écolages par cycle, journal de caisse du jour ; courbe de performance par élève ; listes de moyennes PDF (par classe et par matière) ; identité de l'école éditable, date des cartes, date du conseil sur les bulletins, logo / signature / cachet sur les bulletins ; référentiel cycles / niveaux / séries gérable ; **paramètres par établissement** : barèmes de mentions et de décisions, jours de classe et jours fériés, préfixes matricule / reçu, pondération de la moyenne ; **affectations par défaut** matière × niveau → enseignant (pré-remplissage des classes) ; **écran « Écoles »** réservé au super administrateur (liste, création d'une école avec année active et compte administrateur, mot de passe généré) ; toasts de confirmation, palette Ctrl+K, raccourcis clavier ; compression HTTP et index manquants ; restent : actions groupées, centre « Éditions », densité réglable, journal d'erreurs front |
| P7 — Finitions | assistant IA, impression, PWA, déploiement | à venir |

## Licence

MIT — voir [`LICENSE`](./LICENSE).

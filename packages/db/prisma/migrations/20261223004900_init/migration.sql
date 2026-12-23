-- CreateEnum
CREATE TYPE "Role" AS ENUM ('superadmin', 'admin', 'directeur', 'censeur', 'surveillant', 'secretaire', 'enseignant', 'comptable', 'parent', 'eleve');

-- CreateEnum
CREATE TYPE "TypePeriode" AS ENUM ('trimestre', 'semestre', 'examen');

-- CreateEnum
CREATE TYPE "TypeNote" AS ENUM ('interro1', 'interro2', 'devoir', 'composition', 'examen');

-- CreateEnum
CREATE TYPE "StatutPresence" AS ENUM ('present', 'absent', 'retard');

-- CreateEnum
CREATE TYPE "StatutInscription" AS ENUM ('actif', 'transfere', 'abandon', 'exclu', 'diplome');

-- CreateEnum
CREATE TYPE "ModePaiement" AS ENUM ('Wave', 'OrangeMoney', 'MTN', 'Especes', 'Cheque', 'Virement');

-- CreateEnum
CREATE TYPE "TypePaiement" AS ENUM ('inscription', 'scolarite', 'autre');

-- CreateEnum
CREATE TYPE "StatutPaiement" AS ENUM ('valide', 'annule');

-- CreateEnum
CREATE TYPE "TypeRemise" AS ENUM ('montant', 'pourcentage');

-- CreateEnum
CREATE TYPE "TypeEvenementDiscipline" AS ENUM ('avertissement', 'blame', 'exclusion', 'autre');

-- CreateTable
CREATE TABLE "Ecole" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "adresse" TEXT,
    "ville" TEXT,
    "pays" TEXT NOT NULL DEFAULT 'Côte d''Ivoire',
    "devise" TEXT NOT NULL DEFAULT 'XOF',
    "telephone" TEXT,
    "email" TEXT,
    "logoPath" TEXT,
    "signaturePath" TEXT,
    "cachetPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ecole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Utilisateur" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "telephone" TEXT,
    "photoPath" TEXT,
    "specialite" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "tentativesEchec" INTEGER NOT NULL DEFAULT 0,
    "verrouilleJusqua" TIMESTAMP(3),
    "dernierAccesLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "jetonHash" TEXT NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "revoqueLe" TIMESTAMP(3),
    "remplaceParId" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnneeScolaire" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "clotureeLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnneeScolaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cycle" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ministere" TEXT,
    "dren" TEXT,
    "iep" TEXT,

    CONSTRAINT "Cycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Niveau" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,

    CONSTRAINT "Niveau_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Serie" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "niveauId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT,

    CONSTRAINT "Serie_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Classe" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "anneeScolaireId" TEXT NOT NULL,
    "niveauId" TEXT NOT NULL,
    "serieId" TEXT,
    "nom" TEXT NOT NULL,
    "capacite" INTEGER,
    "profPrincipalId" TEXT,

    CONSTRAINT "Classe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Matiere" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "groupe" TEXT,

    CONSTRAINT "Matiere_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClasseMatiere" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "classeId" TEXT NOT NULL,
    "matiereId" TEXT NOT NULL,
    "enseignantId" TEXT,
    "coefficient" DOUBLE PRECISION NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ClasseMatiere_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Eleve" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "matricule" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "sexe" TEXT NOT NULL,
    "dateNaissance" DATE NOT NULL,
    "lieuNaissance" TEXT,
    "telephone" TEXT,
    "adresse" TEXT,
    "photoPath" TEXT,
    "utilisateurId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Eleve_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Tuteur" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "lien" TEXT NOT NULL,
    "telephone" TEXT,
    "email" TEXT,
    "profession" TEXT,
    "adresse" TEXT,
    "utilisateurId" TEXT,

    CONSTRAINT "Tuteur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EleveTuteur" (
    "id" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "tuteurId" TEXT NOT NULL,
    "prioritaire" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "EleveTuteur_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inscription" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "anneeScolaireId" TEXT NOT NULL,
    "classeId" TEXT NOT NULL,
    "statut" "StatutInscription" NOT NULL DEFAULT 'actif',
    "dateEntree" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dateSortie" TIMESTAMP(3),
    "motif" TEXT,
    "decisionFinAnnee" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Inscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Periode" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "anneeScolaireId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "type" "TypePeriode" NOT NULL,
    "ordre" INTEGER NOT NULL,
    "dateDebut" DATE,
    "dateFin" DATE,
    "dateLimiteSaisie" TIMESTAMP(3),
    "verrouillee" BOOLEAN NOT NULL DEFAULT false,
    "coefficient" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Periode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Note" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "classeMatiereId" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "type" "TypeNote" NOT NULL,
    "valeur" DECIMAL(5,2) NOT NULL,
    "dateEvaluation" DATE,
    "saisieParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Creneau" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "classeId" TEXT NOT NULL,
    "matiereId" TEXT NOT NULL,
    "enseignantId" TEXT,
    "jour" INTEGER NOT NULL,
    "heureDebut" TEXT NOT NULL,
    "heureFin" TEXT NOT NULL,
    "salle" TEXT,

    CONSTRAINT "Creneau_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Presence" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "creneauId" TEXT,
    "date" DATE NOT NULL,
    "statut" "StatutPresence" NOT NULL,
    "motif" TEXT,
    "justifie" BOOLEAN NOT NULL DEFAULT false,
    "saisiParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Presence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvenementDiscipline" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "TypeEvenementDiscipline" NOT NULL,
    "motif" TEXT NOT NULL,
    "sanction" TEXT,
    "dureeJours" INTEGER,
    "saisiParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvenementDiscipline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FraisScolaire" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "classeId" TEXT NOT NULL,
    "anneeScolaireId" TEXT NOT NULL,
    "montantInscription" DECIMAL(12,2) NOT NULL,
    "montantScolarite" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FraisScolaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Echeance" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "fraisScolaireId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "montant" DECIMAL(12,2) NOT NULL,
    "dateLimite" DATE NOT NULL,
    "ordre" INTEGER NOT NULL,

    CONSTRAINT "Echeance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Remise" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "anneeScolaireId" TEXT NOT NULL,
    "type" "TypeRemise" NOT NULL,
    "valeur" DECIMAL(12,2) NOT NULL,
    "motif" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "autoriseParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Remise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Paiement" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "eleveId" TEXT NOT NULL,
    "anneeScolaireId" TEXT NOT NULL,
    "montant" DECIMAL(12,2) NOT NULL,
    "type" "TypePaiement" NOT NULL,
    "datePaiement" DATE NOT NULL,
    "mode" "ModePaiement" NOT NULL,
    "reference" TEXT,
    "recuNumero" TEXT NOT NULL,
    "caissierId" TEXT NOT NULL,
    "echeanceId" TEXT,
    "statut" "StatutPaiement" NOT NULL DEFAULT 'valide',
    "annuleLe" TIMESTAMP(3),
    "annuleParId" TEXT,
    "motifAnnulation" TEXT,
    "cleIdempotence" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Paiement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalAudit" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "utilisateurId" TEXT,
    "utilisateurNom" TEXT NOT NULL,
    "role" "Role",
    "action" TEXT NOT NULL,
    "entite" TEXT NOT NULL,
    "entiteId" TEXT,
    "avant" JSONB,
    "apres" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceJointe" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "chemin" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "uploadedParId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceJointe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sequence" (
    "id" TEXT NOT NULL,
    "ecoleId" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "valeur" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Sequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Ecole_slug_key" ON "Ecole"("slug");

-- CreateIndex
CREATE INDEX "Utilisateur_ecoleId_role_idx" ON "Utilisateur"("ecoleId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "Utilisateur_ecoleId_email_key" ON "Utilisateur"("ecoleId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_jetonHash_key" ON "RefreshToken"("jetonHash");

-- CreateIndex
CREATE INDEX "RefreshToken_utilisateurId_idx" ON "RefreshToken"("utilisateurId");

-- CreateIndex
CREATE UNIQUE INDEX "AnneeScolaire_ecoleId_libelle_key" ON "AnneeScolaire"("ecoleId", "libelle");

-- CreateIndex
CREATE UNIQUE INDEX "Cycle_ecoleId_code_key" ON "Cycle"("ecoleId", "code");

-- CreateIndex
CREATE INDEX "Niveau_ecoleId_ordre_idx" ON "Niveau"("ecoleId", "ordre");

-- CreateIndex
CREATE UNIQUE INDEX "Niveau_ecoleId_cycleId_libelle_key" ON "Niveau"("ecoleId", "cycleId", "libelle");

-- CreateIndex
CREATE UNIQUE INDEX "Serie_ecoleId_niveauId_code_key" ON "Serie"("ecoleId", "niveauId", "code");

-- CreateIndex
CREATE INDEX "Classe_anneeScolaireId_niveauId_idx" ON "Classe"("anneeScolaireId", "niveauId");

-- CreateIndex
CREATE UNIQUE INDEX "Classe_ecoleId_anneeScolaireId_nom_key" ON "Classe"("ecoleId", "anneeScolaireId", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "Matiere_ecoleId_code_key" ON "Matiere"("ecoleId", "code");

-- CreateIndex
CREATE INDEX "ClasseMatiere_enseignantId_idx" ON "ClasseMatiere"("enseignantId");

-- CreateIndex
CREATE UNIQUE INDEX "ClasseMatiere_classeId_matiereId_key" ON "ClasseMatiere"("classeId", "matiereId");

-- CreateIndex
CREATE UNIQUE INDEX "Eleve_utilisateurId_key" ON "Eleve"("utilisateurId");

-- CreateIndex
CREATE INDEX "Eleve_ecoleId_nom_prenom_idx" ON "Eleve"("ecoleId", "nom", "prenom");

-- CreateIndex
CREATE UNIQUE INDEX "Eleve_ecoleId_matricule_key" ON "Eleve"("ecoleId", "matricule");

-- CreateIndex
CREATE UNIQUE INDEX "Tuteur_utilisateurId_key" ON "Tuteur"("utilisateurId");

-- CreateIndex
CREATE INDEX "Tuteur_ecoleId_nom_idx" ON "Tuteur"("ecoleId", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "EleveTuteur_eleveId_tuteurId_key" ON "EleveTuteur"("eleveId", "tuteurId");

-- CreateIndex
CREATE INDEX "Inscription_classeId_statut_idx" ON "Inscription"("classeId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "Inscription_eleveId_anneeScolaireId_key" ON "Inscription"("eleveId", "anneeScolaireId");

-- CreateIndex
CREATE UNIQUE INDEX "Periode_anneeScolaireId_ordre_key" ON "Periode"("anneeScolaireId", "ordre");

-- CreateIndex
CREATE INDEX "Note_eleveId_periodeId_idx" ON "Note"("eleveId", "periodeId");

-- CreateIndex
CREATE INDEX "Note_classeMatiereId_periodeId_idx" ON "Note"("classeMatiereId", "periodeId");

-- CreateIndex
CREATE INDEX "Creneau_classeId_jour_idx" ON "Creneau"("classeId", "jour");

-- CreateIndex
CREATE INDEX "Creneau_enseignantId_jour_idx" ON "Creneau"("enseignantId", "jour");

-- CreateIndex
CREATE INDEX "Presence_eleveId_date_idx" ON "Presence"("eleveId", "date");

-- CreateIndex
CREATE INDEX "Presence_date_ecoleId_idx" ON "Presence"("date", "ecoleId");

-- CreateIndex
CREATE INDEX "EvenementDiscipline_eleveId_date_idx" ON "EvenementDiscipline"("eleveId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "FraisScolaire_classeId_anneeScolaireId_key" ON "FraisScolaire"("classeId", "anneeScolaireId");

-- CreateIndex
CREATE UNIQUE INDEX "Echeance_fraisScolaireId_ordre_key" ON "Echeance"("fraisScolaireId", "ordre");

-- CreateIndex
CREATE INDEX "Remise_eleveId_anneeScolaireId_idx" ON "Remise"("eleveId", "anneeScolaireId");

-- CreateIndex
CREATE INDEX "Paiement_eleveId_anneeScolaireId_idx" ON "Paiement"("eleveId", "anneeScolaireId");

-- CreateIndex
CREATE UNIQUE INDEX "Paiement_ecoleId_recuNumero_key" ON "Paiement"("ecoleId", "recuNumero");

-- CreateIndex
CREATE UNIQUE INDEX "Paiement_ecoleId_cleIdempotence_key" ON "Paiement"("ecoleId", "cleIdempotence");

-- CreateIndex
CREATE INDEX "JournalAudit_ecoleId_createdAt_idx" ON "JournalAudit"("ecoleId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Sequence_ecoleId_cle_key" ON "Sequence"("ecoleId", "cle");

-- AddForeignKey
ALTER TABLE "Utilisateur" ADD CONSTRAINT "Utilisateur_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnneeScolaire" ADD CONSTRAINT "AnneeScolaire_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cycle" ADD CONSTRAINT "Cycle_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Niveau" ADD CONSTRAINT "Niveau_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Niveau" ADD CONSTRAINT "Niveau_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "Cycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Serie" ADD CONSTRAINT "Serie_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Serie" ADD CONSTRAINT "Serie_niveauId_fkey" FOREIGN KEY ("niveauId") REFERENCES "Niveau"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_anneeScolaireId_fkey" FOREIGN KEY ("anneeScolaireId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_niveauId_fkey" FOREIGN KEY ("niveauId") REFERENCES "Niveau"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_serieId_fkey" FOREIGN KEY ("serieId") REFERENCES "Serie"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Classe" ADD CONSTRAINT "Classe_profPrincipalId_fkey" FOREIGN KEY ("profPrincipalId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Matiere" ADD CONSTRAINT "Matiere_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClasseMatiere" ADD CONSTRAINT "ClasseMatiere_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClasseMatiere" ADD CONSTRAINT "ClasseMatiere_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClasseMatiere" ADD CONSTRAINT "ClasseMatiere_matiereId_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClasseMatiere" ADD CONSTRAINT "ClasseMatiere_enseignantId_fkey" FOREIGN KEY ("enseignantId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Eleve" ADD CONSTRAINT "Eleve_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Eleve" ADD CONSTRAINT "Eleve_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tuteur" ADD CONSTRAINT "Tuteur_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tuteur" ADD CONSTRAINT "Tuteur_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EleveTuteur" ADD CONSTRAINT "EleveTuteur_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EleveTuteur" ADD CONSTRAINT "EleveTuteur_tuteurId_fkey" FOREIGN KEY ("tuteurId") REFERENCES "Tuteur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscription" ADD CONSTRAINT "Inscription_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscription" ADD CONSTRAINT "Inscription_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscription" ADD CONSTRAINT "Inscription_anneeScolaireId_fkey" FOREIGN KEY ("anneeScolaireId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscription" ADD CONSTRAINT "Inscription_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Periode" ADD CONSTRAINT "Periode_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Periode" ADD CONSTRAINT "Periode_anneeScolaireId_fkey" FOREIGN KEY ("anneeScolaireId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_classeMatiereId_fkey" FOREIGN KEY ("classeMatiereId") REFERENCES "ClasseMatiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Creneau" ADD CONSTRAINT "Creneau_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Creneau" ADD CONSTRAINT "Creneau_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Creneau" ADD CONSTRAINT "Creneau_matiereId_fkey" FOREIGN KEY ("matiereId") REFERENCES "Matiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Creneau" ADD CONSTRAINT "Creneau_enseignantId_fkey" FOREIGN KEY ("enseignantId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Presence" ADD CONSTRAINT "Presence_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Presence" ADD CONSTRAINT "Presence_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Presence" ADD CONSTRAINT "Presence_creneauId_fkey" FOREIGN KEY ("creneauId") REFERENCES "Creneau"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Presence" ADD CONSTRAINT "Presence_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvenementDiscipline" ADD CONSTRAINT "EvenementDiscipline_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvenementDiscipline" ADD CONSTRAINT "EvenementDiscipline_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvenementDiscipline" ADD CONSTRAINT "EvenementDiscipline_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FraisScolaire" ADD CONSTRAINT "FraisScolaire_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FraisScolaire" ADD CONSTRAINT "FraisScolaire_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FraisScolaire" ADD CONSTRAINT "FraisScolaire_anneeScolaireId_fkey" FOREIGN KEY ("anneeScolaireId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Echeance" ADD CONSTRAINT "Echeance_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Echeance" ADD CONSTRAINT "Echeance_fraisScolaireId_fkey" FOREIGN KEY ("fraisScolaireId") REFERENCES "FraisScolaire"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remise" ADD CONSTRAINT "Remise_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remise" ADD CONSTRAINT "Remise_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remise" ADD CONSTRAINT "Remise_anneeScolaireId_fkey" FOREIGN KEY ("anneeScolaireId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remise" ADD CONSTRAINT "Remise_autoriseParId_fkey" FOREIGN KEY ("autoriseParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_eleveId_fkey" FOREIGN KEY ("eleveId") REFERENCES "Eleve"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_anneeScolaireId_fkey" FOREIGN KEY ("anneeScolaireId") REFERENCES "AnneeScolaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_caissierId_fkey" FOREIGN KEY ("caissierId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_annuleParId_fkey" FOREIGN KEY ("annuleParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paiement" ADD CONSTRAINT "Paiement_echeanceId_fkey" FOREIGN KEY ("echeanceId") REFERENCES "Echeance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAudit" ADD CONSTRAINT "JournalAudit_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAudit" ADD CONSTRAINT "JournalAudit_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceJointe" ADD CONSTRAINT "PieceJointe_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceJointe" ADD CONSTRAINT "PieceJointe_uploadedParId_fkey" FOREIGN KEY ("uploadedParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sequence" ADD CONSTRAINT "Sequence_ecoleId_fkey" FOREIGN KEY ("ecoleId") REFERENCES "Ecole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "Inscription_ecoleId_anneeScolaireId_statut_idx" ON "Inscription"("ecoleId", "anneeScolaireId", "statut");

-- CreateIndex
CREATE INDEX "Paiement_ecoleId_anneeScolaireId_statut_idx" ON "Paiement"("ecoleId", "anneeScolaireId", "statut");

-- CreateIndex
CREATE INDEX "Paiement_datePaiement_idx" ON "Paiement"("datePaiement");

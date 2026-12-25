-- AlterTable
ALTER TABLE "Ecole" ADD COLUMN     "dateCartes" DATE,
ADD COLUMN     "parametres" JSONB;

-- AlterTable
ALTER TABLE "Periode" ADD COLUMN     "dateConseil" DATE;

-- AlterTable
ALTER TABLE "ExerciceComptable" ADD COLUMN     "donneesCloture" JSONB,
ADD COLUMN     "masque" BOOLEAN NOT NULL DEFAULT false;

// lib/comptabilite/exercice.ts
//
// Exercices comptables : ouverture, clôture définitive et report à nouveau
// (CDC §28-32). La clôture réutilise l'assistant de contrôles (CDC §40,
// lib/comptabilite/controles.ts) comme portillon bloquant, et le compte de
// résultat déjà calculé depuis les écritures (lib/comptabilite/etatsFinanciers.ts)
// pour déterminer le résultat net à reporter.
//
// Important : genererBilan (etatsFinanciers.ts) exclut volontairement les
// comptes de type CHARGES/PRODUITS — sans l'écriture de clôture ci-dessous qui
// solde ces comptes vers 131/132, le résultat de l'exercice n'apparaîtrait
// jamais dans les capitaux propres et le bilan ne s'équilibrerait pas d'une
// année sur l'autre.
import { Prisma } from "@prisma/client";
import { creerEcriture } from "@/lib/comptabilite/moteur";
import { genererCompteResultat } from "@/lib/comptabilite/etatsFinanciers";
import { executerControles } from "@/lib/comptabilite/controles";
import { construirePhotoExercice } from "@/lib/comptabilite/photoExercice";

type TxClient = Prisma.TransactionClient;

export async function ouvrirExercice(tx: TxClient, annee: number) {
  const existing = await tx.exerciceComptable.findUnique({ where: { annee } });
  // Le moteur n'écrit que dans un exercice OUVERT : un exercice resté en préparation est ouvert ici.
  if (existing?.statut === "PREPARATION") {
    return tx.exerciceComptable.update({ where: { id: existing.id }, data: { statut: "OUVERT" } });
  }
  if (existing) return existing;
  return tx.exerciceComptable.create({
    data: {
      annee,
      dateDebut: new Date(annee, 0, 1),
      dateFin: new Date(annee, 11, 31, 23, 59, 59, 999),
      statut: "OUVERT",
    },
  });
}

export interface ResultatCloture {
  ecritureClotureId: number | null;
  ecritureReportId: number | null;
  resultatNet: number;
  controlesBloquants: string[];
}

/**
 * Clôture définitive d'un exercice (CDC §31) :
 *  1. Bloque si l'assistant de contrôles remonte une anomalie BLOQUANTE.
 *  2. Solde tous les comptes de charges/produits de l'année vers 131 (bénéfice)
 *     ou 132 (perte) — écriture de détermination du résultat.
 *  3. Reporte immédiatement ce résultat en 110/119 (report à nouveau) — en
 *     l'absence de module d'affectation (réserves/dividendes), le report est
 *     direct et intégral.
 *  4. Verrouille les 12 mois de l'année (ClotureComptable) qui ne le sont pas
 *     déjà — plus aucune écriture ne pourra y être créée (CDC §31).
 *  5. Fige la photo de l'année, masque l'exercice des écrans courants
 *     (lib/exerciceMasque.ts) et ouvre l'exercice suivant.
 */
export async function cloturerExercice(tx: TxClient, annee: number, userId: number): Promise<ResultatCloture> {
  const exercice = await tx.exerciceComptable.findUnique({ where: { annee } });
  if (!exercice) throw new Error("EXERCICE_INTROUVABLE");
  if (exercice.statut === "CLOTURE" || exercice.statut === "ARCHIVE") throw new Error("DEJA_CLOTURE");
  // Clôturer avant la fin de l'année priverait d'écriture les opérations restantes.
  if (new Date() <= exercice.dateFin) throw new Error("EXERCICE_NON_TERMINE");
  const anterieurOuvert = await tx.exerciceComptable.count({
    where: { annee: { lt: annee }, statut: { notIn: ["CLOTURE", "ARCHIVE"] } },
  });
  if (anterieurOuvert > 0) throw new Error("EXERCICE_ANTERIEUR_OUVERT");

  const controles = await executerControles(tx);
  const bloquants = controles.filter((c) => c.gravite === "BLOQUANT");
  if (bloquants.length > 0) {
    return { ecritureClotureId: null, ecritureReportId: null, resultatNet: 0, controlesBloquants: bloquants.map((b) => b.message) };
  }

  // Verrou : deux clôtures simultanées ne peuvent pas passer toutes les deux.
  const verrou = await tx.exerciceComptable.updateMany({
    where: { id: exercice.id, statut: { notIn: ["CLOTURE", "ARCHIVE"] } },
    data: { statut: "EN_CLOTURE" },
  });
  if (verrou.count === 0) throw new Error("DEJA_CLOTURE");

  // Photo prise avant les écritures de clôture : le bilan y montre encore le résultat de l'année.
  const photo = await construirePhotoExercice(tx, annee);

  const { produits, charges, resultatNet } = await genererCompteResultat(tx, exercice.dateDebut, exercice.dateFin);

  const lignesCloture: { numero: string; debit?: number; credit?: number; libelle: string }[] = [];
  // Un compte en solde inverse (ex. avoirs supérieurs aux ventes) se solde de l'autre côté.
  for (const p of produits) lignesCloture.push({ numero: p.compteNumero, ...(p.montant > 0 ? { debit: p.montant } : { credit: -p.montant }), libelle: `Solde ${p.libelle}` });
  for (const c of charges) lignesCloture.push({ numero: c.compteNumero, ...(c.montant > 0 ? { credit: c.montant } : { debit: -c.montant }), libelle: `Solde ${c.libelle}` });
  if (resultatNet > 0) lignesCloture.push({ numero: "131", credit: resultatNet, libelle: `Résultat net ${annee}` });
  else if (resultatNet < 0) lignesCloture.push({ numero: "132", debit: -resultatNet, libelle: `Résultat net ${annee}` });

  let ecritureClotureId: number | null = null;
  if (lignesCloture.length > 0) {
    ecritureClotureId = await creerEcriture(tx, {
      journal: "CLOTURE",
      date: exercice.dateFin,
      libelle: `Clôture de l'exercice ${annee} — détermination du résultat`,
      userId,
      reference: `SYNC-CLOTURE-${annee}`,
      ignorerCloture: true,
      statut: "VALIDE",
      lignes: lignesCloture,
    });
    // null = compte de résultat absent du plan : ne jamais clôturer sans l'écriture.
    if (ecritureClotureId === null) throw new Error("COMPTE_RESULTAT_MANQUANT");
  }

  let ecritureReportId: number | null = null;
  if (Math.abs(resultatNet) > 0.01) {
    ecritureReportId = await creerEcriture(tx, {
      // Journal d'ouverture (CDC §9 — JOU) : distinct du journal de clôture,
      // c'est l'écriture qui ouvre l'exercice suivant avec le solde reporté.
      journal: "OUVERTURE",
      date: exercice.dateFin,
      libelle: `Report à nouveau — résultat ${annee}`,
      userId,
      reference: `SYNC-REPORT-${annee}`,
      ignorerCloture: true,
      statut: "VALIDE",
      lignes:
        resultatNet > 0
          ? [
              { numero: "131", debit: resultatNet, libelle: `Solde résultat ${annee}` },
              { numero: "110", credit: resultatNet, libelle: `Report à nouveau ${annee}` },
            ]
          : [
              { numero: "119", debit: -resultatNet, libelle: `Report à nouveau ${annee}` },
              { numero: "132", credit: -resultatNet, libelle: `Solde résultat ${annee}` },
            ],
    });
    if (ecritureReportId === null) throw new Error("COMPTE_RESULTAT_MANQUANT");
  }

  await tx.clotureComptable.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({ annee, mois: i + 1, cloturePar: userId })),
    skipDuplicates: true,
  });

  await tx.exerciceComptable.update({
    where: { id: exercice.id },
    data: {
      statut: "CLOTURE",
      clotureParId: userId,
      dateCloture: new Date(),
      ecritureClotureId,
      ecritureReportANouveauId: ecritureReportId,
      masque: true,
      donneesCloture: photo as unknown as Prisma.InputJsonValue,
    },
  });

  // Le nouvel exercice doit exister pour que ses écritures soient générées.
  await ouvrirExercice(tx, annee + 1);

  return { ecritureClotureId, ecritureReportId, resultatNet, controlesBloquants: [] };
}

/**
 * Archive un exercice déjà clôturé (CDC §28, dernier statut du cycle de vie
 * PREPARATION→OUVERT→EN_CLOTURE→CLOTURE→ARCHIVE) — purement déclaratif : ne
 * change rien à ses écritures, sert seulement à distinguer un vieil exercice
 * clos de longue date d'un exercice tout juste clôturé.
 */
export async function archiverExercice(tx: TxClient, annee: number): Promise<void> {
  const exercice = await tx.exerciceComptable.findUnique({ where: { annee } });
  if (!exercice) throw new Error("EXERCICE_INTROUVABLE");
  if (exercice.statut !== "CLOTURE") throw new Error("EXERCICE_NON_CLOTURE");
  await tx.exerciceComptable.update({ where: { id: exercice.id }, data: { statut: "ARCHIVE" } });
}

/**
 * Masque ou réaffiche un exercice clôturé. Le masquage est une borne unique (tout ce
 * qui précède le premier jour visible disparaît) : réafficher une année réaffiche donc
 * aussi les suivantes, et en masquer une masque aussi les précédentes.
 */
export async function definirMasqueExercice(tx: TxClient, annee: number, masque: boolean): Promise<void> {
  const exercice = await tx.exerciceComptable.findUnique({ where: { annee }, select: { statut: true } });
  if (!exercice) throw new Error("EXERCICE_INTROUVABLE");
  if (exercice.statut !== "CLOTURE" && exercice.statut !== "ARCHIVE") throw new Error("EXERCICE_NON_CLOTURE");
  await tx.exerciceComptable.updateMany({
    where: { annee: masque ? { lte: annee } : { gte: annee }, statut: { in: ["CLOTURE", "ARCHIVE"] } },
    data: { masque },
  });
}

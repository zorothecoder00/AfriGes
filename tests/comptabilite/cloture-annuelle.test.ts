import { describe, it, expect } from "vitest";
import { withRollback } from "../helpers/rollback";
import { createTestUser } from "../helpers/fixtures";
import { creerEcriture } from "@/lib/comptabilite/moteur";
import { archiverExercice, cloturerExercice, definirMasqueExercice, ouvrirExercice } from "@/lib/comptabilite/exercice";
import { verifierPreCloture } from "@/lib/comptabilite/assistantCloture";
import { genererBilan, genererCompteResultat } from "@/lib/comptabilite/etatsFinanciers";
import type { PhotoExercice } from "@/lib/comptabilite/photoExerciceTypes";
import { bornerDebut, engagementsVisibles, masquerExercicesClos } from "@/lib/exerciceMasque";

const DEBUT = new Date(2025, 0, 1);
const FIN = new Date(2025, 11, 31, 23, 59, 59, 999);

describe("Clôture annuelle — chiffres figés et nouvel exercice", () => {
  it("garde le compte de résultat lisible, fige la photo, masque l'année et ouvre la suivante", async () => {
    await withRollback(async (tx) => {
      const user = await createTestUser(tx);
      await tx.exerciceComptable.deleteMany({ where: { annee: 2026 } });
      await creerEcriture(tx, {
        journal: "OD", date: new Date(2025, 5, 1), libelle: "Vente", userId: user.id, statut: "VALIDE",
        lignes: [{ numero: "521", debit: 800 }, { numero: "701", credit: 800 }],
      });
      await creerEcriture(tx, {
        journal: "OD", date: new Date(2025, 5, 2), libelle: "Achat", userId: user.id, statut: "VALIDE",
        lignes: [{ numero: "601", debit: 300 }, { numero: "521", credit: 300 }],
      });

      const r = await cloturerExercice(tx, 2025, user.id);
      expect(r.controlesBloquants).toHaveLength(0);

      // L'écriture de clôture ne doit pas ramener le compte de résultat à zéro.
      const cr = await genererCompteResultat(tx, DEBUT, FIN);
      expect(cr.totalProduits).toBeCloseTo(800, 2);
      expect(cr.totalCharges).toBeCloseTo(300, 2);
      expect((await genererBilan(tx, FIN)).equilibre).toBe(true);

      // Le nouvel exercice part de zéro.
      const cr2026 = await genererCompteResultat(tx, new Date(2026, 0, 1), new Date(2026, 11, 31));
      expect(cr2026.resultatNet).toBeCloseTo(0, 2);

      const ex = await tx.exerciceComptable.findUniqueOrThrow({ where: { annee: 2025 } });
      expect(ex.masque).toBe(true);
      const photo = ex.donneesCloture as unknown as PhotoExercice;
      expect(photo.compteResultat.resultatNet).toBeCloseTo(500, 2);
      expect(photo.bilan.equilibre).toBe(true);

      expect((await tx.exerciceComptable.findUnique({ where: { annee: 2026 } }))?.statut).toBe("OUVERT");
    });
  });

  it("solde aussi un compte de produits en solde inverse", async () => {
    await withRollback(async (tx) => {
      const user = await createTestUser(tx);
      await creerEcriture(tx, {
        journal: "OD", date: new Date(2025, 5, 1), libelle: "Avoir", userId: user.id, statut: "VALIDE",
        lignes: [{ numero: "701", debit: 200 }, { numero: "521", credit: 200 }],
      });
      const r = await cloturerExercice(tx, 2025, user.id);
      expect(r.resultatNet).toBeCloseTo(-200, 2);
      expect(r.ecritureClotureId).not.toBeNull();
    });
  });
});

describe("Clôture annuelle — garde-fous", () => {
  it("refuse une année non terminée et une année déjà clôturée ou archivée", async () => {
    await withRollback(async (tx) => {
      const user = await createTestUser(tx);
      const future = new Date().getFullYear() + 1;
      await ouvrirExercice(tx, future);
      await expect(cloturerExercice(tx, future, user.id)).rejects.toThrow("EXERCICE_NON_TERMINE");
      const pre = await verifierPreCloture(tx, future, user.id);
      expect(pre.peutCloturer).toBe(false);

      await cloturerExercice(tx, 2025, user.id);
      await expect(cloturerExercice(tx, 2025, user.id)).rejects.toThrow("DEJA_CLOTURE");
      await archiverExercice(tx, 2025);
      await expect(cloturerExercice(tx, 2025, user.id)).rejects.toThrow("DEJA_CLOTURE");
    });
  });

  it("refuse de clôturer tant qu'un exercice précédent est ouvert", async () => {
    await withRollback(async (tx) => {
      const user = await createTestUser(tx);
      await ouvrirExercice(tx, 2024);
      await expect(cloturerExercice(tx, 2025, user.id)).rejects.toThrow("EXERCICE_ANTERIEUR_OUVERT");
    });
  });

  it("masque les années précédentes et réaffiche les suivantes, jamais un exercice ouvert", async () => {
    await withRollback(async (tx) => {
      const user = await createTestUser(tx);
      await ouvrirExercice(tx, 2024);
      await cloturerExercice(tx, 2024, user.id);
      await cloturerExercice(tx, 2025, user.id);
      const masques = async () =>
        (await tx.exerciceComptable.findMany({ where: { masque: true }, orderBy: { annee: "asc" } })).map((e) => e.annee);

      await definirMasqueExercice(tx, 2025, false);
      expect(await masques()).toEqual([2024]);
      await definirMasqueExercice(tx, 2024, false);
      expect(await masques()).toEqual([]);
      await definirMasqueExercice(tx, 2025, true);
      expect(await masques()).toEqual([2024, 2025]);

      const ouvert = new Date().getFullYear();
      if (ouvert > 2025) await expect(definirMasqueExercice(tx, ouvert, true)).rejects.toThrow("EXERCICE_NON_CLOTURE");
    });
  });
});

describe("Masquage des listes", () => {
  const borne = new Date(2027, 0, 1);

  it("ne change rien quand aucun exercice n'est masqué", () => {
    const where = { statut: "PAYE" };
    masquerExercicesClos(where, "datePaiement", null);
    expect(where).toEqual({ statut: "PAYE" });
    expect(engagementsVisibles(null, "soldeRestant")).toEqual({});
    expect(bornerDebut(DEBUT, null)).toBe(DEBUT);
  });

  it("repousse les dates demandées et garde ce qui est en cours", () => {
    expect(bornerDebut(new Date(2026, 5, 1), borne)).toBe(borne);
    expect(bornerDebut(null, borne)).toBe(borne);
    const apres = new Date(2027, 3, 1);
    expect(bornerDebut(apres, borne)).toBe(apres);

    const where: Record<string, unknown> = { OR: ["recherche"], createdAt: { lte: apres }, AND: { a: 1 } };
    masquerExercicesClos(where, "createdAt", borne, ["PAID"]);
    expect(where).toEqual({
      OR: ["recherche"], createdAt: { lte: apres },
      AND: [{ a: 1 }, { OR: [{ createdAt: { gte: borne } }, { statut: { in: ["PAID"] } }] }],
    });
  });
});

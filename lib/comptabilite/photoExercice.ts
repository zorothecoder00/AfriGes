// lib/comptabilite/photoExercice.ts
//
// Photo d'un exercice, figée au moment de sa clôture (ExerciceComptable.donneesCloture) :
// bilan, compte de résultat, résultat par point de vente et chiffres d'activité.
// Le stock et les créances n'ont pas d'historique en base : sans cette photo, leur
// valeur à la clôture serait perdue dès la première opération du nouvel exercice.
import type { Prisma } from "@prisma/client";
import { genererBilan, genererCompteResultatDetaille, genererResultatParPointDeVente } from "@/lib/comptabilite/etatsFinanciers";
import type { PhotoExercice } from "@/lib/comptabilite/photoExerciceTypes";

type TxClient = Prisma.TransactionClient;

const n = (v: unknown) => Number(v ?? 0);

export async function construirePhotoExercice(tx: TxClient, annee: number): Promise<PhotoExercice> {
  const debut = new Date(annee, 0, 1);
  const fin = new Date(annee, 11, 31, 23, 59, 59, 999);
  const periode = { gte: debut, lte: fin };

  const bilan = await genererBilan(tx, fin);
  const compteResultat = await genererCompteResultatDetaille(tx, debut, fin);
  const resultatParPointDeVente = await genererResultatParPointDeVente(tx, debut, fin);

  const [ventes, versements, remboursements, credits, souscriptions, clients, decaissements, mouvements, creances, packs, stock] =
    await Promise.all([
      tx.venteDirecte.aggregate({
        where: { createdAt: periode, statut: { notIn: ["ANNULEE", "BROUILLON"] } },
        _count: { _all: true }, _sum: { montantTotal: true, montantPaye: true, monnaieRendue: true },
      }),
      tx.versementPack.aggregate({ where: { datePaiement: periode, statut: "PAYE" }, _count: { _all: true }, _sum: { montant: true } }),
      tx.remboursementCredit.aggregate({ where: { dateRemboursement: periode, statut: "CONFIRME" }, _count: { _all: true }, _sum: { montant: true } }),
      tx.creditClient.aggregate({
        where: { createdAt: periode, statut: { in: ["ACTIF", "EN_RETARD", "SOLDE"] } },
        _count: { _all: true }, _sum: { montantTotal: true },
      }),
      tx.souscriptionPack.count({ where: { createdAt: periode, statut: { not: "ANNULE" } } }),
      tx.client.count({ where: { createdAt: periode } }),
      tx.operationCaisse.aggregate({ where: { createdAt: periode, type: "DECAISSEMENT" }, _count: { _all: true }, _sum: { montant: true } }),
      tx.$queryRaw<{ entrees: number; pertes: number }[]>`
        SELECT COALESCE(SUM(m."quantite" * COALESCE(p."prixAchat", p."prixUnitaire")) FILTER (WHERE m."type" = 'ENTREE'), 0)::float8 AS "entrees",
               COALESCE(SUM(ABS(m."quantite") * COALESCE(p."prixAchat", p."prixUnitaire")) FILTER (WHERE m."typeSortie" IN ('PERTE', 'CASSE', 'VOL')), 0)::float8 AS "pertes"
        FROM "MouvementStock" m JOIN "Produit" p ON p."id" = m."produitId"
        WHERE m."dateMouvement" >= ${debut} AND m."dateMouvement" <= ${fin}`,
      tx.creditClient.aggregate({
        where: { statut: { in: ["ACTIF", "EN_RETARD"] } },
        _count: { _all: true }, _sum: { soldeRestant: true },
      }),
      tx.souscriptionPack.aggregate({ where: { statut: "ACTIF" }, _count: { _all: true }, _sum: { montantRestant: true } }),
      tx.$queryRaw<{ valeur: number }[]>`
        SELECT COALESCE(SUM(s."quantite" * COALESCE(p."prixAchat", p."prixUnitaire")), 0)::float8 AS "valeur"
        FROM "StockSite" s JOIN "Produit" p ON p."id" = s."produitId"`,
    ]);

  return {
    annee,
    genereeLe: new Date().toISOString(),
    bilan,
    compteResultat,
    resultatParPointDeVente,
    activite: {
      ventes: {
        nombre: ventes._count._all,
        montant: n(ventes._sum.montantTotal),
        encaisse: Math.max(0, n(ventes._sum.montantPaye) - n(ventes._sum.monnaieRendue)),
      },
      versementsPacks: { nombre: versements._count._all, montant: n(versements._sum.montant) },
      remboursementsCredits: { nombre: remboursements._count._all, montant: n(remboursements._sum.montant) },
      creditsAccordes: { nombre: credits._count._all, montant: n(credits._sum.montantTotal) },
      decaissementsCaisse: { nombre: decaissements._count._all, montant: n(decaissements._sum.montant) },
      nouvellesSouscriptions: souscriptions,
      nouveauxClients: clients,
      entreesStock: n(mouvements[0]?.entrees),
      pertesStock: n(mouvements[0]?.pertes),
    },
    reports: {
      creditsEnCours: { nombre: creances._count._all, montant: n(creances._sum.soldeRestant) },
      packsEnCours: { nombre: packs._count._all, montant: n(packs._sum.montantRestant) },
      valeurStock: n(stock[0]?.valeur),
    },
  };
}

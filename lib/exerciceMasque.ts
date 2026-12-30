// lib/exerciceMasque.ts
//
// Masquage des exercices clôturés. Après la clôture annuelle, les listes, rapports
// et tableaux de bord ne montrent plus les mouvements de l'année close : ils
// démarrent au 1er janvier suivant. Rien n'est supprimé, et un administrateur peut
// réafficher l'année à tout moment (ExerciceComptable.masque).
//
// Ne concerne que les FLUX (ventes, encaissements, écritures…). Ce qui reste dû ou
// en cours (crédits, souscriptions actives, stock, clients) n'est jamais masqué.
import { prisma } from "@/lib/prisma";

/** Premier jour visible (1er janvier suivant le dernier exercice masqué), ou null si rien n'est masqué. */
export async function debutDonneesVisibles(): Promise<Date | null> {
  const dernier = await prisma.exerciceComptable.findFirst({
    where: { masque: true, statut: { in: ["CLOTURE", "ARCHIVE"] } },
    orderBy: { annee: "desc" },
    select: { annee: true },
  });
  return dernier ? new Date(dernier.annee + 1, 0, 1) : null;
}

/** Date de début demandée, repoussée au premier jour visible si elle tombe dans une année masquée. */
export function bornerDebut(debut: Date, borne: Date | null): Date;
export function bornerDebut(debut: Date | null | undefined, borne: Date | null): Date | null;
export function bornerDebut(debut: Date | null | undefined, borne: Date | null): Date | null {
  if (!debut) return borne;
  return borne && borne > debut ? borne : debut;
}

/** Ventes encore en circuit : jamais masquées, même datées d'une année close. */
export const VENTES_EN_COURS = ["PAID", "SORTIE_VALIDEE", "CREDIT_REQUEST", "CREDIT_APPROUVE", "CREDIT_EN_LIVRAISON"];

/** Souscriptions/crédits comptés dans l'exercice courant : créés depuis, ou avec un reste dû. */
export function engagementsVisibles(borne: Date | null, champReste: "montantRestant" | "soldeRestant") {
  return borne ? { OR: [{ createdAt: { gte: borne } }, { [champReste]: { gt: 0 } }] } : {};
}

/**
 * Masque, sur place, les lignes d'un filtre Prisma antérieures au premier jour visible.
 * `enCours` : statuts à garder quelle que soit leur date (il reste une action à faire).
 * Passe par AND pour ne jamais écraser un filtre de dates ou un OR de recherche.
 */
export function masquerExercicesClos(where: object, champ: string, borne: Date | null, enCours: string[] = []): void {
  if (!borne) return;
  const w = where as { AND?: unknown };
  const depuis = { [champ]: { gte: borne } };
  const existant = w.AND === undefined ? [] : Array.isArray(w.AND) ? w.AND : [w.AND];
  w.AND = [...existant, enCours.length ? { OR: [depuis, { statut: { in: enCours } }] } : depuis];
}

/**
 * Masque, sur place, les crédits soldés pendant un exercice masqué (dernier paiement avant
 * le premier jour visible). Restent visibles : un reste dû, un paiement à confirmer, un
 * crédit accordé ou soldé depuis. À réserver aux listes : la fiche client garde tout l'historique.
 */
export function masquerCreditsSoldes(where: object, borne: Date | null): void {
  if (!borne) return;
  const w = where as { AND?: unknown };
  const existant = w.AND === undefined ? [] : Array.isArray(w.AND) ? w.AND : [w.AND];
  w.AND = [...existant, {
    NOT: {
      statut: "SOLDE",
      soldeRestant: { lte: 0 },
      createdAt: { lt: borne },
      remboursements: {
        none: {
          OR: [
            { statut: "EN_ATTENTE_CAISSIER" },
            { statut: "CONFIRME", dateRemboursement: { gte: borne } },
          ],
        },
      },
    },
  }];
}

/** Message à renvoyer si l'année demandée est masquée, sinon null. */
export async function refusSiAnneeMasquee(annee: number): Promise<string | null> {
  const borne = await debutDonneesVisibles();
  if (!borne || annee >= borne.getFullYear()) return null;
  return `L'exercice ${annee} est clôturé et masqué. Un administrateur peut le réafficher depuis « Clôture annuelle ».`;
}

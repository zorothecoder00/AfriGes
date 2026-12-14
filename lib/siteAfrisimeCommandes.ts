/**
 * lib/siteAfrisimeCommandes.ts — Commandes de la boutique en ligne AfriSime (afrisime-site).
 *
 * Site → AfriGes : chaque commande web confirmée (payée, payable à la livraison ou validée par
 * l'équipe du site) devient un Bon de Commande Client « WEB-<numéro du site> », EN_VALIDATION au
 * point de vente de la boutique en ligne : l'Admin / le RPV la valide comme toute commande, puis
 * magasiniers et livreurs suivent le circuit habituel (bon de sortie, préparation, livraison).
 *   - Client retrouvé par son téléphone (8 derniers chiffres), sinon créé.
 *   - Agent : SITE_AFRISIME_AGENT_EMAIL, sinon responsable / RPV du point de vente, sinon un admin.
 *   - Signature client remplacée par l'acceptation en ligne des CGV.
 *   - Produits retrouvés par la « Réf. AfriGes » du format (code produit ou référence) ; un article
 *     sans référence connue arrive en ligne hors catalogue, à associer avant validation.
 *   - Gros par carton, sac… : quantité convertie en pièces (unités × pièces par unité, unitsPerPack).
 *   - Prix : ceux payés sur le site ; la remise (code promo) est répartie sur les lignes ;
 *     la livraison figure dans les notes.
 *
 * AfriGes → site : envoyerStatutsSite() renvoie le statut des commandes WEB- modifiées
 * (POST <SITE_AFRISIME_URL>/api/erp/order-status).
 */

import { Prisma, PrioriteNotification, type StatutCommandeClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auditLog, notify, notifyAdmins } from "@/lib/notifications";
import { genererCodeClient } from "@/lib/codeClient";
import { normalizePhone } from "@/lib/phone";
import { resoudreTvaVente, decomposerTTC } from "@/lib/comptabilite/tva";
import { pointDeVenteBoutiqueEnLigne, siteAfrisimeConfigured } from "@/lib/siteAfrisime";

export const PREFIXE_WEB = "WEB-";

export type LigneSite = {
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
  /** Référence AfriGes du format (codeProduit ou référence). */
  erpRef?: string | null;
  /** Mode de vente sur le site. */
  mode?: "unite" | "carton" | "gros";
  /** Articles par carton (mode carton). */
  unitsPerPack?: number | null;
};

export type CommandeSite = {
  number: string;
  customer: { name: string; phone: string; email?: string; city?: string; address?: string };
  lines: LigneSite[];
  deliveryZone?: string;
  paymentMethod?: string;
  totals: { subtotal: number; discount: number; delivery: number; total: number };
  country?: string;
  currency?: string;
  createdAt?: string;
  paidAt?: string | null;
};

const digits = (v: string) => v.replace(/\D/g, "");
const arrondi = (n: number) => Math.round(n * 100) / 100;

export function validerCommandeSite(body: unknown): CommandeSite | string {
  const c = body as CommandeSite;
  if (!c || typeof c.number !== "string" || !/^[A-Z0-9-]{6,40}$/.test(c.number)) return "Numéro de commande invalide";
  if (!c.customer || typeof c.customer.name !== "string" || typeof c.customer.phone !== "string" || digits(c.customer.phone).length < 8) {
    return "Client invalide (nom et téléphone obligatoires)";
  }
  if (!Array.isArray(c.lines) || !c.lines.length) return "Aucune ligne de commande";
  for (const l of c.lines) {
    if (typeof l?.name !== "string" || !(Number(l.quantity) > 0) || !(Number(l.unitPrice) >= 0)) return "Ligne de commande invalide";
  }
  if ((c.country ?? "TG") !== "TG" || (c.currency ?? "XOF") !== "XOF") return "Seules les commandes du Togo (FCFA) sont gérées par AfriGes";
  if (!c.totals || !Number.isFinite(Number(c.totals.discount))) return "Totaux invalides";
  return c;
}

async function agentBoutique(pdv: { responsableId: number | null; rpvId: number | null }) {
  const email = process.env.SITE_AFRISIME_AGENT_EMAIL?.trim();
  if (email) {
    const u = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (u) return u.id;
  }
  if (pdv.responsableId) return pdv.responsableId;
  if (pdv.rpvId) return pdv.rpvId;
  const admin = await prisma.user.findFirst({ where: { role: { in: ["SUPER_ADMIN", "ADMIN"] } }, select: { id: true }, orderBy: { id: "asc" } });
  return admin?.id ?? null;
}

/** Crée le bon de commande client d'une commande web ; renvoie celui qui existe déjà si elle a déjà été reçue. */
export async function recevoirCommandeSite(c: CommandeSite) {
  const reference = `${PREFIXE_WEB}${c.number}`;
  const existante = await prisma.commandeClient.findUnique({ where: { reference }, select: { id: true, reference: true } });
  if (existante) return { ...existante, deja: true };

  const pdvBase = await pointDeVenteBoutiqueEnLigne();
  if (!pdvBase) throw new Error("Aucun point de vente pour la boutique en ligne");
  const pdv = await prisma.pointDeVente.findUniqueOrThrow({ where: { id: pdvBase.id }, select: { id: true, rpvId: true, responsableId: true } });
  const agentId = await agentBoutique(pdv);
  if (!agentId) throw new Error("Aucun utilisateur pour porter les commandes web (SITE_AFRISIME_AGENT_EMAIL)");

  // Produits par référence AfriGes
  const refs = [...new Set(c.lines.map((l) => l.erpRef?.trim().toUpperCase()).filter((r): r is string => !!r))];
  const produits = refs.length
    ? await prisma.produit.findMany({
        where: { OR: refs.flatMap((r) => [{ codeProduit: { equals: r, mode: "insensitive" as const } }, { reference: { equals: r, mode: "insensitive" as const } }]) },
        select: { id: true, codeProduit: true, reference: true },
      })
    : [];
  const produitPour = (ref?: string | null) => {
    const r = ref?.trim().toUpperCase();
    if (!r) return null;
    return produits.find((p) => p.codeProduit?.toUpperCase() === r) ?? produits.find((p) => p.reference?.toUpperCase() === r) ?? null;
  };

  // Lignes en unités AfriGes, remise du site répartie au prorata
  const brutes = c.lines.map((l) => {
    const parPaquet = Number(l.unitsPerPack) > 1 ? Number(l.unitsPerPack) : 1;
    const quantite = Number(l.quantity) * parPaquet;
    const montant = Number(l.unitPrice) * Number(l.quantity);
    const produit = produitPour(l.erpRef);
    const libelle = `${l.name}${parPaquet > 1 ? ` (${l.quantity} × ${parPaquet} pièces)` : ""} — ${l.sku}`;
    return { produitId: produit?.id ?? null, designationLibre: produit ? null : libelle.slice(0, 250), quantite, prixUnitaire: arrondi(montant / quantite), montant };
  });
  const sousTotal = brutes.reduce((s, l) => s + l.montant, 0);
  const remise = Math.min(Math.max(0, Number(c.totals.discount) || 0), sousTotal);
  let reste = remise;
  const lignes = brutes.map((l, i) => {
    const part = i === brutes.length - 1 ? reste : arrondi(sousTotal ? (remise * l.montant) / sousTotal : 0);
    reste = arrondi(reste - part);
    return { ...l, remiseMontant: part, remisePourcent: l.montant ? arrondi((part / l.montant) * 100) : 0, totalLigne: arrondi(l.montant - part) };
  });
  const totalTTC = lignes.reduce((s, l) => s + l.totalLigne, 0);

  const nomComplet = c.customer.name.trim().slice(0, 160);
  const [prenom, ...reste2] = nomComplet.split(/\s+/);
  const nom = reste2.join(" ") || prenom;
  const tel8 = digits(c.customer.phone).slice(-8);
  const lieu = [c.customer.address, c.customer.city].filter(Boolean).join(", ");
  const paiement = (c.paymentMethod ?? "").toLowerCase();
  const modeReglement = /momo|mobile|flooz|tmoney|mixx|moov/.test(paiement) ? "MOBILE_MONEY" : "COMPTANT";
  const dateCommande = c.createdAt && !Number.isNaN(Date.parse(c.createdAt)) ? new Date(c.createdAt) : new Date();
  const notes = [
    `Commande en ligne ${c.number} (site AfriSime).`,
    `Paiement : ${c.paymentMethod || "—"}${c.paidAt ? ` — payée le ${new Date(c.paidAt).toLocaleString("fr-FR")}` : " — à régler"}.`,
    `Livraison : ${c.deliveryZone || "—"}, ${Number(c.totals.delivery || 0).toLocaleString("fr-FR")} FCFA. Total payé par le client : ${Number(c.totals.total).toLocaleString("fr-FR")} FCFA.`,
    remise ? `Remise du site (code promo) : ${remise.toLocaleString("fr-FR")} FCFA.` : "",
    lignes.some((l) => !l.produitId) ? "Articles sans Réf. AfriGes : à associer à un produit du catalogue avant validation." : "",
  ].filter(Boolean).join("\n");

  try {
    return await prisma.$transaction(async (tx) => {
      // Client : même téléphone (8 derniers chiffres), sinon création
      const candidats = await tx.client.findMany({ where: { telephone: { contains: tel8 } }, select: { id: true, telephone: true }, take: 20 });
      let clientId = candidats.find((x) => digits(x.telephone).endsWith(tel8))?.id;
      if (!clientId) {
        const cree = await tx.client.create({
          data: {
            nom, prenom,
            telephone: normalizePhone(c.customer.phone) ?? c.customer.phone.trim(),
            codeClient: await genererCodeClient(tx),
            email: c.customer.email?.trim() || null,
            adresse: c.customer.address?.trim() || null,
            ville: c.customer.city?.trim() || null,
            pointDeVenteId: pdv.id,
          },
          select: { id: true },
        });
        clientId = cree.id;
        await auditLog(tx, agentId, "CREATION_CLIENT_SITE_AFRISIME", "Client", cree.id);
      }

      const tva = await resoudreTvaVente(tx);
      const { montantHT: totalHT, montantTVA: totalTVA } = tva ? decomposerTTC(totalTTC, tva.taux) : { montantHT: totalTTC, montantTVA: 0 };

      const commande = await tx.commandeClient.create({
        data: {
          reference,
          statut: "EN_VALIDATION",
          agentId,
          pointDeVenteId: pdv.id,
          clientId,
          typeClientCommande: "PARTICULIER",
          modeReglement,
          lieuLivraison: lieu || c.deliveryZone || null,
          totalHT, totalRemise: remise, totalTVA, totalTTC,
          signatureClientNom: `Acceptation en ligne des CGV — ${nomComplet}`,
          dateSignatureClient: dateCommande,
          notes,
          lignes: {
            create: lignes.map((l) => ({
              produitId: l.produitId, designationLibre: l.designationLibre, quantite: l.quantite, prixUnitaire: l.prixUnitaire,
              remisePourcent: l.remisePourcent, remiseMontant: l.remiseMontant, totalLigne: l.totalLigne,
            })),
          },
        },
        select: { id: true, reference: true },
      });
      await auditLog(tx, agentId, "BCC_CREE_SITE_AFRISIME", "CommandeClient", commande.id);

      const payload = {
        titre: `Commande en ligne à valider (${reference})`,
        message: `Commande du site AfriSime de ${totalTTC.toLocaleString("fr-FR")} FCFA pour ${nomComplet} (${c.customer.phone})${lignes.some((l) => !l.produitId) ? " — articles à associer au catalogue" : ""} — validation requise.`,
        priorite: PrioriteNotification.HAUTE,
      };
      await notifyAdmins(tx, { ...payload, actionUrl: `/dashboard/admin/commandes-client?detail=${commande.id}` });
      if (pdv.rpvId) await notify(tx, [pdv.rpvId], { ...payload, actionUrl: `/dashboard/user/responsablesVenteCredit/commandes-client?detail=${commande.id}` });
      return { ...commande, deja: false };
    });
  } catch (e) {
    // Deux envois simultanés de la même commande : la seconde retrouve la première.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const c2 = await prisma.commandeClient.findUnique({ where: { reference }, select: { id: true, reference: true } });
      if (c2) return { ...c2, deja: true };
    }
    throw e;
  }
}

/** Statuts où le bon d'une commande web peut encore être annulé (même règle que l'action ANNULER des BCC). */
const ANNULABLES: StatutCommandeClient[] = ["SOUMISE", "EN_VALIDATION"];

export type AnnulationSite =
  | { resultat: "annulee" | "deja-annulee"; reference: string }
  | { resultat: "inconnue" }
  | { resultat: "refusee"; reference: string; statut: StatutCommandeClient };

/**
 * Site → AfriGes : la commande web a été annulée sur le site (par le client ou l'équipe).
 * Son bon passe ANNULEE tant que le dépôt ne l'a pas prise en charge ; sinon l'annulation est
 * refusée (le site ne l'annule pas non plus) et l'équipe est prévenue pour contacter le client.
 */
export async function annulerCommandeSite(number: string, motif: string): Promise<AnnulationSite> {
  const reference = `${PREFIXE_WEB}${number}`;
  const commande = await prisma.commandeClient.findUnique({
    where: { reference },
    select: { id: true, statut: true, agentId: true, pointDeVenteId: true, notes: true },
  });
  if (!commande) return { resultat: "inconnue" };
  if (commande.statut === "ANNULEE" || commande.statut === "REJETEE") return { resultat: "deja-annulee", reference };
  const pdv = await prisma.pointDeVente.findUnique({ where: { id: commande.pointDeVenteId }, select: { rpvId: true } });
  const prevenir = async (tx: Prisma.TransactionClient, titre: string, message: string, priorite: PrioriteNotification) => {
    await notifyAdmins(tx, { titre, message, priorite, actionUrl: `/dashboard/admin/commandes-client?detail=${commande.id}` });
    if (pdv?.rpvId) await notify(tx, [pdv.rpvId], { titre, message, priorite, actionUrl: `/dashboard/user/responsablesVenteCredit/commandes-client?detail=${commande.id}` });
  };
  const precision = motif ? ` Motif : ${motif.slice(0, 300)}` : "";

  // Changement conditionnel : une validation simultanée dans AfriGes l'emporte.
  const annulee = ANNULABLES.includes(commande.statut)
    ? await prisma.$transaction(async (tx) => {
        const { count } = await tx.commandeClient.updateMany({
          where: { id: commande.id, statut: { in: ANNULABLES } },
          data: { statut: "ANNULEE", notes: [commande.notes, `Annulée sur le site AfriSime.${precision}`].filter(Boolean).join("\n") },
        });
        if (!count) return false;
        await auditLog(tx, commande.agentId, "BCC_ANNULEE_SITE_AFRISIME", "CommandeClient", commande.id, motif ? { motif } : undefined);
        await prevenir(tx, `Commande en ligne annulée (${reference})`, `Annulée sur le site AfriSime : plus rien à valider.${precision}`, PrioriteNotification.NORMAL);
        return true;
      })
    : false;
  if (annulee) return { resultat: "annulee", reference };

  const { statut } = await prisma.commandeClient.findUniqueOrThrow({ where: { id: commande.id }, select: { statut: true } });
  await prisma.$transaction((tx) =>
    prevenir(
      tx,
      `Annulation refusée pour une commande en ligne (${reference})`,
      `Le client ou l'équipe du site a demandé l'annulation, refusée car la commande est déjà ${statut}. Contactez le client.${precision}`,
      PrioriteNotification.HAUTE,
    ),
  );
  return { resultat: "refusee", reference, statut };
}

/** Statut AfriGes → statut du site. EN_VALIDATION : rien à signaler (déjà « confirmée » sur le site). */
const STATUT_SITE: Partial<Record<StatutCommandeClient, string>> = {
  VALIDEE: "confirmee",
  EN_PREPARATION: "en-preparation",
  LIVREE: "expediee", // bon de sortie validé : marchandise partie
  CLOTUREE: "livree", // réception confirmée
  REJETEE: "annulee",
  ANNULEE: "annulee",
};

/** Renvoie au site le statut des commandes web modifiées depuis `depuis`. Ne lève jamais d'erreur. */
export async function envoyerStatutsSite(depuis: Date) {
  let envoyes = 0;
  if (!siteAfrisimeConfigured()) return envoyes;
  try {
    const commandes = await prisma.commandeClient.findMany({
      where: { reference: { startsWith: PREFIXE_WEB }, updatedAt: { gte: depuis } },
      select: { reference: true, statut: true, motifRejet: true },
      take: 200,
    });
    const url = new URL("/api/erp/order-status", process.env.SITE_AFRISIME_URL);
    for (const c of commandes) {
      const status = STATUT_SITE[c.statut];
      if (!status) continue;
      const note = c.statut === "REJETEE" && c.motifRejet ? `Refusée dans AfriGes : ${c.motifRejet}` : `AfriGes ${c.reference}`;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SITE_AFRISIME_ERP_SECRET}` },
          body: JSON.stringify({ number: c.reference.slice(PREFIXE_WEB.length), status, note }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) envoyes++;
        else console.error(`[site-afrisime] statut ${c.reference} : HTTP ${res.status}`);
      } catch (e) {
        console.error(`[site-afrisime] statut ${c.reference} non transmis :`, e);
      }
    }
  } catch (e) {
    console.error("[site-afrisime] envoi des statuts impossible :", e);
  }
  return envoyes;
}

/** Enveloppe d'un gestionnaire de route : après une réponse réussie, renvoie au site les statuts modifiés. */
export function avecStatutsSite<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    const debut = new Date(Date.now() - 5000);
    const res = await handler(...args);
    if (res.ok) await envoyerStatutsSite(debut);
    return res;
  };
}

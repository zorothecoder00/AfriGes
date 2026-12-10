/**
 * lib/siteAfrisime.ts — Synchronisation du catalogue vers le site public AfriSime (afrisime-site).
 *
 * AfriGes fait foi pour les prix et le stock. Chaque format de la boutique en ligne porte la
 * référence du produit AfriGes (colonne « Réf. AfriGes » de la fiche produit du site : codeProduit
 * « PRD-000001 » ou référence interne). Cette synchro envoie, pour chaque produit, son prix de
 * vente (Produit.prixUnitaire), son prix de gros (PrixProduit GROS actif, portée globale, FCFA) et
 * son stock vendable au point de vente qui sert la boutique en ligne.
 *
 * Variables d'environnement :
 *   SITE_AFRISIME_URL         adresse du site (ex. https://afrisime.com)
 *   SITE_AFRISIME_ERP_SECRET  secret partagé = ERP_WEBHOOK_SECRET du site
 *   SITE_AFRISIME_PDV_CODE    code du point de vente de la boutique en ligne (défaut : dépôt central)
 *
 * Seuls les prix du Togo (FCFA) sont envoyés : le Bénin et le Ghana restent gérés sur le site.
 * Les références inconnues du site (produits non vendus en ligne) sont simplement ignorées par lui.
 */

import { prisma } from "@/lib/prisma";

const BATCH = 500; // maximum accepté par /api/erp/catalog du site

export type SiteCatalogItem = { erpRef: string; price?: number; grosPrice?: number; stock: number };

export function siteAfrisimeConfigured() {
  return !!(process.env.SITE_AFRISIME_URL && process.env.SITE_AFRISIME_ERP_SECRET);
}

/** Point de vente qui sert la boutique en ligne : SITE_AFRISIME_PDV_CODE, sinon le dépôt central actif. */
export async function pointDeVenteBoutiqueEnLigne() {
  const code = process.env.SITE_AFRISIME_PDV_CODE?.trim();
  return prisma.pointDeVente.findFirst({
    where: code ? { code } : { type: "DEPOT_CENTRAL", actif: true },
    select: { id: true, code: true, nom: true },
    orderBy: { id: "asc" },
  });
}

/** Prix, prix de gros et stock de chaque produit, sous chacune de ses références (code produit, référence). */
export async function construireCatalogueSite(pointDeVenteId: number): Promise<SiteCatalogItem[]> {
  const produits = await prisma.produit.findMany({
    where: { OR: [{ codeProduit: { not: null } }, { reference: { not: null } }] },
    select: {
      id: true,
      codeProduit: true,
      reference: true,
      prixUnitaire: true,
      actif: true,
      statut: true,
    },
  });
  const ids = produits.map((p) => p.id);
  const [stocks, prixGros] = await Promise.all([
    prisma.stockSite.findMany({
      where: { pointDeVenteId, produitId: { in: ids } },
      select: { produitId: true, quantite: true, disponible: true },
    }),
    prisma.prixProduit.findMany({
      where: {
        produitId: { in: ids },
        type: "GROS",
        portee: "GLOBAL",
        devise: "XOF",
        actif: true,
        AND: [
          { OR: [{ dateDebut: null }, { dateDebut: { lte: new Date() } }] },
          { OR: [{ dateFin: null }, { dateFin: { gte: new Date() } }] },
        ],
      },
      select: { produitId: true, montant: true },
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  const stockParProduit = new Map(stocks.map((s) => [s.produitId, s]));
  const grosParProduit = new Map<number, number>();
  for (const p of prixGros) if (!grosParProduit.has(p.produitId)) grosParProduit.set(p.produitId, Math.round(Number(p.montant)));

  const items: SiteCatalogItem[] = [];
  for (const p of produits) {
    const enVente = p.actif && p.statut === "ACTIF";
    const s = stockParProduit.get(p.id);
    const stock = enVente && s?.disponible ? Math.max(0, Math.floor(s.quantite)) : 0;
    const price = Math.round(Number(p.prixUnitaire));
    const base: Omit<SiteCatalogItem, "erpRef"> = { stock };
    if (price > 0) base.price = price;
    const gros = grosParProduit.get(p.id);
    if (gros && gros > 0) base.grosPrice = gros;
    const refs = new Set([p.codeProduit, p.reference].filter((r): r is string => !!r?.trim()).map((r) => r.trim().toUpperCase()));
    for (const erpRef of refs) items.push({ erpRef, ...base });
  }
  return items;
}

/** Envoie tout le catalogue au site, par lots. */
export async function synchroniserCatalogueSite() {
  if (!siteAfrisimeConfigured()) return { configure: false as const };
  const pdv = await pointDeVenteBoutiqueEnLigne();
  if (!pdv) throw new Error("Aucun point de vente pour la boutique en ligne (SITE_AFRISIME_PDV_CODE ou dépôt central).");

  const items = await construireCatalogueSite(pdv.id);
  const url = new URL("/api/erp/catalog", process.env.SITE_AFRISIME_URL);
  let misAJour = 0;
  let nonVendusEnLigne = 0;
  for (let i = 0; i < items.length; i += BATCH) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SITE_AFRISIME_ERP_SECRET}` },
      body: JSON.stringify({ items: items.slice(i, i + BATCH) }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Site AfriSime : HTTP ${res.status} sur /api/erp/catalog`);
    const data = (await res.json()) as { updated?: number; unknown?: string[] };
    misAJour += data.updated ?? 0;
    nonVendusEnLigne += data.unknown?.length ?? 0;
  }
  return { configure: true as const, pointDeVente: pdv.code, references: items.length, misAJour, nonVendusEnLigne };
}

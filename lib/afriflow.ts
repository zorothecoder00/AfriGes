/**
 * lib/afriflow.ts — Données AfriGes exposées à AfriFlow (module « Activités récurrentes »).
 *
 * AfriFlow planifie et contrôle les activités récurrentes (clôture de caisse, inventaire, suivi
 * des ventes, suivi du crédit…). Quand un collaborateur ouvre ou soumet une de ces activités,
 * AfriFlow lit ici les chiffres correspondants pour la période et le point de vente concernés,
 * afin que le contrôleur les voie sans ressaisie.
 *
 * LECTURE SEULE : rien n'est jamais écrit dans AfriGes depuis AfriFlow (pas de seconde écriture
 * de vente ou d'encaissement). Bases séparées, échange par API uniquement.
 *
 * Variable d'environnement :
 *   AFRIFLOW_ERP_SECRET  secret partagé = AFRIGES_API_KEY côté AfriFlow (Authorization: Bearer …)
 *
 * Format renvoyé (contrat stable, consommé par AfriFlow src/lib/activities/afriges.ts) :
 *   { source, titre, du, au, pointDeVente, indicateurs[], listes[], note? }
 *   - indicateurs : { cle, label, valeur (nombre brut), unite: "FCFA" | "nombre" | "%", alerte? }
 *   - listes      : { titre, vide, elements: { libelle, detail?, alerte? }[] }
 */

import { timingSafeEqual } from "crypto";
import { Prisma, StatutVenteDirecte } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PREFIXE_WEB } from "@/lib/siteAfrisimeCommandes";

export const SOURCES_AFRIFLOW = ["CAISSE", "VENTES", "STOCK", "CREDIT"] as const;
export type SourceAfriflow = (typeof SOURCES_AFRIFLOW)[number];

export type IndicateurAfriflow = {
  cle: string;
  label: string;
  valeur: number;
  unite: "FCFA" | "nombre" | "%";
  alerte?: boolean;
};
export type ListeAfriflow = { titre: string; vide: string; elements: { libelle: string; detail?: string; alerte?: boolean }[] };
export type DonneesAfriflow = {
  source: SourceAfriflow;
  titre: string;
  du: string;
  au: string;
  pointDeVente: { code: string; nom: string } | null;
  indicateurs: IndicateurAfriflow[];
  listes: ListeAfriflow[];
  note?: string;
};

const JOUR_MS = 86_400_000;
const LISTE_MAX = 10;

/** Ventes réalisées (CA reconnu) — mêmes statuts que lib/rapportsCommerciaux.ts. */
const STATUTS_VENTE_VALIDEE: StatutVenteDirecte[] = [
  "CONFIRMEE", "SORTIE_VALIDEE", "LIVREE", "PAID", "CREDIT_APPROUVE", "CREDIT_EN_LIVRAISON", "CREDIT_LIVRE",
];

const MODES_PAIEMENT: Record<string, string> = {
  ESPECES: "Espèces",
  VIREMENT: "Virement",
  CHEQUE: "Chèque",
  MOBILE_MONEY: "Mobile money",
  WALLET: "Compte courant",
  CREDIT: "Crédit",
};

export function afriflowAutorise(req: Request) {
  const attendu = process.env.AFRIFLOW_ERP_SECRET;
  if (!attendu) return false;
  const fourni = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const cle = Buffer.from(attendu);
  return fourni.length === cle.length && timingSafeEqual(fourni, cle);
}

const n = (v: Prisma.Decimal | number | null | undefined) => (v == null ? 0 : Number(v));
const fcfa = (v: number) => `${Math.round(v).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} FCFA`;
const dateFr = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Africa/Lome" });
const nomClient = (c: { nom: string; prenom: string | null } | null) => (c ? `${c.prenom ?? ""} ${c.nom}`.trim() : "Client");

/** Points de vente actifs, pour le paramétrage des activités dans AfriFlow. */
export async function pointsDeVenteAfriflow() {
  return prisma.pointDeVente.findMany({
    where: { actif: true },
    select: { code: true, nom: true, type: true },
    orderBy: [{ type: "asc" }, { nom: "asc" }],
  });
}

type Filtre = { du: Date; au: Date; pdv: { id: number; code: string; nom: string } | null };

async function caisse({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const surPdv = pdv ? { pointDeVenteId: pdv.id } : {};
  const [clotures, encaissements, decaissements, sessionsOuvertes] = await Promise.all([
    prisma.clotureCaisse.findMany({
      where: { date: { gte: du, lte: au }, ...surPdv },
      select: {
        date: true,
        caissierNom: true,
        totalVentes: true,
        montantTotal: true,
        totalDecaissements: true,
        soldeTheorique: true,
        soldeReel: true,
        ecart: true,
        pointDeVente: { select: { nom: true } },
      },
      orderBy: { date: "desc" },
      take: 1000,
    }),
    prisma.operationCaisse.aggregate({
      where: { type: "ENCAISSEMENT", createdAt: { gte: du, lte: au }, ...(pdv ? { session: { pointDeVenteId: pdv.id } } : {}) },
      _sum: { montant: true },
      _count: { _all: true },
    }),
    prisma.operationCaisse.aggregate({
      where: { type: "DECAISSEMENT", createdAt: { gte: du, lte: au }, ...(pdv ? { session: { pointDeVenteId: pdv.id } } : {}) },
      _sum: { montant: true },
      _count: { _all: true },
    }),
    // Session encore ouverte plus de 24 h avant la fin de la période : clôture oubliée.
    prisma.sessionCaisse.findMany({
      where: { statut: "OUVERTE", dateOuverture: { lt: new Date(au.getTime() - JOUR_MS) }, ...surPdv },
      select: { caissierNom: true, dateOuverture: true, pointDeVente: { select: { nom: true } } },
      orderBy: { dateOuverture: "asc" },
      take: 50,
    }),
  ]);

  const avecEcart = clotures.filter((c) => c.ecart != null && n(c.ecart) !== 0);
  const nonComptees = clotures.filter((c) => c.soldeReel == null);
  const ecartTotal = clotures.reduce((s, c) => s + n(c.ecart), 0);
  const lieu = (c: { pointDeVente: { nom: string } | null }) => (pdv || !c.pointDeVente ? "" : ` · ${c.pointDeVente.nom}`);

  return {
    source: "CAISSE",
    titre: "Caisse (AfriGes)",
    indicateurs: [
      { cle: "clotures", label: "Clôtures de caisse", valeur: clotures.length, unite: "nombre" },
      { cle: "ventes_cloturees", label: "Ventes des clôtures", valeur: clotures.reduce((s, c) => s + n(c.montantTotal), 0), unite: "FCFA" },
      { cle: "nombre_ventes", label: "Nombre de ventes", valeur: clotures.reduce((s, c) => s + c.totalVentes, 0), unite: "nombre" },
      { cle: "encaissements", label: "Encaissements (toutes origines)", valeur: n(encaissements._sum.montant), unite: "FCFA" },
      { cle: "decaissements", label: "Dépenses / décaissements", valeur: n(decaissements._sum.montant), unite: "FCFA" },
      { cle: "solde_theorique", label: "Solde théorique", valeur: clotures.reduce((s, c) => s + n(c.soldeTheorique), 0), unite: "FCFA" },
      { cle: "solde_reel", label: "Solde réel compté", valeur: clotures.reduce((s, c) => s + n(c.soldeReel), 0), unite: "FCFA" },
      { cle: "ecart_total", label: "Écart total (réel − théorique)", valeur: ecartTotal, unite: "FCFA", alerte: ecartTotal !== 0 },
      { cle: "clotures_avec_ecart", label: "Clôtures avec écart", valeur: avecEcart.length, unite: "nombre", alerte: avecEcart.length > 0 },
      { cle: "clotures_non_comptees", label: "Clôtures sans comptage réel", valeur: nonComptees.length, unite: "nombre", alerte: nonComptees.length > 0 },
      { cle: "sessions_non_cloturees", label: "Caisses ouvertes depuis plus de 24 h", valeur: sessionsOuvertes.length, unite: "nombre", alerte: sessionsOuvertes.length > 0 },
    ],
    listes: [
      {
        titre: "Clôtures avec écart",
        vide: "Aucun écart de caisse sur la période.",
        elements: avecEcart.slice(0, LISTE_MAX).map((c) => ({
          libelle: `${dateFr(c.date)} — ${c.caissierNom}${lieu(c)}`,
          detail: `écart ${n(c.ecart) > 0 ? "+" : ""}${fcfa(n(c.ecart))} (théorique ${fcfa(n(c.soldeTheorique))}, compté ${fcfa(n(c.soldeReel))})`,
          alerte: true,
        })),
      },
      {
        titre: "Caisses non clôturées",
        vide: "Toutes les caisses ont été clôturées.",
        elements: sessionsOuvertes.slice(0, LISTE_MAX).map((s) => ({
          libelle: `${s.caissierNom}${pdv || !s.pointDeVente ? "" : ` · ${s.pointDeVente.nom}`}`,
          detail: `ouverte le ${dateFr(s.dateOuverture)}`,
          alerte: true,
        })),
      },
    ],
    note: "Journal des clôtures de caisse d'AfriGes. Le rapprochement se fait dans AfriFlow ; aucune écriture n'est créée dans AfriGes.",
  };
}

async function ventes({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const where: Prisma.VenteDirecteWhereInput = {
    createdAt: { gte: du, lte: au },
    statut: { in: STATUTS_VENTE_VALIDEE },
    ...(pdv ? { pointDeVenteId: pdv.id } : {}),
  };
  const [total, clientsEnregistres, parMode, parPdv, annulees, web] = await Promise.all([
    prisma.venteDirecte.aggregate({ where, _sum: { montantTotal: true, montantPaye: true, monnaieRendue: true }, _count: { _all: true } }),
    prisma.venteDirecte.count({ where: { ...where, clientId: { not: null } } }),
    prisma.venteDirecte.groupBy({ by: ["modePaiement"], where, _sum: { montantTotal: true }, _count: { _all: true } }),
    pdv ? Promise.resolve([]) : prisma.venteDirecte.groupBy({ by: ["pointDeVenteId"], where, _sum: { montantTotal: true }, _count: { _all: true } }),
    prisma.venteDirecte.count({ where: { createdAt: { gte: du, lte: au }, statut: "ANNULEE", ...(pdv ? { pointDeVenteId: pdv.id } : {}) } }),
    prisma.commandeClient.aggregate({
      where: {
        reference: { startsWith: PREFIXE_WEB },
        createdAt: { gte: du, lte: au },
        statut: { notIn: ["REJETEE", "ANNULEE"] },
        ...(pdv ? { pointDeVenteId: pdv.id } : {}),
      },
      _sum: { totalTTC: true },
      _count: { _all: true },
    }),
  ]);
  const nombre = total._count._all;
  const ca = n(total._sum.montantTotal);
  const credit = parMode.filter((m) => m.modePaiement === "CREDIT").reduce((s, m) => s + n(m._sum.montantTotal), 0);
  const noms = parPdv.length
    ? new Map((await prisma.pointDeVente.findMany({ where: { id: { in: parPdv.map((p) => p.pointDeVenteId) } }, select: { id: true, nom: true } })).map((p) => [p.id, p.nom]))
    : new Map<number, string>();

  return {
    source: "VENTES",
    titre: "Ventes (AfriGes)",
    indicateurs: [
      { cle: "chiffre_affaires", label: "Chiffre d'affaires", valeur: ca, unite: "FCFA" },
      { cle: "nombre_ventes", label: "Nombre de ventes", valeur: nombre, unite: "nombre" },
      { cle: "panier_moyen", label: "Panier moyen", valeur: nombre ? ca / nombre : 0, unite: "FCFA" },
      { cle: "ventes_comptant", label: "Ventes au comptant", valeur: ca - credit, unite: "FCFA" },
      { cle: "ventes_credit", label: "Ventes à crédit", valeur: credit, unite: "FCFA" },
      { cle: "encaisse", label: "Encaissé sur ces ventes", valeur: n(total._sum.montantPaye) - n(total._sum.monnaieRendue), unite: "FCFA" },
      { cle: "part_clients_enregistres", label: "Ventes à des clients enregistrés", valeur: nombre ? Math.round((clientsEnregistres / nombre) * 100) : 0, unite: "%" },
      { cle: "ventes_annulees", label: "Ventes annulées", valeur: annulees, unite: "nombre", alerte: annulees > 0 },
      { cle: "commandes_en_ligne", label: "Commandes boutique en ligne", valeur: web._count._all, unite: "nombre" },
      { cle: "montant_en_ligne", label: "Montant boutique en ligne", valeur: n(web._sum.totalTTC), unite: "FCFA" },
    ],
    listes: [
      {
        titre: "Par mode de paiement",
        vide: "Aucune vente sur la période.",
        elements: [...parMode]
          .sort((a, b) => n(b._sum.montantTotal) - n(a._sum.montantTotal))
          .map((m) => ({ libelle: MODES_PAIEMENT[m.modePaiement] ?? m.modePaiement, detail: `${fcfa(n(m._sum.montantTotal))} · ${m._count._all} vente(s)` })),
      },
      ...(pdv
        ? []
        : [
            {
              titre: "Par point de vente",
              vide: "Aucune vente sur la période.",
              elements: [...parPdv]
                .sort((a, b) => n(b._sum.montantTotal) - n(a._sum.montantTotal))
                .slice(0, LISTE_MAX)
                .map((p) => ({ libelle: noms.get(p.pointDeVenteId) ?? `Point de vente ${p.pointDeVenteId}`, detail: `${fcfa(n(p._sum.montantTotal))} · ${p._count._all} vente(s)` })),
            },
          ]),
    ],
    note: "Ventes directes réalisées (comptant et crédit) et commandes de la boutique en ligne enregistrées dans AfriGes.",
  };
}

async function stock({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const surPdv = pdv ? { pointDeVenteId: pdv.id } : {};
  const [inventaires, enAttenteValidation, stocks, anomalies, pertes] = await Promise.all([
    prisma.inventaireSite.findMany({
      where: { dateInventaire: { gte: du, lte: au }, statut: { in: ["SOUMIS", "VALIDE"] }, ...surPdv },
      select: {
        reference: true,
        statut: true,
        dateInventaire: true,
        pointDeVente: { select: { nom: true } },
        lignes: { where: { ecart: { not: 0 } }, select: { ecart: true, quantiteSysteme: true, quantiteConstatee: true, produit: { select: { nom: true } } } },
        _count: { select: { lignes: true } },
      },
      orderBy: { dateInventaire: "desc" },
      take: 100,
    }),
    prisma.inventaireSite.count({ where: { statut: "SOUMIS", ...surPdv } }),
    prisma.stockSite.findMany({
      where: { disponible: true, ...surPdv },
      select: { quantite: true, stockMin: true, alerteStock: true, produit: { select: { nom: true, actif: true } }, pointDeVente: { select: { nom: true } } },
      take: 20000,
    }),
    prisma.anomalieStock.count({ where: { statut: { in: ["EN_ATTENTE", "EN_COURS"] }, ...surPdv } }),
    prisma.mouvementStock.aggregate({
      where: { type: "SORTIE", typeSortie: { in: ["PERTE", "CASSE", "VOL"] }, dateMouvement: { gte: du, lte: au }, ...surPdv },
      _sum: { quantite: true },
      _count: { _all: true },
    }),
  ]);
  const actifs = stocks.filter((s) => s.produit.actif !== false);
  const ruptures = actifs.filter((s) => s.quantite <= 0);
  const sousSeuil = actifs.filter((s) => {
    const seuil = s.alerteStock ?? s.stockMin;
    return s.quantite > 0 && seuil != null && s.quantite <= seuil;
  });
  const ecarts = inventaires.flatMap((i) => i.lignes.map((l) => ({ ...l, inventaire: i })));
  const lieu = (p: { nom: string } | null) => (pdv || !p ? "" : ` · ${p.nom}`);

  return {
    source: "STOCK",
    titre: "Stock (AfriGes)",
    indicateurs: [
      { cle: "inventaires", label: "Inventaires sur la période", valeur: inventaires.length, unite: "nombre" },
      { cle: "lignes_comptees", label: "Produits comptés", valeur: inventaires.reduce((s, i) => s + i._count.lignes, 0), unite: "nombre" },
      { cle: "lignes_en_ecart", label: "Produits en écart (théorique ≠ physique)", valeur: ecarts.length, unite: "nombre", alerte: ecarts.length > 0 },
      { cle: "ecart_quantite", label: "Écart cumulé (en valeur absolue)", valeur: ecarts.reduce((s, l) => s + Math.abs(l.ecart), 0), unite: "nombre", alerte: ecarts.length > 0 },
      { cle: "inventaires_a_valider", label: "Inventaires en attente de validation", valeur: enAttenteValidation, unite: "nombre", alerte: enAttenteValidation > 0 },
      { cle: "ruptures", label: "Produits en rupture", valeur: ruptures.length, unite: "nombre", alerte: ruptures.length > 0 },
      { cle: "sous_seuil", label: "Produits sous le seuil d'alerte", valeur: sousSeuil.length, unite: "nombre", alerte: sousSeuil.length > 0 },
      { cle: "anomalies_ouvertes", label: "Anomalies de stock non traitées", valeur: anomalies, unite: "nombre", alerte: anomalies > 0 },
      { cle: "pertes", label: "Sorties pour perte, casse ou vol", valeur: pertes._count._all, unite: "nombre", alerte: pertes._count._all > 0 },
    ],
    listes: [
      {
        titre: "Écarts d'inventaire",
        vide: "Aucun écart d'inventaire sur la période.",
        elements: [...ecarts]
          .sort((a, b) => Math.abs(b.ecart) - Math.abs(a.ecart))
          .slice(0, LISTE_MAX)
          .map((l) => ({
            libelle: `${l.produit.nom}${lieu(l.inventaire.pointDeVente)}`,
            detail: `théorique ${l.quantiteSysteme}, compté ${l.quantiteConstatee} (écart ${l.ecart > 0 ? "+" : ""}${l.ecart}) — ${l.inventaire.reference}, ${l.inventaire.statut === "VALIDE" ? "validé" : "à valider"}`,
            alerte: true,
          })),
      },
      {
        titre: "Ruptures",
        vide: "Aucun produit en rupture.",
        elements: ruptures.slice(0, LISTE_MAX).map((s) => ({ libelle: `${s.produit.nom}${lieu(s.pointDeVente)}`, detail: "stock disponible nul", alerte: true })),
      },
      {
        titre: "Sous le seuil d'alerte",
        vide: "Aucun produit sous son seuil.",
        elements: sousSeuil
          .slice(0, LISTE_MAX)
          .map((s) => ({ libelle: `${s.produit.nom}${lieu(s.pointDeVente)}`, detail: `${s.quantite} en stock, seuil ${s.alerteStock ?? s.stockMin}` })),
      },
    ],
    note: "Comparaison stock théorique / inventaire physique saisie dans AfriGes. Les écarts s'enregistrent et se valident dans AfriGes selon ses droits.",
  };
}

async function credit({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const surCredit = pdv ? { pointDeVenteId: pdv.id } : {};
  const enCours = { statut: { in: ["ACTIF", "EN_RETARD"] as ("ACTIF" | "EN_RETARD")[] }, ...surCredit };
  // Une échéance du jour n'est pas en retard avant la fin de la journée (Lomé = UTC).
  const debutJourAu = new Date(Date.UTC(au.getUTCFullYear(), au.getUTCMonth(), au.getUTCDate()));
  const [encours, echeances, rembourse, aConfirmer, nouveaux, collectes] = await Promise.all([
    prisma.creditClient.aggregate({ where: enCours, _sum: { soldeRestant: true }, _count: { _all: true } }),
    prisma.echeanceCredit.findMany({
      where: { dateEcheance: { lt: debutJourAu }, statut: { in: ["EN_ATTENTE", "PARTIEL", "EN_RETARD"] }, credit: enCours },
      select: { dateEcheance: true, montantDu: true, montantPaye: true, credit: { select: { id: true, reference: true, client: { select: { nom: true, prenom: true } } } } },
      take: 20000,
    }),
    prisma.remboursementCredit.aggregate({
      where: { statut: "CONFIRME", dateRemboursement: { gte: du, lte: au }, ...(pdv ? { credit: surCredit } : {}) },
      _sum: { montant: true },
      _count: { _all: true },
    }),
    prisma.remboursementCredit.count({ where: { statut: "EN_ATTENTE_CAISSIER", ...(pdv ? { credit: surCredit } : {}) } }),
    prisma.creditClient.aggregate({ where: { dateValidation: { gte: du, lte: au }, ...surCredit }, _sum: { montantTotal: true }, _count: { _all: true } }),
    prisma.collecteJournaliere.aggregate({
      where: { dateCollecte: { gte: du, lte: au }, statut: { not: "ANNULEE" }, ...surCredit },
      _sum: { montantPrevu: true, montantCollecte: true },
      _count: { _all: true },
    }),
  ]);

  // Retards regroupés par crédit : reste dû et ancienneté de la plus vieille échéance impayée.
  const parCredit = new Map<number, { reference: string; client: string; reste: number; plusAncienne: Date; nb: number }>();
  for (const e of echeances) {
    const reste = n(e.montantDu) - n(e.montantPaye);
    if (reste <= 0) continue;
    const c = parCredit.get(e.credit.id) ?? { reference: e.credit.reference, client: nomClient(e.credit.client), reste: 0, plusAncienne: e.dateEcheance, nb: 0 };
    c.reste += reste;
    c.nb += 1;
    if (e.dateEcheance < c.plusAncienne) c.plusAncienne = e.dateEcheance;
    parCredit.set(e.credit.id, c);
  }
  const retards = [...parCredit.values()].sort((a, b) => b.reste - a.reste);
  const montantRetard = retards.reduce((s, r) => s + r.reste, 0);
  const prevu = n(collectes._sum.montantPrevu);
  const collecte = n(collectes._sum.montantCollecte);
  const joursRetard = (d: Date) => Math.max(1, Math.floor((au.getTime() - d.getTime()) / JOUR_MS));

  return {
    source: "CREDIT",
    titre: "Crédit et recouvrement (AfriGes)",
    indicateurs: [
      { cle: "credits_en_cours", label: "Crédits en cours", valeur: encours._count._all, unite: "nombre" },
      { cle: "encours", label: "Encours (reste dû)", valeur: n(encours._sum.soldeRestant), unite: "FCFA" },
      { cle: "credits_en_retard", label: "Crédits avec échéances en retard", valeur: retards.length, unite: "nombre", alerte: retards.length > 0 },
      { cle: "montant_en_retard", label: "Montant des échéances en retard", valeur: montantRetard, unite: "FCFA", alerte: montantRetard > 0 },
      { cle: "remboursements", label: "Remboursements encaissés", valeur: n(rembourse._sum.montant), unite: "FCFA" },
      { cle: "nombre_remboursements", label: "Nombre de remboursements", valeur: rembourse._count._all, unite: "nombre" },
      { cle: "remboursements_a_confirmer", label: "Remboursements à confirmer en caisse", valeur: aConfirmer, unite: "nombre", alerte: aConfirmer > 0 },
      { cle: "nouveaux_credits", label: "Nouveaux crédits accordés", valeur: nouveaux._count._all, unite: "nombre" },
      { cle: "montant_nouveaux_credits", label: "Montant des nouveaux crédits", valeur: n(nouveaux._sum.montantTotal), unite: "FCFA" },
      { cle: "tournees", label: "Tournées de collecte", valeur: collectes._count._all, unite: "nombre" },
      ...(prevu > 0
        ? [{ cle: "taux_collecte", label: "Taux de collecte des tournées", valeur: Math.round((collecte / prevu) * 100), unite: "%" as const, alerte: collecte < prevu }]
        : []),
    ],
    listes: [
      {
        titre: "Crédits en retard",
        vide: "Aucune échéance en retard.",
        elements: retards.slice(0, LISTE_MAX).map((r) => ({
          libelle: `${r.client} — ${r.reference}`,
          detail: `${fcfa(r.reste)} en retard sur ${r.nb} échéance(s), la plus ancienne depuis ${joursRetard(r.plusAncienne)} j`,
          alerte: true,
        })),
      },
    ],
    note: "Créances, échéances, remboursements confirmés et tournées de collecte enregistrés dans AfriGes.",
  };
}

const CALCULS: Record<SourceAfriflow, (f: Filtre) => Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">>> = {
  CAISSE: caisse,
  VENTES: ventes,
  STOCK: stock,
  CREDIT: credit,
};

export class PointDeVenteInconnu extends Error {}

/** Données d'une source pour [du, au], filtrées sur un point de vente (code) si fourni. */
export async function donneesAfriflow(source: SourceAfriflow, du: Date, au: Date, codePdv?: string | null): Promise<DonneesAfriflow> {
  let pdv: Filtre["pdv"] = null;
  if (codePdv) {
    pdv = await prisma.pointDeVente.findUnique({ where: { code: codePdv }, select: { id: true, code: true, nom: true } });
    if (!pdv) throw new PointDeVenteInconnu(codePdv);
  }
  const donnees = await CALCULS[source]({ du, au, pdv });
  return {
    ...donnees,
    du: du.toISOString(),
    au: au.toISOString(),
    pointDeVente: pdv ? { code: pdv.code, nom: pdv.nom } : null,
    indicateurs: donnees.indicateurs.map((i) => ({ ...i, valeur: Math.round(i.valeur * 100) / 100 })),
  };
}

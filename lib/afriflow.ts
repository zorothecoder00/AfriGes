/**
 * lib/afriflow.ts — Données AfriGes exposées à AfriFlow (module « Activités récurrentes »).
 *
 * AfriFlow planifie et contrôle les activités récurrentes (clôture de caisse, inventaire, suivi
 * des ventes, suivi du crédit…). Quand un collaborateur ouvre ou soumet une de ces activités,
 * AfriFlow lit ici les chiffres correspondants pour la période et le point de vente concernés,
 * afin que le contrôleur les voie sans ressaisie.
 *
 * COMPTA : contrôles de la comptabilité générale (écritures à valider, contrôles de cohérence,
 * compte d'attente 471, rapprochements, TVA, trésorerie comptable) — réutilise lib/comptabilite/*,
 * sans rien recalculer d'autre ni rien écrire. Toujours toute l'entreprise (pas de filtre point de vente).
 *
 * RECLAMATIONS : réclamations clients (dossiers ouverts, prise en charge, délais de traitement)
 * et litiges clients ouverts. Les litiges ne sont pas rattachés à un point de vente : ils ne sont
 * comptés que pour toute l'entreprise.
 *
 * LECTURE SEULE, à une exception près : la demande d'achat interne de réapprovisionnement
 * (creerDemandeAchatAfriflow), créée seulement sur clic d'un responsable AfriFlow, toujours en
 * validation pour le circuit achats d'AfriGes. Aucune vente ni aucun encaissement n'est jamais
 * écrit depuis AfriFlow. Bases séparées, échange par API uniquement.
 *
 * Variable d'environnement :
 *   AFRIFLOW_ERP_SECRET  secret partagé = AFRIGES_API_KEY côté AfriFlow (Authorization: Bearer …)
 *
 * Format renvoyé (contrat stable, consommé par AfriFlow src/lib/activities/afriges.ts) :
 *   { source, titre, du, au, pointDeVente, indicateurs[], listes[], note? }
 *   - indicateurs : { cle, label, valeur (nombre brut), unite: "FCFA" | "nombre" | "%", alerte? }
 *   - listes      : { titre, vide, elements: { libelle, detail?, alerte? }[], total?, conserver? }
 *     conserver = AfriFlow garde la liste dans la soumission (pièce de contrôle, ex. journal des clôtures).
 */

import { timingSafeEqual } from "crypto";
import { Prisma, PrioriteNotification, StatutVenteDirecte } from "@prisma/client";
import { auditLog, notifyRoles } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { PREFIXE_WEB } from "@/lib/siteAfrisimeCommandes";
import { calculerBesoinsReappro } from "@/lib/mrpBesoins";
import { LABEL_TYPE_RECLAMATION } from "@/lib/reclamationClient";
import { executerControles } from "@/lib/comptabilite/controles";
import { genererEcrituresAttente } from "@/lib/comptabilite/comptesAttente";
import { genererCompteResultat } from "@/lib/comptabilite/etatsFinanciers";

export const SOURCES_AFRIFLOW = ["CAISSE", "VENTES", "STOCK", "CREDIT", "LIVRAISONS", "REAPPRO", "COMPTA", "RECLAMATIONS"] as const;
export type SourceAfriflow = (typeof SOURCES_AFRIFLOW)[number];

export type IndicateurAfriflow = {
  cle: string;
  label: string;
  valeur: number;
  unite: "FCFA" | "nombre" | "%";
  alerte?: boolean;
};
export type ListeAfriflow = {
  titre: string;
  vide: string;
  elements: { libelle: string; detail?: string; alerte?: boolean }[];
  /** Nombre total quand la liste est tronquée (elements.length < total). */
  total?: number;
  /** AfriFlow conserve la liste dans la soumission de l'activité (pièce de contrôle). */
  conserver?: boolean;
};
export type DonneesAfriflow = {
  source: SourceAfriflow;
  titre: string;
  du: string;
  au: string;
  pointDeVente: { code: string; nom: string } | null;
  indicateurs: IndicateurAfriflow[];
  listes: ListeAfriflow[];
  note?: string;
  /** REAPPRO : demande d'achat AfriGes déjà créée depuis cette occurrence AfriFlow. */
  demandeAchat?: { reference: string; statut: string } | null;
};

const JOUR_MS = 86_400_000;
const LISTE_MAX = 10;
/** Listes de travail (clients à relancer ou à visiter) : la liste complète, dans une limite raisonnable. */
const LISTE_LONGUE = 300;
/** Marqueur des demandes d'achat créées depuis AfriFlow (notes de la DAI), une par occurrence. */
export const marqueurOccurrence = (occurrence: string) => `[AfriFlow:${occurrence}]`;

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

type Filtre = { du: Date; au: Date; pdv: { id: number; code: string; nom: string } | null; occurrence?: string | null };

async function caisse({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const surPdv = pdv ? { pointDeVenteId: pdv.id } : {};
  const [clotures, encaissements, decaissements, sessionsOuvertes] = await Promise.all([
    prisma.clotureCaisse.findMany({
      where: { date: { gte: du, lte: au }, ...surPdv },
      select: {
        id: true,
        date: true,
        caissierNom: true,
        totalVentes: true,
        montantTotal: true,
        fondsCaisse: true,
        totalEncaissementsAutres: true,
        totalTransferts: true,
        notes: true,
        createdAt: true,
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
        // Le « journal de clôture » : AfriGes imprime son rapport au moment de clôturer sans le
        // conserver ; chaque clôture est ici détaillée et AfriFlow la garde dans la soumission.
        titre: "Journal des clôtures",
        vide: "Aucune clôture de caisse sur la période.",
        total: clotures.length,
        conserver: true,
        elements: clotures.slice(0, LISTE_LONGUE).map((c) => {
          const ecart = c.ecart == null ? null : n(c.ecart);
          // `date` = la journée clôturée (minuit) ; `createdAt` = le moment réel de la clôture.
          const jour = dateFr(c.date);
          const clotureLe = dateFr(c.createdAt);
          const heure = c.createdAt.toLocaleTimeString("fr-FR", { timeZone: "Africa/Lome", hour: "2-digit", minute: "2-digit" });
          const tardive = clotureLe !== jour;
          return {
            libelle: `CLO-${c.id} · journée du ${jour} — ${c.caissierNom.replace(/\s+/g, " ").trim()}${lieu(c)}`,
            detail: [
              tardive ? `clôturée le ${clotureLe} à ${heure} (après la journée)` : `clôturée à ${heure}`,
              `fonds ${fcfa(n(c.fondsCaisse))}`,
              `ventes ${fcfa(n(c.montantTotal))} (${c.totalVentes})`,
              `autres encaissements ${fcfa(n(c.totalEncaissementsAutres))}`,
              `décaissements ${fcfa(n(c.totalDecaissements))}`,
              `transferts ${fcfa(n(c.totalTransferts))}`,
              `théorique ${fcfa(n(c.soldeTheorique))}`,
              c.soldeReel == null ? "non compté" : `compté ${fcfa(n(c.soldeReel))}`,
              ecart == null ? null : `écart ${ecart > 0 ? "+" : ""}${fcfa(ecart)}`,
              c.notes ? `notes : ${c.notes}` : null,
            ]
              .filter(Boolean)
              .join(" · "),
            alerte: c.soldeReel == null || (ecart != null && ecart !== 0) || tardive,
          };
        }),
      },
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
    note: "Journal des clôtures de caisse d'AfriGes (une ligne par clôture, référence CLO-n°), gardé dans la soumission de l'activité. Le rapprochement se fait dans AfriFlow ; aucune écriture n'est créée dans AfriGes.",
  };
}

async function ventes({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const where: Prisma.VenteDirecteWhereInput = {
    createdAt: { gte: du, lte: au },
    statut: { in: STATUTS_VENTE_VALIDEE },
    ...(pdv ? { pointDeVenteId: pdv.id } : {}),
  };
  // Catégories de clientèle (segment AfriGes, libellés de lib/analyticsMarketing.ts) ;
  // une vente sans client enregistré est une vente à un client de passage.
  const parCategorie = (filtre: Prisma.VenteDirecteWhereInput) =>
    prisma.venteDirecte.aggregate({ where: { ...where, ...filtre }, _sum: { montantTotal: true }, _count: { _all: true } });
  const [total, clientsEnregistres, parMode, parPdv, annulees, web, catRia, catOrdinaire, catPassage] = await Promise.all([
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
    parCategorie({ client: { segment: "RIA" } }),
    parCategorie({ client: { segment: "ORDINAIRE" } }),
    parCategorie({ clientId: null }),
  ]);
  const nombre = total._count._all;
  const categories = [
    { cle: "ria", label: "Communauté RIA", agg: catRia },
    { cle: "ordinaire", label: "Clients ordinaires enregistrés", agg: catOrdinaire },
    { cle: "passage", label: "Clients de passage (non enregistrés)", agg: catPassage },
  ].map((c) => ({ ...c, montant: n(c.agg._sum.montantTotal), ventes: c.agg._count._all }));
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
      ...categories.map((c) => ({ cle: `ca_${c.cle}`, label: `Chiffre d'affaires — ${c.label}`, valeur: c.montant, unite: "FCFA" as const })),
      { cle: "part_ria", label: "Part du chiffre d'affaires réalisée avec la communauté RIA", valeur: ca ? Math.round((categories[0].montant / ca) * 100) : 0, unite: "%" },
      { cle: "ventes_annulees", label: "Ventes annulées", valeur: annulees, unite: "nombre", alerte: annulees > 0 },
      { cle: "commandes_en_ligne", label: "Commandes boutique en ligne", valeur: web._count._all, unite: "nombre" },
      { cle: "montant_en_ligne", label: "Montant boutique en ligne", valeur: n(web._sum.totalTTC), unite: "FCFA" },
    ],
    listes: [
      {
        titre: "Par catégorie de clientèle",
        vide: "Aucune vente sur la période.",
        elements: categories
          .filter((c) => c.ventes > 0)
          .sort((a, b) => b.montant - a.montant)
          .map((c) => ({
            libelle: c.label,
            detail: `${fcfa(c.montant)} · ${c.ventes} vente(s) · panier moyen ${fcfa(c.montant / c.ventes)} · ${ca ? Math.round((c.montant / ca) * 100) : 0} % du chiffre d'affaires`,
          })),
      },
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
    note: "Ventes directes réalisées (comptant et crédit) et commandes de la boutique en ligne enregistrées dans AfriGes. Catégorie de clientèle : segment du client dans AfriGes (communauté RIA ou ordinaire) ; une vente sans client enregistré est comptée comme client de passage.",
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

const CREDIT_CLIENT = {
  id: true,
  reference: true,
  pointDeVenteId: true,
  client: { select: { nom: true, prenom: true, telephone: true, quartier: true } },
} satisfies Prisma.CreditClientSelect;

/** « · téléphone · quartier (· point de vente) » pour les listes de recouvrement. */
function contactClient(c: { client: { telephone: string; quartier: string | null }; pointDeVenteId: number | null }, nomsPdv: Map<number, string> | null) {
  const pdv = nomsPdv && c.pointDeVenteId ? nomsPdv.get(c.pointDeVenteId) : null;
  return [c.client.telephone, c.client.quartier, pdv].filter(Boolean).map((x) => ` · ${x}`).join("");
}

async function credit({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const surCredit = pdv ? { pointDeVenteId: pdv.id } : {};
  const enCours = { statut: { in: ["ACTIF", "EN_RETARD"] as ("ACTIF" | "EN_RETARD")[] }, ...surCredit };
  // Une échéance du jour n'est pas en retard avant la fin de la journée (Lomé = UTC).
  const debutJourAu = new Date(Date.UTC(au.getUTCFullYear(), au.getUTCMonth(), au.getUTCDate()));
  const finJourAu = new Date(debutJourAu.getTime() + JOUR_MS);
  const [encours, echeances, duJour, rembourse, aConfirmer, nouveaux, collectes] = await Promise.all([
    prisma.creditClient.aggregate({ where: enCours, _sum: { soldeRestant: true }, _count: { _all: true } }),
    prisma.echeanceCredit.findMany({
      where: { dateEcheance: { lt: debutJourAu }, statut: { in: ["EN_ATTENTE", "PARTIEL", "EN_RETARD"] }, credit: enCours },
      select: { dateEcheance: true, montantDu: true, montantPaye: true, credit: { select: CREDIT_CLIENT } },
      take: 20000,
    }),
    // Échéances du jour à collecter (préparation des tournées).
    prisma.echeanceCredit.findMany({
      where: { dateEcheance: { gte: debutJourAu, lt: finJourAu }, statut: { in: ["EN_ATTENTE", "PARTIEL", "EN_RETARD"] }, credit: enCours },
      select: { montantDu: true, montantPaye: true, credit: { select: CREDIT_CLIENT } },
      take: 5000,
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

  // Sans filtre de point de vente, chaque client est suivi du nom de son point de vente.
  const nomsPdv = pdv
    ? null
    : new Map((await prisma.pointDeVente.findMany({ select: { id: true, nom: true } })).map((p) => [p.id, p.nom]));
  // Retards regroupés par crédit : reste dû et ancienneté de la plus vieille échéance impayée.
  const parCredit = new Map<number, { reference: string; client: string; contact: string; reste: number; plusAncienne: Date; nb: number }>();
  for (const e of echeances) {
    const reste = n(e.montantDu) - n(e.montantPaye);
    if (reste <= 0) continue;
    const c = parCredit.get(e.credit.id) ?? { reference: e.credit.reference, client: nomClient(e.credit.client), contact: contactClient(e.credit, nomsPdv), reste: 0, plusAncienne: e.dateEcheance, nb: 0 };
    c.reste += reste;
    c.nb += 1;
    if (e.dateEcheance < c.plusAncienne) c.plusAncienne = e.dateEcheance;
    parCredit.set(e.credit.id, c);
  }
  const retards = [...parCredit.values()].sort((a, b) => b.reste - a.reste);
  const montantRetard = retards.reduce((s, r) => s + r.reste, 0);
  const aCollecter = duJour
    .map((e) => ({ e, reste: n(e.montantDu) - n(e.montantPaye) }))
    .filter((x) => x.reste > 0)
    .sort((a, b) => nomClient(a.e.credit.client).localeCompare(nomClient(b.e.credit.client), "fr"));
  const montantJour = aCollecter.reduce((s, x) => s + x.reste, 0);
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
      { cle: "echeances_du_jour", label: "Échéances du jour à collecter", valeur: aCollecter.length, unite: "nombre" },
      { cle: "montant_du_jour", label: "Montant à collecter aujourd'hui", valeur: montantJour, unite: "FCFA" },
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
        titre: "Clients en retard",
        vide: "Aucune échéance en retard.",
        total: retards.length,
        elements: retards.slice(0, LISTE_LONGUE).map((r) => ({
          libelle: `${r.client}${r.contact} — ${r.reference}`,
          detail: `${fcfa(r.reste)} en retard sur ${r.nb} échéance(s), la plus ancienne depuis ${joursRetard(r.plusAncienne)} j`,
          alerte: true,
        })),
      },
      {
        titre: "À collecter aujourd'hui",
        vide: "Aucune échéance à collecter aujourd'hui.",
        total: aCollecter.length,
        elements: aCollecter.slice(0, LISTE_LONGUE).map(({ e, reste }) => {
          const retard = parCredit.get(e.credit.id);
          return {
            libelle: `${nomClient(e.credit.client)}${contactClient(e.credit, nomsPdv)} — ${e.credit.reference}`,
            detail: `${fcfa(reste)} dus aujourd'hui${retard ? ` + ${fcfa(retard.reste)} en retard` : ""}`,
            alerte: !!retard,
          };
        }),
      },
    ],
    note: "Créances, échéances, remboursements confirmés et tournées de collecte enregistrés dans AfriGes. Listes classées : retards du plus gros montant au plus petit, collectes du jour par nom de client.",
  };
}

async function livraisons({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const surPdv = pdv ? { pointDeVenteId: pdv.id } : {};
  const enCours = ["SOUMISE", "EN_VALIDATION", "VALIDEE", "EN_PREPARATION"] as const;
  const [parStatut, ouvertes, livrees, arretsProblemes, tournees] = await Promise.all([
    prisma.commandeClient.groupBy({ by: ["statut"], where: { statut: { in: [...enCours] }, ...surPdv }, _count: { _all: true }, _sum: { totalTTC: true } }),
    prisma.commandeClient.findMany({
      where: { statut: { in: ["VALIDEE", "EN_PREPARATION"] }, ...surPdv },
      select: {
        reference: true,
        statut: true,
        dateLivraisonSouhaitee: true,
        createdAt: true,
        lieuLivraison: true,
        totalTTC: true,
        client: { select: { nom: true, prenom: true, telephone: true } },
        pointDeVente: { select: { nom: true } },
      },
      orderBy: [{ dateLivraisonSouhaitee: "asc" }, { createdAt: "asc" }],
      take: 500,
    }),
    // AfriGes ne date pas la livraison elle-même : dernière mise à jour d'une commande livrée.
    prisma.commandeClient.aggregate({ where: { statut: { in: ["LIVREE", "CLOTUREE"] }, updatedAt: { gte: du, lte: au }, ...surPdv }, _count: { _all: true }, _sum: { totalTTC: true } }),
    prisma.tourneeArret.findMany({
      where: { statut: { in: ["NON_EFFECTUE", "INCIDENT"] }, tournee: { dateTournee: { gte: du, lte: au }, ...surPdv } },
      select: { statut: true, clientNom: true, clientTelephone: true, motifNonEffectue: true, incidentDescription: true, tournee: { select: { reference: true, dateTournee: true } } },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
    prisma.tourneeLivraison.groupBy({ by: ["statut"], where: { dateTournee: { gte: du, lte: au }, ...surPdv }, _count: { _all: true } }),
  ]);
  const nb = (statut: string) => parStatut.find((p) => p.statut === statut)?._count._all ?? 0;
  const enRetard = ouvertes.filter((c) => c.dateLivraisonSouhaitee && c.dateLivraisonSouhaitee < au);
  const tournee = (statut: string) => tournees.find((t) => t.statut === statut)?._count._all ?? 0;
  const lieu = (p: { nom: string }) => (pdv ? "" : ` · ${p.nom}`);
  const ligneCommande = (c: (typeof ouvertes)[number]) => ({
    libelle: `${c.reference} — ${nomClient(c.client)} · ${c.client.telephone}${lieu(c.pointDeVente)}`,
    detail: `${fcfa(n(c.totalTTC))}${c.lieuLivraison ? ` · ${c.lieuLivraison}` : ""}${c.dateLivraisonSouhaitee ? ` · souhaitée le ${dateFr(c.dateLivraisonSouhaitee)}` : ""}`,
    alerte: !!c.dateLivraisonSouhaitee && c.dateLivraisonSouhaitee < au,
  });
  const aPreparer = ouvertes.filter((c) => c.statut === "VALIDEE");
  const enPreparation = ouvertes.filter((c) => c.statut === "EN_PREPARATION");

  return {
    source: "LIVRAISONS",
    titre: "Livraisons (AfriGes)",
    indicateurs: [
      { cle: "a_valider", label: "Commandes à valider", valeur: nb("SOUMISE") + nb("EN_VALIDATION"), unite: "nombre" },
      { cle: "a_preparer", label: "Commandes à préparer", valeur: nb("VALIDEE"), unite: "nombre" },
      { cle: "en_preparation", label: "Commandes en préparation", valeur: nb("EN_PREPARATION"), unite: "nombre" },
      { cle: "en_retard", label: "Livraisons en retard (date souhaitée dépassée)", valeur: enRetard.length, unite: "nombre", alerte: enRetard.length > 0 },
      { cle: "livrees", label: "Commandes livrées sur la période", valeur: livrees._count._all, unite: "nombre" },
      { cle: "montant_livre", label: "Montant livré sur la période", valeur: n(livrees._sum.totalTTC), unite: "FCFA" },
      { cle: "tournees", label: "Tournées de livraison", valeur: tournees.reduce((s, t) => s + t._count._all, 0), unite: "nombre" },
      { cle: "tournees_en_cours", label: "Tournées en cours", valeur: tournee("EN_COURS"), unite: "nombre" },
      { cle: "anomalies", label: "Livraisons en anomalie (non effectuées, incidents)", valeur: arretsProblemes.length, unite: "nombre", alerte: arretsProblemes.length > 0 },
    ],
    listes: [
      {
        titre: "Livraisons en anomalie",
        vide: "Aucune anomalie de livraison sur la période.",
        total: arretsProblemes.length,
        elements: arretsProblemes.map((a) => ({
          libelle: `${a.clientNom}${a.clientTelephone ? ` · ${a.clientTelephone}` : ""} — ${a.tournee.reference}`,
          detail: `${a.statut === "INCIDENT" ? "incident" : "non effectuée"} le ${dateFr(a.tournee.dateTournee)}${a.incidentDescription || a.motifNonEffectue ? ` : ${a.incidentDescription ?? a.motifNonEffectue}` : ""}`,
          alerte: true,
        })),
      },
      { titre: "À préparer", vide: "Aucune commande en attente de préparation.", total: aPreparer.length, elements: aPreparer.slice(0, LISTE_LONGUE).map(ligneCommande) },
      { titre: "En préparation", vide: "Aucune commande en préparation.", total: enPreparation.length, elements: enPreparation.slice(0, LISTE_LONGUE).map(ligneCommande) },
    ],
    note: "Commandes clients (terrain et boutique en ligne) et tournées de livraison d'AfriGes. Une commande livrée est comptée à la date de sa dernière mise à jour, AfriGes ne datant pas la livraison elle-même.",
  };
}

/** Prix retenu pour l'estimatif d'une demande d'achat : le même que la création manuelle d'une DAI. */
async function prixEstimatifs(produitIds: number[]) {
  const produits = await prisma.produit.findMany({ where: { id: { in: produitIds } }, select: { id: true, prixUnitaire: true } });
  return new Map(produits.map((p) => [p.id, n(p.prixUnitaire)]));
}

async function reappro({ pdv, occurrence }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const [besoins, ouvertes, existante] = await Promise.all([
    calculerBesoinsReappro({ pointDeVenteId: pdv?.id ?? null, horizonMois: 1 }),
    prisma.demandeAchatInterne.count({ where: { statut: { in: ["SOUMISE", "EN_VALIDATION", "APPROUVEE"] }, ...(pdv ? { pointDeVenteId: pdv.id } : {}) } }),
    occurrence
      ? prisma.demandeAchatInterne.findFirst({ where: { notes: { contains: marqueurOccurrence(occurrence) } }, select: { reference: true, statut: true } })
      : Promise.resolve(null),
  ]);
  const prix = await prixEstimatifs([...new Set(besoins.data.map((l) => l.produit.id))]);
  const montant = besoins.data.reduce((s, l) => s + l.besoinNet * (prix.get(l.produit.id) ?? 0), 0);
  const lieu = (p: { nom: string }) => (pdv ? "" : ` · ${p.nom}`);

  return {
    source: "REAPPRO",
    titre: "Réapprovisionnement (AfriGes)",
    indicateurs: [
      { cle: "produits_analyses", label: "Produits analysés", valeur: besoins.stats.produitsAAnalyser, unite: "nombre" },
      { cle: "produits_a_commander", label: "Produits à commander", valeur: besoins.stats.produitsABesoin, unite: "nombre", alerte: besoins.stats.produitsABesoin > 0 },
      { cle: "unites_a_commander", label: "Quantité totale proposée", valeur: besoins.stats.besoinTotalUnites, unite: "nombre" },
      { cle: "montant_estimatif", label: "Montant estimatif de la proposition", valeur: montant, unite: "FCFA" },
      { cle: "demandes_ouvertes", label: "Demandes d'achat AfriGes en cours", valeur: ouvertes, unite: "nombre" },
    ],
    listes: [
      {
        titre: "Proposition de demande d'achat",
        vide: "Aucun besoin : les stocks couvrent le mois à venir.",
        total: besoins.data.length,
        elements: besoins.data.slice(0, LISTE_LONGUE).map((l) => ({
          libelle: `${l.produit.nom}${lieu(l.pointDeVente)}`,
          detail: `commander ${l.besoinNet} — en stock ${l.stockDisponible}, en transit ${l.stockEnTransit}, déjà commandé ${l.commandesEnCours}, ventes prévues ${l.previsionVentes}, sécurité ${l.stockSecurite}`,
          alerte: l.stockDisponible <= 0,
        })),
      },
    ],
    note: "Besoin net calculé par AfriGes (MRP, 1 mois) : ventes prévues + stock de sécurité − stock disponible et en transit − commandes en cours. La demande d'achat n'est créée dans AfriGes que sur clic du responsable, en validation, pour le circuit achats d'AfriGes.",
    demandeAchat: existante,
  };
}

/** Mois « AAAA-MM » précédant la date (format DeclarationTVA.periode). */
function moisPrecedent(d: Date) {
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  return `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function compta({ du, au }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const COMPTABILISEES = { statut: { in: ["VALIDE", "CLOTURE"] as ("VALIDE" | "CLOTURE")[] } };
  const solde = (prefixe: string) =>
    prisma.ligneEcriture.aggregate({
      where: { compte: { numero: { startsWith: prefixe } }, ecriture: { ...COMPTABILISEES, date: { lte: au } } },
      _sum: { debit: true, credit: true },
    });
  const periodeTva = moisPrecedent(au);
  const [saisies, validees, aValider, brouillonsAnciens, constats, attente, releveNonRapproche, facturesNonRapprochees, resultat, tva, declaration, caisse, banque] =
    await Promise.all([
      prisma.ecritureComptable.count({ where: { createdAt: { gte: du, lte: au } } }),
      prisma.ecritureComptable.count({ where: { dateValidation: { gte: du, lte: au } } }),
      prisma.ecritureComptable.count({ where: { statut: { in: ["BROUILLON", "A_CONTROLER"] } } }),
      prisma.ecritureComptable.count({ where: { statut: { in: ["BROUILLON", "A_CONTROLER"] }, createdAt: { lt: new Date(au.getTime() - 7 * JOUR_MS) } } }),
      executerControles(prisma),
      genererEcrituresAttente(prisma),
      prisma.ligneReleveBancaire.count({ where: { statut: "NON_RAPPROCHE" } }),
      prisma.factureAchat.count({ where: { statutRapprochement: "NON_RAPPROCHEE" } }),
      genererCompteResultat(prisma, du, au),
      prisma.ligneEcriture.findMany({
        where: { isTva: true, ecriture: { statut: "VALIDE", date: { gte: du, lte: au } } },
        select: { debit: true, credit: true, compte: { select: { numero: true } } },
      }),
      prisma.declarationTVA.findUnique({ where: { periode: periodeTva }, select: { statut: true } }),
      solde("57"),
      solde("521"),
    ]);

  // Rapprochement bancaire : états mensuels, lignes de relevé non rapprochées, et
  // écritures de banque (521) de la période qu'aucune ligne de relevé ne couvre.
  const [rapprochements, lignesReleve, lignesReleveTotal, lignesRapprochees, ecrituresBanque] = await Promise.all([
    prisma.rapprochementBancaire.findMany({
      orderBy: { periode: "desc" },
      take: 6,
      select: { periode: true, soldeBancaireReel: true, soldeComptable: true, ecart: true, statut: true, notes: true, user: { select: { nom: true, prenom: true } } },
    }),
    prisma.ligneReleveBancaire.findMany({
      where: { statut: "NON_RAPPROCHE" },
      orderBy: { date: "asc" },
      take: 1000,
      select: { compteNumero: true, date: true, libelle: true, reference: true, debit: true, credit: true },
    }),
    prisma.ligneReleveBancaire.count(),
    prisma.ligneReleveBancaire.findMany({ where: { ligneEcritureId: { not: null } }, select: { ligneEcritureId: true } }),
    prisma.ligneEcriture.findMany({
      where: { compte: { numero: { startsWith: "521" } }, ecriture: { ...COMPTABILISEES, date: { gte: du, lte: au } } },
      select: { id: true, libelle: true, debit: true, credit: true, ecriture: { select: { reference: true, date: true } } },
      orderBy: { ecriture: { date: "asc" } },
      take: 2000,
    }),
  ]);
  const periodeRapprochement = moisPrecedent(au);
  const rapprochementMois = rapprochements.find((r) => r.periode === periodeRapprochement) ?? null;
  const rapprochementsEnCours = rapprochements.filter((r) => r.statut === "EN_COURS").length;
  const dernierRapprochement = rapprochements[0] ?? null;
  const montantReleve = (l: { debit: Prisma.Decimal; credit: Prisma.Decimal }) => n(l.credit) - n(l.debit);
  const montantReleveNonRapproche = lignesReleve.reduce((s, l) => s + Math.abs(montantReleve(l)), 0);
  const idsRapproches = new Set(lignesRapprochees.map((l) => l.ligneEcritureId));
  // Sans aucun relevé importé, toutes les écritures paraîtraient non rapprochées : on ne compte rien.
  const ecrituresNonRapprochees = lignesReleveTotal === 0 ? [] : ecrituresBanque.filter((l) => !idsRapproches.has(l.id));
  const signe = (v: number) => `${v >= 0 ? "entrée" : "sortie"} de ${fcfa(Math.abs(v))}`;

  const bloquants = constats.filter((c) => c.gravite === "BLOQUANT");
  const anomalies = constats.filter((c) => c.gravite === "ANOMALIE");
  const montantAttente = attente.reduce((s, l) => s + Math.abs(l.montant), 0);
  const attenteAncienne = attente.filter((l) => l.delaiJours > 30 || !l.aPiece);
  let tvaCollectee = 0;
  let tvaDeductible = 0;
  for (const l of tva) {
    if (l.compte.numero.startsWith("4431")) tvaCollectee += n(l.credit);
    if (l.compte.numero.startsWith("4432")) tvaDeductible += n(l.debit);
  }
  const soldeDe = (a: { _sum: { debit: Prisma.Decimal | null; credit: Prisma.Decimal | null } }) => n(a._sum.debit) - n(a._sum.credit);
  const soldeCaisse = soldeDe(caisse);
  const soldeBanque = soldeDe(banque);
  const tvaDeclaree = declaration?.statut === "VALIDE";
  const constat = (c: (typeof constats)[number]) => ({
    libelle: c.message,
    detail: [c.montant != null ? fcfa(c.montant) : null, c.date ? dateFr(c.date) : null].filter(Boolean).join(" · ") || undefined,
    alerte: c.gravite === "BLOQUANT",
  });

  return {
    source: "COMPTA",
    titre: "Comptabilité (AfriGes)",
    indicateurs: [
      { cle: "ecritures_saisies", label: "Écritures saisies sur la période", valeur: saisies, unite: "nombre" },
      { cle: "ecritures_validees", label: "Écritures validées sur la période", valeur: validees, unite: "nombre" },
      { cle: "ecritures_a_valider", label: "Écritures en attente de validation", valeur: aValider, unite: "nombre", alerte: aValider > 0 },
      { cle: "ecritures_a_valider_anciennes", label: "Écritures en attente depuis plus de 7 jours", valeur: brouillonsAnciens, unite: "nombre", alerte: brouillonsAnciens > 0 },
      { cle: "controles_bloquants", label: "Erreurs bloquantes (contrôles de cohérence)", valeur: bloquants.length, unite: "nombre", alerte: bloquants.length > 0 },
      { cle: "anomalies", label: "Anomalies signalées par les contrôles", valeur: anomalies.length, unite: "nombre", alerte: anomalies.length > 0 },
      { cle: "compte_attente_lignes", label: "Lignes du compte d'attente (471) à imputer", valeur: attente.length, unite: "nombre", alerte: attente.length > 0 },
      { cle: "compte_attente_montant", label: "Montant du compte d'attente à imputer", valeur: montantAttente, unite: "FCFA", alerte: montantAttente > 0 },
      { cle: "releve_non_rapproche", label: "Lignes de relevé bancaire non rapprochées", valeur: releveNonRapproche, unite: "nombre", alerte: releveNonRapproche > 0 },
      { cle: "releve_non_rapproche_montant", label: "Montant des lignes de relevé non rapprochées", valeur: montantReleveNonRapproche, unite: "FCFA", alerte: montantReleveNonRapproche > 0 },
      { cle: "ecritures_banque_non_rapprochees", label: "Écritures de banque (521) de la période sans ligne de relevé", valeur: ecrituresNonRapprochees.length, unite: "nombre", alerte: ecrituresNonRapprochees.length > 0 },
      { cle: "rapprochements_en_cours", label: "États de rapprochement non validés", valeur: rapprochementsEnCours, unite: "nombre", alerte: rapprochementsEnCours > 0 },
      { cle: "ecart_dernier_rapprochement", label: dernierRapprochement ? `Écart du dernier état de rapprochement (${dernierRapprochement.periode})` : "Écart du dernier état de rapprochement (aucun état)", valeur: dernierRapprochement ? n(dernierRapprochement.ecart) : 0, unite: "FCFA", alerte: !!dernierRapprochement && n(dernierRapprochement.ecart) !== 0 },
      { cle: "factures_non_rapprochees", label: "Factures fournisseurs non rapprochées", valeur: facturesNonRapprochees, unite: "nombre", alerte: facturesNonRapprochees > 0 },
      { cle: "produits", label: "Produits comptabilisés sur la période", valeur: resultat.totalProduits, unite: "FCFA" },
      { cle: "charges", label: "Charges comptabilisées sur la période", valeur: resultat.totalCharges, unite: "FCFA" },
      { cle: "resultat", label: "Résultat de la période", valeur: resultat.resultatNet, unite: "FCFA", alerte: resultat.resultatNet < 0 },
      { cle: "tva_collectee", label: "TVA collectée sur la période", valeur: tvaCollectee, unite: "FCFA" },
      { cle: "tva_deductible", label: "TVA déductible sur la période", valeur: tvaDeductible, unite: "FCFA" },
      { cle: "tva_nette", label: "TVA nette (collectée − déductible)", valeur: tvaCollectee - tvaDeductible, unite: "FCFA" },
      { cle: "solde_caisse_comptable", label: "Solde comptable des caisses (57) en fin de période", valeur: soldeCaisse, unite: "FCFA", alerte: soldeCaisse < 0 },
      { cle: "solde_banque_comptable", label: "Solde comptable des banques (521) en fin de période", valeur: soldeBanque, unite: "FCFA", alerte: soldeBanque < 0 },
    ],
    listes: [
      {
        titre: "Erreurs bloquantes",
        vide: "Aucune erreur bloquante.",
        total: bloquants.length,
        elements: bloquants.slice(0, LISTE_LONGUE).map(constat),
      },
      {
        titre: "Compte d'attente à imputer",
        vide: "Le compte d'attente est soldé.",
        total: attente.length,
        elements: [...attente]
          .sort((a, b) => b.delaiJours - a.delaiJours)
          .slice(0, LISTE_LONGUE)
          .map((l) => ({
            libelle: `${l.reference} — ${l.libelle}`,
            detail: `${fcfa(l.montant)} · ${dateFr(l.date)}, depuis ${l.delaiJours} j · ${l.aPiece ? "pièce jointe" : "sans pièce justificative"}`,
            alerte: attenteAncienne.includes(l),
          })),
      },
      {
        titre: "Anomalies à examiner",
        vide: "Aucune anomalie signalée.",
        total: anomalies.length,
        elements: anomalies.slice(0, LISTE_LONGUE).map(constat),
      },
      {
        titre: "États de rapprochement bancaire",
        vide: "",
        elements: [
          ...(rapprochementMois
            ? []
            : [{ libelle: `Période ${periodeRapprochement}`, detail: "aucun état de rapprochement enregistré", alerte: true }]),
          ...rapprochements.map((r) => ({
            libelle: `Période ${r.periode}`,
            detail: [
              `solde bancaire ${fcfa(n(r.soldeBancaireReel))}`,
              `solde comptable ${fcfa(n(r.soldeComptable))}`,
              `écart ${fcfa(n(r.ecart))}`,
              r.statut === "VALIDE" ? "validé" : "en cours, non validé",
              r.user ? `par ${`${r.user.prenom} ${r.user.nom}`.trim()}` : null,
              r.notes,
            ]
              .filter(Boolean)
              .join(" · "),
            alerte: r.statut !== "VALIDE" || n(r.ecart) !== 0,
          })),
        ],
      },
      {
        titre: "Lignes de relevé non rapprochées",
        vide: lignesReleveTotal === 0 ? "Aucun relevé bancaire importé dans AfriGes." : "Toutes les lignes de relevé sont rapprochées.",
        total: lignesReleve.length,
        elements: lignesReleve.slice(0, LISTE_LONGUE).map((l) => ({
          libelle: `${dateFr(l.date)} — ${l.libelle}${l.reference ? ` (${l.reference})` : ""}`,
          detail: `compte ${l.compteNumero} · ${signe(montantReleve(l))}`,
          alerte: Date.now() - l.date.getTime() > 30 * JOUR_MS,
        })),
      },
      {
        titre: "Écritures de banque sans ligne de relevé",
        vide: lignesReleveTotal === 0 ? "Aucun relevé bancaire importé : rapprochement ligne à ligne impossible." : "Toutes les écritures de banque de la période sont rapprochées.",
        total: ecrituresNonRapprochees.length,
        elements: ecrituresNonRapprochees.slice(0, LISTE_LONGUE).map((l) => ({
          libelle: `${l.ecriture.reference} — ${l.libelle}`,
          detail: `${dateFr(l.ecriture.date)} · ${signe(n(l.debit) - n(l.credit))}`,
        })),
      },
      {
        titre: "Déclaration de TVA",
        vide: "",
        elements: [
          {
            libelle: `Période ${periodeTva}`,
            detail: !declaration ? "non enregistrée" : tvaDeclaree ? "validée" : "en brouillon, non validée",
            alerte: !tvaDeclaree,
          },
        ],
      },
    ],
    note: "Comptabilité générale d'AfriGes, toute l'entreprise : contrôles de cohérence, compte d'attente, rapprochements (états mensuels, lignes de relevé, écritures de banque 521) et TVA. Les écritures en attente et le solde du compte d'attente sont à la date de consultation ; les flux (produits, charges, TVA) sur la période ; les soldes de trésorerie à la fin de la période. Les corrections se font dans AfriGes.",
  };
}

/** Au-delà, une réclamation encore ouverte est signalée comme ancienne. */
const RECLAMATION_DELAI_ALERTE_JOURS = 7;
const LABEL_STATUT_RECLAMATION: Record<string, string> = {
  ENREGISTREE: "enregistrée",
  EN_TRAITEMENT: "en traitement",
  RESOLUE: "résolue",
  CLOTUREE: "clôturée",
  REJETEE: "rejetée",
};

async function reclamations({ du, au, pdv }: Filtre): Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">> {
  const surPdv = pdv ? { pointDeVenteId: pdv.id } : {};
  const OUVERTES = { statut: { in: ["ENREGISTREE", "EN_TRAITEMENT"] as ("ENREGISTREE" | "EN_TRAITEMENT")[] } };
  const [recues, ouvertes, traitees, premieresActions, parType, litiges] = await Promise.all([
    prisma.reclamationClient.count({ where: { createdAt: { gte: du, lte: au }, ...surPdv } }),
    prisma.reclamationClient.findMany({
      where: { ...OUVERTES, ...surPdv },
      select: {
        numero: true,
        type: true,
        objet: true,
        statut: true,
        priorite: true,
        createdAt: true,
        client: { select: { nom: true, prenom: true, telephone: true } },
        pointDeVente: { select: { nom: true } },
        assigneA: { select: { nom: true, prenom: true } },
        actions: { select: { dateAction: true }, orderBy: { dateAction: "desc" }, take: 1 },
        _count: { select: { actions: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 1000,
    }),
    // Traitées sur la période : résolues, clôturées ou rejetées (date de clôture dans la période).
    prisma.reclamationClient.findMany({
      where: { statut: { in: ["RESOLUE", "CLOTUREE", "REJETEE"] }, clotureLe: { gte: du, lte: au }, ...surPdv },
      select: { statut: true, createdAt: true, clotureLe: true },
    }),
    // Délai de prise en charge : première action APRÈS celle qu'AfriGes journalise
    // automatiquement à l'enregistrement (« Réclamation enregistrée »), sur les
    // réclamations reçues sur la période.
    prisma.reclamationClient.findMany({
      where: { createdAt: { gte: du, lte: au }, ...surPdv },
      select: { createdAt: true, actions: { select: { dateAction: true }, orderBy: [{ dateAction: "asc" }, { id: "asc" }], skip: 1, take: 1 } },
    }),
    prisma.reclamationClient.groupBy({ by: ["type"], where: { createdAt: { gte: du, lte: au }, ...surPdv }, _count: { _all: true } }),
    pdv
      ? Promise.resolve(null)
      : prisma.litigeClient.findMany({
          where: { statut: { in: ["OUVERT", "EN_COURS"] } },
          select: { reference: true, motif: true, montantConteste: true, dateOuverture: true, client: { select: { nom: true, prenom: true, telephone: true } } },
          orderBy: { dateOuverture: "asc" },
          take: 500,
        }),
  ]);

  const maintenant = Date.now();
  const age = (d: Date) => Math.floor((maintenant - d.getTime()) / JOUR_MS);
  // Non prise en charge : toujours « enregistrée » et aucune action depuis l'enregistrement
  // (un retour ou un remplacement peut être organisé sans que le statut ait changé).
  const sansSuite = (r: (typeof ouvertes)[number]) => r.statut === "ENREGISTREE" && r._count.actions <= 1;
  const nonPrises = ouvertes.filter(sansSuite);
  const anciennes = ouvertes.filter((r) => age(r.createdAt) > RECLAMATION_DELAI_ALERTE_JOURS);
  const urgentes = ouvertes.filter((r) => r.priorite === "URGENT" || r.priorite === "HAUTE");
  const resolues = traitees.filter((r) => r.statut !== "REJETEE");
  const rejetees = traitees.length - resolues.length;
  const moyenneJours = (ms: number[]) => (ms.length ? Math.round((ms.reduce((a, b) => a + b, 0) / ms.length / JOUR_MS) * 10) / 10 : 0);
  const delaiTraitement = moyenneJours(traitees.filter((r) => r.clotureLe).map((r) => r.clotureLe!.getTime() - r.createdAt.getTime()));
  const delaiPriseEnCharge = moyenneJours(
    premieresActions.filter((r) => r.actions[0]).map((r) => r.actions[0].dateAction.getTime() - r.createdAt.getTime())
  );
  const lieu = (p: { nom: string } | null) => (pdv || !p ? "" : ` · ${p.nom}`);
  const montantLitiges = litiges ? litiges.reduce((s, l) => s + n(l.montantConteste), 0) : 0;

  return {
    source: "RECLAMATIONS",
    titre: "Réclamations clients (AfriGes)",
    indicateurs: [
      { cle: "recues", label: "Réclamations reçues sur la période", valeur: recues, unite: "nombre" },
      { cle: "ouvertes", label: "Réclamations ouvertes", valeur: ouvertes.length, unite: "nombre", alerte: ouvertes.length > 0 },
      { cle: "non_prises_en_charge", label: "Réclamations non prises en charge", valeur: nonPrises.length, unite: "nombre", alerte: nonPrises.length > 0 },
      { cle: "ouvertes_anciennes", label: `Ouvertes depuis plus de ${RECLAMATION_DELAI_ALERTE_JOURS} jours`, valeur: anciennes.length, unite: "nombre", alerte: anciennes.length > 0 },
      { cle: "urgentes", label: "Réclamations urgentes ou prioritaires ouvertes", valeur: urgentes.length, unite: "nombre", alerte: urgentes.length > 0 },
      { cle: "resolues", label: "Réclamations résolues sur la période", valeur: resolues.length, unite: "nombre" },
      { cle: "rejetees", label: "Réclamations rejetées sur la période", valeur: rejetees, unite: "nombre" },
      { cle: "delai_prise_en_charge", label: "Délai moyen de prise en charge (jours)", valeur: delaiPriseEnCharge, unite: "nombre" },
      { cle: "delai_traitement", label: "Délai moyen de traitement (jours)", valeur: delaiTraitement, unite: "nombre", alerte: delaiTraitement > RECLAMATION_DELAI_ALERTE_JOURS },
      ...(litiges
        ? [
            { cle: "litiges_ouverts", label: "Litiges clients ouverts", valeur: litiges.length, unite: "nombre" as const, alerte: litiges.length > 0 },
            { cle: "litiges_montant", label: "Montant contesté des litiges ouverts", valeur: montantLitiges, unite: "FCFA" as const, alerte: montantLitiges > 0 },
          ]
        : []),
    ],
    listes: [
      {
        titre: "Réclamations ouvertes",
        vide: "Aucune réclamation ouverte.",
        total: ouvertes.length,
        elements: ouvertes.slice(0, LISTE_LONGUE).map((r) => {
          const jours = age(r.createdAt);
          // La première action est celle de l'enregistrement : au-delà, il y a eu un suivi.
          const derniere = r._count.actions > 1 ? r.actions[0]?.dateAction : null;
          return {
            libelle: `${r.numero} — ${nomClient(r.client)} · ${r.client.telephone}${lieu(r.pointDeVente)}`,
            detail: [
              `${LABEL_TYPE_RECLAMATION[r.type]} : ${r.objet}`,
              `${LABEL_STATUT_RECLAMATION[r.statut]}${sansSuite(r) ? ", non prise en charge" : ""} depuis le ${dateFr(r.createdAt)} (${jours} j)`,
              r.assigneA ? `suivie par ${`${r.assigneA.prenom ?? ""} ${r.assigneA.nom}`.trim()}` : "non assignée",
              derniere ? `dernière action le ${dateFr(derniere)}` : "aucune action depuis l'enregistrement",
              r.priorite === "URGENT" ? "urgente" : r.priorite === "HAUTE" ? "prioritaire" : null,
            ]
              .filter(Boolean)
              .join(" · "),
            alerte: sansSuite(r) || jours > RECLAMATION_DELAI_ALERTE_JOURS || r.priorite === "URGENT",
          };
        }),
      },
      {
        titre: "Reçues sur la période, par type",
        vide: "Aucune réclamation reçue sur la période.",
        elements: [...parType]
          .sort((a, b) => b._count._all - a._count._all)
          .map((t) => ({ libelle: LABEL_TYPE_RECLAMATION[t.type], detail: `${t._count._all} réclamation${t._count._all > 1 ? "s" : ""}` })),
      },
      ...(litiges
        ? [
            {
              titre: "Litiges clients ouverts",
              vide: "Aucun litige client ouvert.",
              total: litiges.length,
              elements: litiges.slice(0, LISTE_LONGUE).map((l) => ({
                libelle: `${l.reference} — ${nomClient(l.client)} · ${l.client.telephone}`,
                detail: `${l.motif}${l.montantConteste != null ? ` · ${fcfa(n(l.montantConteste))} contestés` : ""} · ouvert le ${dateFr(l.dateOuverture)} (${age(l.dateOuverture)} j)`,
                alerte: age(l.dateOuverture) > RECLAMATION_DELAI_ALERTE_JOURS,
              })),
            },
          ]
        : []),
    ],
    note: `Réclamations clients enregistrées dans AfriGes. Les dossiers ouverts sont à la date de consultation ; reçues, résolues, rejetées et délais sur la période. Prise en charge = première action enregistrée après l'enregistrement du dossier ; traitement = jusqu'à la clôture. Signalé au-delà de ${RECLAMATION_DELAI_ALERTE_JOURS} jours.${pdv ? " Les litiges clients, non rattachés à un point de vente, ne sont affichés que pour toute l'entreprise." : ""} Le traitement se fait dans AfriGes.`,
  };
}

export class AucunBesoin extends Error {}
export class DemandeurInconnu extends Error {}

/**
 * Crée dans AfriGes la demande d'achat interne proposée par le MRP, à la demande explicite d'un
 * responsable AfriFlow. Toujours EN_VALIDATION (visa du circuit achats d'AfriGes, même sous le
 * seuil), une seule par occurrence AfriFlow (rejouer renvoie la demande existante).
 */
export async function creerDemandeAchatAfriflow(params: {
  occurrence: string;
  libelleActivite: string;
  demandeurEmail: string;
  codePdv: string | null;
}): Promise<{ reference: string; statut: string; creee: boolean; lignes: number; montantEstimatif: number }> {
  const marqueur = marqueurOccurrence(params.occurrence);
  const deja = await prisma.demandeAchatInterne.findFirst({ where: { notes: { contains: marqueur } }, select: { reference: true, statut: true, montantEstimatif: true, _count: { select: { lignes: true } } } });
  if (deja) return { reference: deja.reference, statut: deja.statut, creee: false, lignes: deja._count.lignes, montantEstimatif: n(deja.montantEstimatif) };

  const demandeur = await prisma.user.findFirst({ where: { email: { equals: params.demandeurEmail.trim(), mode: "insensitive" } }, select: { id: true, nom: true, prenom: true } });
  if (!demandeur) throw new DemandeurInconnu(params.demandeurEmail);
  let pdv: { id: number } | null = null;
  if (params.codePdv) {
    pdv = await prisma.pointDeVente.findUnique({ where: { code: params.codePdv }, select: { id: true } });
    if (!pdv) throw new PointDeVenteInconnu(params.codePdv);
  }

  const besoins = await calculerBesoinsReappro({ pointDeVenteId: pdv?.id ?? null, horizonMois: 1 });
  // Vue toute l'entreprise : une ligne par produit (besoins des points de vente additionnés).
  const parProduit = new Map<number, { quantite: number; details: string[] }>();
  for (const l of besoins.data) {
    const p = parProduit.get(l.produit.id) ?? { quantite: 0, details: [] };
    p.quantite += l.besoinNet;
    p.details.push(`${l.pointDeVente.nom} : ${l.besoinNet}`);
    parProduit.set(l.produit.id, p);
  }
  if (parProduit.size === 0) throw new AucunBesoin();
  const prix = await prixEstimatifs([...parProduit.keys()]);
  const montantEstimatif = [...parProduit.entries()].reduce((s, [id, p]) => s + p.quantite * (prix.get(id) ?? 0), 0);

  for (let attempt = 0; attempt < 6; attempt++) {
    const count = await prisma.demandeAchatInterne.count();
    const reference = `DAI-TG-${new Date().getFullYear()}-${String(count + 1 + attempt).padStart(6, "0")}`;
    try {
      const d = await prisma.$transaction(async (tx) => {
        const created = await tx.demandeAchatInterne.create({
          data: {
            reference,
            statut: "EN_VALIDATION",
            demandeurId: demandeur.id,
            pointDeVenteId: pdv?.id ?? null,
            motif: `Réapprovisionnement proposé par le MRP — activité AfriFlow « ${params.libelleActivite} »`,
            notes: `Créée depuis AfriFlow à la demande de ${demandeur.prenom} ${demandeur.nom}. ${marqueur}`,
            montantEstimatif,
            lignes: {
              create: [...parProduit.entries()].map(([produitId, p]) => ({
                produitId,
                quantite: p.quantite,
                justification: `Besoin net MRP (1 mois)${pdv ? "" : ` — ${p.details.join(", ")}`}`,
              })),
            },
          },
          select: { id: true, reference: true, statut: true },
        });
        await auditLog(tx, demandeur.id, "DAI_CREEE", "DemandeAchatInterne", created.id);
        await notifyRoles(tx, ["RESPONSABLE_POINT_DE_VENTE", "CHEF_AGENCE"], {
          titre: `Demande d'achat en attente de visa (${reference})`,
          message: `${demandeur.prenom} ${demandeur.nom} a soumis depuis AfriFlow une demande d'achat de réapprovisionnement de ${montantEstimatif.toLocaleString("fr-FR")} FCFA (estimatif) — visa requis.`,
          priorite: PrioriteNotification.HAUTE,
          actionUrl: `/dashboard/user/logistiquesApprovisionnements/demandes-achat?detail=${created.id}`,
        });
        return created;
      });
      return { reference: d.reference, statut: d.statut, creee: true, lignes: parProduit.size, montantEstimatif };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("Impossible de générer une référence unique");
}

const CALCULS: Record<SourceAfriflow, (f: Filtre) => Promise<Omit<DonneesAfriflow, "du" | "au" | "pointDeVente">>> = {
  CAISSE: caisse,
  VENTES: ventes,
  STOCK: stock,
  CREDIT: credit,
  LIVRAISONS: livraisons,
  REAPPRO: reappro,
  COMPTA: compta,
  RECLAMATIONS: reclamations,
};

export class PointDeVenteInconnu extends Error {}

/** Données d'une source pour [du, au], filtrées sur un point de vente (code) si fourni. */
export async function donneesAfriflow(source: SourceAfriflow, du: Date, au: Date, codePdv?: string | null, occurrence?: string | null): Promise<DonneesAfriflow> {
  let pdv: Filtre["pdv"] = null;
  // La comptabilité générale n'est pas tenue par point de vente : filtre ignoré.
  if (codePdv && source !== "COMPTA") {
    pdv = await prisma.pointDeVente.findUnique({ where: { code: codePdv }, select: { id: true, code: true, nom: true } });
    if (!pdv) throw new PointDeVenteInconnu(codePdv);
  }
  const donnees = await CALCULS[source]({ du, au, pdv, occurrence });
  return {
    ...donnees,
    du: du.toISOString(),
    au: au.toISOString(),
    pointDeVente: pdv ? { code: pdv.code, nom: pdv.nom } : null,
    indicateurs: donnees.indicateurs.map((i) => ({ ...i, valeur: Math.round(i.valeur * 100) / 100 })),
  };
}

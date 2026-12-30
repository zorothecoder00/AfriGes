import { prisma } from "@/lib/prisma";
import { bornerDebut, debutDonneesVisibles } from "@/lib/exerciceMasque";
import { MemberStatus } from "@prisma/client";

// Statuts de vente directe à ne pas compter comme activité réelle.
const VENTE_EXCLUES = ["ANNULEE", "BROUILLON"] as const;

// ─── Dashboard Décisionnel (Module 8) ────────────────────────────────────────

/** Cash réellement encaissé sur [start, end] : packs payés + remboursements confirmés + ventes (net). */
async function cashEncaisseEntre(start: Date, end: Date): Promise<number> {
  const [versements, remboursements, ventes] = await Promise.all([
    prisma.versementPack.aggregate({
      where: { statut: "PAYE", datePaiement: { gte: start, lte: end } },
      _sum: { montant: true },
    }),
    prisma.remboursementCredit.aggregate({
      where: { statut: "CONFIRME", dateRemboursement: { gte: start, lte: end } },
      _sum: { montant: true },
    }),
    prisma.venteDirecte.aggregate({
      where: { createdAt: { gte: start, lte: end }, statut: { notIn: [...VENTE_EXCLUES] } },
      _sum: { montantPaye: true, monnaieRendue: true },
    }),
  ]);
  const ventesNet = Number(ventes._sum.montantPaye ?? 0) - Number(ventes._sum.monnaieRendue ?? 0);
  return Number(versements._sum.montant ?? 0) + Number(remboursements._sum.montant ?? 0) + Math.max(0, ventesNet);
}

/** Classement des agents terrain (top 5 des encaissements depuis `since30`). */
async function classementAgents(since30: Date) {
  // Sources au niveau enregistrement (chacune porte l'id de l'agent) :
  //   versements packs (encaisseParId) + remboursements crédits (enregistreParId)
  //   + ventes directes (vendeurId).
  // NB : le modèle CollecteJournaliere n'est PLUS utilisé ici — son montantCollecte
  // ne fait que ré-agréger ces mêmes versements/remboursements (double comptage).

  const agentTerrainRecords = await prisma.gestionnaire.findMany({
    where: { role: "AGENT_TERRAIN", actif: true },
    select: { memberId: true },
  });
  const agentTerrainIds = agentTerrainRecords.map((g) => g.memberId);

  const [versementsParAgent, remboursementsParAgent, ventesParAgent] =
    agentTerrainIds.length > 0
      ? await Promise.all([
          prisma.versementPack.groupBy({
            by: ["encaisseParId"],
            where: { encaisseParId: { in: agentTerrainIds }, datePaiement: { gte: since30 }, statut: "PAYE" },
            _sum: { montant: true },
          }),
          prisma.remboursementCredit.groupBy({
            by: ["enregistreParId"],
            where: { enregistreParId: { in: agentTerrainIds }, dateRemboursement: { gte: since30 } },
            _sum: { montant: true },
          }),
          prisma.venteDirecte.groupBy({
            by: ["vendeurId"],
            where: { vendeurId: { in: agentTerrainIds }, createdAt: { gte: since30 }, statut: { notIn: [...VENTE_EXCLUES] } },
            _sum: { montantTotal: true },
          }),
        ])
      : [[], [], []];

  const totauxParAgent = new Map<number, number>();
  for (const v of versementsParAgent) {
    if (v.encaisseParId === null) continue;
    totauxParAgent.set(v.encaisseParId, (totauxParAgent.get(v.encaisseParId) ?? 0) + Number(v._sum.montant ?? 0));
  }
  for (const r of remboursementsParAgent) {
    if (r.enregistreParId === null) continue;
    totauxParAgent.set(r.enregistreParId, (totauxParAgent.get(r.enregistreParId) ?? 0) + Number(r._sum.montant ?? 0));
  }
  for (const v of ventesParAgent) {
    if (v.vendeurId === null) continue;
    totauxParAgent.set(v.vendeurId, (totauxParAgent.get(v.vendeurId) ?? 0) + Number(v._sum.montantTotal ?? 0));
  }

  const top5 = [...totauxParAgent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const top5Ids = top5.map(([id]) => id);
  const agentUsers = top5Ids.length > 0
    ? await prisma.user.findMany({ where: { id: { in: top5Ids } }, select: { id: true, nom: true, prenom: true } })
    : [];
  const userMap = Object.fromEntries(agentUsers.map((u) => [u.id, u]));

  return top5.map(([agentId, montantCollecte], idx) => ({
    rank: idx + 1,
    agentId,
    nom: userMap[agentId]
      ? `${userMap[agentId].prenom ?? ""} ${userMap[agentId].nom ?? ""}`.trim()
      : `Agent #${agentId}`,
    montantCollecte,
  }));
}

export async function getDashboardDecisionnel() {
  const now = new Date();
  const borne = await debutDonneesVisibles();

  // Bornes "aujourd'hui" — calculées en UTC explicite (indépendant du fuseau
  // d'exécution du serveur), pour matcher exactement les dates de type "date
  // seule" (ex. "2026-07-28") que JS interprète toujours comme minuit UTC.
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
  const todayEnd   = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
  // Bornes "hier" (UTC) — le décisionnel affiche le collecté de la veille (journée close)
  const hierStart  = new Date(todayStart.getTime() - 86_400_000);
  const hierEnd    = new Date(todayStart.getTime() - 1);

  // Bornes "30 derniers jours" pour classement agents
  const il30j = new Date(now);
  il30j.setDate(il30j.getDate() - 30);
  const since30 = bornerDebut(il30j, borne);

  // ── 8.1 KPIs créances ───────────────────────────────────────────────────

  const [
    clientsDebiteurs,
    creancesAgg,
    retardsCritiques,
    versementsJourAgg,
    remboursementsJourAgg,
    ventesJourAgg,
    creditsAgg,
    pertesAgg,
    creancesARisque,
    cashAttenduAgg,
    encoursRIAAgg,
    montantCollecteHier,
    agentsPerformants,
  ] = await Promise.all([
    // Clients avec au moins un crédit actif (solde > 0)
    prisma.client.count({
      where: {
        creditsClients: {
          some: { statut: { in: ["ACTIF", "EN_RETARD"] }, soldeRestant: { gt: 0 } },
        },
      },
    }),

    // Créances totales = somme des soldes restants actifs/en retard
    prisma.creditClient.aggregate({
      where: { statut: { in: ["ACTIF", "EN_RETARD"] } },
      _sum: { soldeRestant: true },
    }),

    // Retards critiques = nombre de crédits EN_RETARD
    prisma.creditClient.count({ where: { statut: "EN_RETARD" } }),

    // Cash du jour — versements packs réellement payés (exclut EN_ATTENTE/ANNULE/EN_RETARD)
    prisma.versementPack.aggregate({
      where: { statut: "PAYE", datePaiement: { gte: todayStart, lte: todayEnd } },
      _sum: { montant: true },
    }),

    // Cash du jour — remboursements crédits confirmés par le caissier uniquement
    // (EN_ATTENTE_CAISSIER = pas encore réellement encaissé, REJETE = annulé)
    prisma.remboursementCredit.aggregate({
      where: { statut: "CONFIRME", dateRemboursement: { gte: todayStart, lte: todayEnd } },
      _sum: { montant: true },
    }),

    // Cash du jour — ventes directes (cash net encaissé = payé − monnaie rendue)
    prisma.venteDirecte.aggregate({
      where: { createdAt: { gte: todayStart, lte: todayEnd }, statut: { notIn: [...VENTE_EXCLUES] } },
      _sum: { montantPaye: true, monnaieRendue: true },
    }),

    // Taux remboursement global (les crédits soldés lors d'un exercice masqué n'y comptent plus)
    prisma.creditClient.aggregate({
      where: borne
        ? {
            OR: [
              { statut: { in: ["ACTIF", "EN_RETARD"] } },
              { statut: "SOLDE", remboursements: { some: { dateRemboursement: { gte: borne } } } },
            ],
          }
        : { statut: { in: ["ACTIF", "EN_RETARD", "SOLDE"] } },
      _sum: { montantTotal: true, montantRembourse: true },
    }),

    // Pertes potentielles = soldes des crédits EN_RETARD avec clients à risque élevé/critique
    prisma.creditClient.aggregate({
      where: {
        statut: "EN_RETARD",
        client: { niveauRisque: { in: ["ELEVE", "CRITIQUE"] } },
      },
      _sum: { soldeRestant: true },
    }),

    // Créances à risque = nombre de crédits actifs/retard avec client ELEVE/CRITIQUE
    prisma.creditClient.count({
      where: {
        statut: { in: ["ACTIF", "EN_RETARD"] },
        client: { niveauRisque: { in: ["ELEVE", "CRITIQUE"] } },
      },
    }),

    // Cash attendu = objectif de collecte du jour : solde restant dû sur les
    // échéances dont la date tombe précisément aujourd'hui (celles que les
    // agents terrain doivent normalement encaisser aujourd'hui), qu'elles
    // soient non payées ou seulement partiellement réglées.
    prisma.echeanceCredit.aggregate({
      where: {
        statut: { in: ["EN_ATTENTE", "PARTIEL", "EN_RETARD"] },
        dateEcheance: { gte: todayStart, lte: todayEnd },
      },
      _sum: { montantDu: true, montantPaye: true },
    }),

    // Encours financements RIA actifs/en retard (pour l'encours global 8.2 —
    // volontairement exclu des comptes courants : un solde CC est l'argent du
    // client chez nous, pas une créance)
    prisma.operationFinancementRIA.aggregate({
      where: { statut: { in: ["ACTIF", "EN_RETARD"] } },
      _sum: { encours: true },
    }),

    // Collecté hier : même composition que le cash du jour (packs + crédits + ventes)
    cashEncaisseEntre(bornerDebut(hierStart, borne), hierEnd),

    classementAgents(since30),
  ]);

  const ventesCashJour =
    Number(ventesJourAgg._sum.montantPaye ?? 0) - Number(ventesJourAgg._sum.monnaieRendue ?? 0);

  // Cash encaissé du jour = packs + remboursements crédits + ventes directes (cash net).
  const montantCollecteJour =
    Number(versementsJourAgg._sum.montant ?? 0) +
    Number(remboursementsJourAgg._sum.montant ?? 0) +
    Math.max(0, ventesCashJour);

  const totalMontant = Number(creditsAgg._sum.montantTotal ?? 0);
  const totalRembourse = Number(creditsAgg._sum.montantRembourse ?? 0);
  const tauxRemboursement = totalMontant > 0
    ? Math.round((totalRembourse / totalMontant) * 100)
    : 0;

  const creancesCredit = Number(creancesAgg._sum.soldeRestant ?? 0);
  const encoursRIA = Number(encoursRIAAgg._sum.encours ?? 0);

  return {
    // 8.1 — créances clients uniquement (crédits actifs/en retard)
    clientsDebiteurs,
    creancesTotales: creancesCredit,
    retardsCritiques,
    montantCollecteJour,
    montantCollecteHier,
    tauxRemboursement,
    agentsPerformants,
    // 8.2 — encours global = créances clients + financements RIA (les comptes
    // courants ne sont pas inclus : un solde CC est un dépôt du client, pas une créance)
    encoursGlobal: creancesCredit + encoursRIA,
    cashAttendu: Math.max(0, Number(cashAttenduAgg._sum.montantDu ?? 0) - Number(cashAttenduAgg._sum.montantPaye ?? 0)),
    cashCollecte: montantCollecteJour,
    pertesPoentielles: Number(pertesAgg._sum.soldeRestant ?? 0),
    creancesARisque,
  };
}

// ─── Helper ──────────────────────────────────────────────────────────────────

function pctChange(curr: number, prev: number): string {
  if (prev === 0 && curr === 0) return "=";
  if (prev === 0) return "Nouveau";
  const p = ((curr - prev) / prev) * 100;
  return `${p >= 0 ? "+" : ""}${Math.round(p)}%`;
}

function isPositiveChange(curr: number, prev: number): boolean {
  return curr >= prev;
}

const jour = (d: Date) => d.toISOString().split("T")[0];

// ─── Main export ─────────────────────────────────────────────────────────────

export async function getDashboardAdmin(period: number = 30) {
  const now = new Date();

  const borne = await debutDonneesVisibles();

  const debutPeriode = new Date(now);
  debutPeriode.setDate(debutPeriode.getDate() - period);
  const since = bornerDebut(debutPeriode, borne);

  const debutPrecedent = new Date(now);
  debutPrecedent.setDate(debutPrecedent.getDate() - period * 2);
  const prevSince = bornerDebut(debutPrecedent, borne);

  // Toutes les lectures sont indépendantes : un seul aller-retour groupé.
  // ── 1. Compteurs principaux ──────────────────────────────────────────────

  const [
    clientsActifs, packs, souscParPack, creditsEnCoursAgg,
    remboursements, ventes, versementsPacks,
    souscParStatut,
    nouvMembresCurr, nouvMembresPrec, souscCurr, souscPrec,
  ] = await Promise.all([
    prisma.client.count({ where: { etat: MemberStatus.ACTIF } }),
    prisma.pack.findMany({ select: { id: true, type: true } }),
    // Souscriptions actives ventilées par type de pack (Familial, Alimentaire…)
    prisma.souscriptionPack.groupBy({ by: ["packId"], where: { statut: "ACTIF" }, _count: { _all: true } }),
    // Crédits en cours (actifs + en retard) : nombre, montant total octroyé et reste dû
    prisma.creditClient.aggregate({
      where: { statut: { in: ["ACTIF", "EN_RETARD"] } },
      _count: { _all: true },
      _sum: { montantTotal: true, soldeRestant: true },
    }),

    // Séries & encaissements (période courante + précédente)
    prisma.remboursementCredit.findMany({
      where: { dateRemboursement: { gte: prevSince } },
      select: { dateRemboursement: true, montant: true, statut: true },
    }),
    prisma.venteDirecte.findMany({
      where: { createdAt: { gte: prevSince }, statut: { notIn: [...VENTE_EXCLUES] } },
      select: { createdAt: true, montantTotal: true, montantPaye: true, monnaieRendue: true },
    }),
    prisma.versementPack.findMany({
      where: { datePaiement: { gte: prevSince } },
      select: { datePaiement: true, montant: true, statut: true },
    }),

    // Répartition des souscriptions par statut
    prisma.souscriptionPack.groupBy({
      by: ["statut"],
      where: borne ? { OR: [{ statut: "ACTIF" }, { createdAt: { gte: borne } }, { dateCloture: { gte: borne } }] } : {},
      _count: { _all: true },
    }),

    // Comparaisons période actuelle vs précédente
    prisma.client.count({ where: { createdAt: { gte: since } } }),
    prisma.client.count({ where: { createdAt: { gte: prevSince, lt: since } } }),
    prisma.souscriptionPack.count({ where: { createdAt: { gte: since } } }),
    prisma.souscriptionPack.count({ where: { createdAt: { gte: prevSince, lt: since } } }),
  ]);

  const typeParPack = new Map(packs.map((p) => [p.id, p.type]));
  const parType = new Map<string, number>();
  for (const g of souscParPack) {
    const type = typeParPack.get(g.packId);
    if (!type) continue;
    parType.set(type, (parType.get(type) ?? 0) + g._count._all);
  }
  const souscriptionsActivesParType = [...parType.entries()]
    .map(([type, nombre]) => ({ type, nombre }))
    .sort((a, b) => b.nombre - a.nombre);

  // ── 2. Séries & encaissements (crédits + ventes + packs) ─────────────────
  // On ne se centre PLUS sur les packs : la courbe met en avant les crédits
  // remboursés et les ventes directes (activité principale).

  // Maps journalières (période courante) — série 1 = crédits, série 2 = ventes.
  const rembMap: Record<string, number> = {};
  const ventesMap: Record<string, number> = {};
  // Cumuls encaissements (cash net) période courante vs précédente.
  let encCurr = 0, encPrev = 0, nbCurr = 0;
  // Carte « Versements » : total collecté (packs payés) et total recouvrement
  // (remboursements crédits confirmés) de la période, affichés séparément.
  let collecteCurr = 0, recouvrementCurr = 0;

  const inCurr = (d: Date) => d >= since;

  for (const r of remboursements) {
    const m = Number(r.montant);
    if (inCurr(r.dateRemboursement) && r.statut === "CONFIRME") recouvrementCurr += m;
    if (inCurr(r.dateRemboursement)) {
      rembMap[jour(r.dateRemboursement)] = (rembMap[jour(r.dateRemboursement)] ?? 0) + m;
      encCurr += m; nbCurr += 1;
    } else { encPrev += m; }
  }
  for (const v of ventes) {
    const total = Number(v.montantTotal);
    const cashNet = Math.max(0, Number(v.montantPaye) - Number(v.monnaieRendue));
    if (inCurr(v.createdAt)) {
      ventesMap[jour(v.createdAt)] = (ventesMap[jour(v.createdAt)] ?? 0) + total;
      encCurr += cashNet; nbCurr += 1;
    } else { encPrev += cashNet; }
  }
  for (const p of versementsPacks) {
    const m = Number(p.montant);
    if (inCurr(p.datePaiement) && p.statut === "PAYE") collecteCurr += m;
    if (inCurr(p.datePaiement)) { encCurr += m; nbCurr += 1; }
    else { encPrev += m; }
  }

  // Tableaux jour par jour (série 1 : crédits remboursés · série 2 : ventes directes)
  const evolutionVersements: { date: string; montant: number }[] = [];
  const evolutionSouscriptions: { date: string; montant: number }[] = [];
  for (let i = period; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    if (d < since) continue; // exercice masqué
    const k = jour(d);
    evolutionVersements.push({ date: k, montant: rembMap[k] ?? 0 });
    evolutionSouscriptions.push({ date: k, montant: ventesMap[k] ?? 0 });
  }

  // ── 3. Répartition des souscriptions par statut ──────────────────────────

  const nbStatut = new Map(souscParStatut.map((g) => [g.statut, g._count._all]));
  const souscriptionsActives = nbStatut.get("ACTIF") ?? 0;

  // ── 4. Retour ────────────────────────────────────────────────────────────

  return {
    clientsActifs,
    souscriptionsActives,
    packsTotal: packs.length,
    souscriptionsActivesParType,
    creditsEnCours: {
      nombre:        creditsEnCoursAgg._count._all,
      montantTotal:  Math.round(Number(creditsEnCoursAgg._sum.montantTotal ?? 0)),
      soldeRestant:  Math.round(Number(creditsEnCoursAgg._sum.soldeRestant ?? 0)),
    },
    totalCollecte:     Math.round(collecteCurr),
    totalRecouvrement: Math.round(recouvrementCurr),
    // Encaissements réels de la période (crédits remboursés + ventes cash + packs)
    versementsTotal: { count: nbCurr, montant: Math.round(encCurr) },
    evolutionVersements,   // série 1 : crédits remboursés / jour
    evolutionSouscriptions, // série 2 : ventes directes / jour
    repartitionSouscriptions: {
      actives:   souscriptionsActives,
      completes: nbStatut.get("COMPLETE") ?? 0,
      annulees:  nbStatut.get("ANNULE") ?? 0,
    },
    comparaisons: {
      clients:    { pct: pctChange(nouvMembresCurr, nouvMembresPrec), positif: isPositiveChange(nouvMembresCurr, nouvMembresPrec) },
      versements: { pct: pctChange(encCurr, encPrev),                 positif: isPositiveChange(encCurr, encPrev) },
      packs:      { pct: pctChange(souscCurr, souscPrec),             positif: isPositiveChange(souscCurr, souscPrec) },
    },
  };
}

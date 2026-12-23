import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/authAdmin";

export async function GET() {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const todayRange = { gte: today, lt: tomorrow };

    const [
      versementsAujourdhui,
      souscriptionsAujourdhui,
      mouvementsAujourdhui,
      modules,
      stockAlerts,
      sessionsCaisseOuvertes,
      approsEnAttente,
      versementsMontant,
      ventesMontant,
      remboursementsMontant,
      ventesCashAgg,
      remboursementsAujourdhui,
    ] = await Promise.all([
      // Activité du jour
      prisma.versementPack.count({ where: { createdAt: todayRange } }),
      prisma.souscriptionPack.count({ where: { createdAt: todayRange } }),
      prisma.mouvementStock.count({ where: { dateMouvement: todayRange } }),

      // Modules
      prisma.systemModule.findMany({ orderBy: { nom: "asc" } }),

      // Stock en alerte, filtré par PostgreSQL (cette route est appelée toutes
      // les 30 s : ne pas charger tout le stock). Une rupture totale est toujours
      // alertée, même sans seuil défini ; sinon quantite <= seuil du produit.
      // 3 exemples suffisent à l'affichage, les totaux portent sur toutes les lignes.
      prisma.$queryRaw<{ produitNom: string; pdvNom: string; total: number; ruptures: number }[]>`
        SELECT p."nom" AS "produitNom", pdv."nom" AS "pdvNom",
               (COUNT(*) OVER ())::int AS "total",
               (COUNT(*) FILTER (WHERE s."quantite" <= 0) OVER ())::int AS "ruptures"
        FROM "StockSite" s
        JOIN "Produit" p ON p."id" = s."produitId"
        JOIN "PointDeVente" pdv ON pdv."id" = s."pointDeVenteId"
        WHERE s."quantite" <= 0 OR s."quantite" <= p."alerteStock"
        ORDER BY s."id"
        LIMIT 3`,

      // Sessions caisse ouvertes
      prisma.sessionCaisse.count({ where: { statut: "OUVERTE" } }),

      // Appros en attente (BROUILLON)
      prisma.receptionApprovisionnement.count({ where: { statut: "BROUILLON" } }),

      // Montant versements packs du jour — réellement payés uniquement
      // (exclut EN_ATTENTE / ANNULE / EN_RETARD)
      prisma.versementPack.aggregate({
        where: { statut: "PAYE", createdAt: todayRange },
        _sum: { montant: true },
      }),

      // Ventes du jour : nombre et montant (total commercial)
      prisma.venteDirecte.aggregate({
        where: { createdAt: todayRange },
        _count: { _all: true },
        _sum: { montantTotal: true },
      }),

      // Remboursements crédits du jour (pour l'encaissé réel) — confirmés
      // par le caissier uniquement (EN_ATTENTE_CAISSIER = pas encore réellement
      // encaissé, REJETE = annulé)
      prisma.remboursementCredit.aggregate({
        where: { statut: "CONFIRME", dateRemboursement: todayRange },
        _sum: { montant: true },
      }),

      // Ventes directes du jour — cash net encaissé (payé − monnaie rendue)
      prisma.venteDirecte.aggregate({
        where: { createdAt: todayRange, statut: { notIn: ["ANNULEE", "BROUILLON"] } },
        _sum: { montantPaye: true, monnaieRendue: true },
      }),

      // Remboursements crédits reçus du jour (activité du jour)
      prisma.remboursementCredit.count({ where: { dateRemboursement: todayRange } }),
    ]);

    // Encaissé réel du jour = versements packs + remboursements crédits + ventes (cash net).
    const encaisseJour =
      Number(versementsMontant._sum.montant ?? 0) +
      Number(remboursementsMontant._sum.montant ?? 0) +
      Math.max(0, Number(ventesCashAgg._sum.montantPaye ?? 0) - Number(ventesCashAgg._sum.monnaieRendue ?? 0));

    const ventesAujourdhui = ventesMontant._count._all;
    const nbAlertesStock = stockAlerts[0]?.total ?? 0;
    const nbRuptures = stockAlerts[0]?.ruptures ?? 0;

    const modulesActifs   = modules.filter((m) => m.actif).length;
    const modulesInactifs = modules.filter((m) => !m.actif).length;

    // Alertes opérationnelles
    const alertes = [];
    if (nbAlertesStock > 0) {
      alertes.push({
        type: "stock",
        niveau: nbRuptures > 0 || nbAlertesStock > 5 ? "critique" : "warning",
        alertKey: "alert_low_stock",
        count: nbAlertesStock,
        detail: [
          nbRuptures > 0 ? `${nbRuptures} rupture(s)` : null,
          stockAlerts.map((s) => `${s.produitNom} (${s.pdvNom})`).join(", "),
        ].filter(Boolean).join(" · "),
      });
    }
    if (approsEnAttente > 0) {
      alertes.push({
        type: "appro",
        niveau: "info",
        alertKey: "alert_appro_pending",
        count: approsEnAttente,
        detail: "",
      });
    }
    if (sessionsCaisseOuvertes > 3) {
      alertes.push({
        type: "caisse",
        niveau: "info",
        alertKey: "alert_sessions_open",
        count: sessionsCaisseOuvertes,
        detail: "",
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        activiteJour: {
          versements: versementsAujourdhui,
          souscriptions: souscriptionsAujourdhui,
          ventes: ventesAujourdhui,
          remboursements: remboursementsAujourdhui,
          mouvementsStock: mouvementsAujourdhui,
        },
        modules: {
          actifs: modulesActifs,
          inactifs: modulesInactifs,
          total: modules.length,
          liste: modules.map((m) => ({ nom: m.nom, key: m.key, actif: m.actif })),
        },
        alertes,
        rapports: {
          caisse: {
            sessionsOuvertes: sessionsCaisseOuvertes,
            // Encaissé réel du jour (packs + remboursements crédits + ventes cash net).
            versementsMontant: encaisseJour,
          },
          stock: {
            alertes: nbAlertesStock,
          },
          ventes: {
            count: ventesAujourdhui,
            montant: Number(ventesMontant._sum.montantTotal ?? 0),
          },
          approvisionnement: {
            enAttente: approsEnAttente,
          },
        },
      },
    });
  } catch (error) {
    console.error("GET /api/admin/activity", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { refusSiAnneeMasquee } from "@/lib/exerciceMasque";
import { getComptableSession, getComptablePdvId } from "@/lib/authComptable";
import { resolveViewAs } from "@/lib/viewAs";

/**
 * GET /api/comptable/etats-financiers?annee=2025
 *
 * Sources incluses :
 *   Produits (CPC) : VersementPack + OperationCaisse ENCAISSEMENT
 *   Charges  (CPC) : MouvementStock ENTREE + OperationCaisse DECAISSEMENT
 *   Bilan          : snapshot actuel (stock + souscriptions actives)
 *
 * ⚠️ CDC §64 — ATTENTION AVANT DE BRANCHER CETTE ROUTE SUR UNE PAGE UI : c'est
 * une estimation opérationnelle rapide, dérivée directement des modules
 * métier (jamais des écritures comptables). Elle n'équilibre PAS par la
 * partie double (capitauxPropres est une valeur d'ajustement forcée, pas un
 * solde réel de compte). La version comptable officielle, traçable jusqu'à
 * l'écriture validée, est `/api/comptable/etats-financiers-reels` — c'est
 * elle que toutes les pages du dashboard consomment aujourd'hui. Si cette
 * route est un jour réaffichée dans l'UI (une branche non fusionnée le fait
 * déjà pour un onglet "etats"), le champ `avertissement` de la réponse DOIT
 * être visible à côté des chiffres, jamais présenté comme équivalent aux
 * états officiels.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getComptableSession();
    if (!session) {
      return NextResponse.json({ message: "Accès refusé" }, { status: 403 });
    }

    const isAdmin = session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
    const viewAs  = isAdmin ? resolveViewAs(req) : null;

    const { searchParams } = new URL(req.url);
    const currentYear = new Date().getFullYear();
    const annee    = Math.min(currentYear, Math.max(2020, Number(searchParams.get("annee") ?? currentYear)));
    const refus = await refusSiAnneeMasquee(annee);
    if (refus) return NextResponse.json({ error: refus }, { status: 403 });
    const yearStart = new Date(annee, 0, 1);
    const yearEnd   = new Date(annee, 11, 31, 23, 59, 59, 999);

    // ── Filtre PDV ─────────────────────────────────────────────────────────────
    const pdvId = await getComptablePdvId(session, viewAs?.userId);
    const approPdvFilter  = pdvId !== null ? Prisma.sql`AND m."pointDeVenteId" = ${pdvId}` : Prisma.empty;
    const caissePdvJoin   = pdvId !== null ? Prisma.sql`JOIN "SessionCaisse" sc ON sc.id = oc."sessionId"` : Prisma.empty;
    const caissePdvFilter = pdvId !== null ? Prisma.sql`AND sc."pointDeVenteId" = ${pdvId}` : Prisma.empty;
    const stockPdvFilter  = pdvId !== null ? Prisma.sql`AND ss."pointDeVenteId" = ${pdvId}` : Prisma.empty;
    // VersementPack → SouscriptionPack → Client.pointDeVenteId
    const versPdvJoin       = pdvId !== null
      ? Prisma.sql`JOIN "SouscriptionPack" sp ON sp.id = vp."souscriptionId" JOIN "Client" c ON c.id = sp."clientId"`
      : Prisma.empty;
    const versPdvFilter     = pdvId !== null ? Prisma.sql`AND c."pointDeVenteId" = ${pdvId}` : Prisma.empty;
    // VenteDirecte → pointDeVenteId direct
    const venteDirPdvFilter = pdvId !== null ? Prisma.sql`AND v."pointDeVenteId" = ${pdvId}` : Prisma.empty;

    // RemboursementCredit → Client.pointDeVenteId
    const creditPdvJoin   = pdvId !== null ? Prisma.sql`JOIN "CreditClient" cc ON cc.id = rc."creditId" JOIN "Client" c2 ON c2.id = cc."clientId"` : Prisma.empty;
    const creditPdvFilter = pdvId !== null ? Prisma.sql`AND c2."pointDeVenteId" = ${pdvId}` : Prisma.empty;
    // CreditClient créances → Client.pointDeVenteId
    const creanceCreditPdvFilter = pdvId !== null ? Prisma.sql`AND cli."pointDeVenteId" = ${pdvId}` : Prisma.empty;

    const [
      stockValeur,
      creancesPacks,
      produitsVersements,
      chargesAppro,
      opcEncTotal,
      opcDecTotal,
      opcDecParCat,
      ventesDirectesTotaux,
      creancesCredits,
      rembCreditsAnnee,
      souscriptionsStats,
    ] = await Promise.all([

      // 1. Valeur du stock filtrée par PDV
      prisma.$queryRaw<{ valeur: string; nb: string }[]>`
        SELECT COALESCE(SUM(ss.quantite * p."prixUnitaire"), 0)::text AS valeur,
               COUNT(DISTINCT p.id)::text AS nb
        FROM "Produit" p
        LEFT JOIN "StockSite" ss ON ss."produitId" = p.id
        WHERE 1=1 ${stockPdvFilter}
      `,

      // 2. Créances packs (global — souscriptions actives)
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM("montantRestant"), 0)::text AS total, COUNT(*)::text AS cnt
        FROM "SouscriptionPack"
        WHERE statut = 'ACTIF'
      `,

      // 3. Versements packs sur l'année filtrés par PDV client
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM(vp.montant), 0)::text AS total, COUNT(*)::text AS cnt
        FROM "VersementPack" vp
        ${versPdvJoin}
        WHERE vp."datePaiement" >= ${yearStart} AND vp."datePaiement" <= ${yearEnd}
        ${versPdvFilter}
      `,

      // 4. Approvisionnements sur l'année filtrés par PDV
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM(m.quantite * p."prixUnitaire"), 0)::text AS total,
               COUNT(*)::text AS cnt
        FROM "MouvementStock" m
        JOIN "Produit" p ON p.id = m."produitId"
        WHERE m.type = 'ENTREE' AND m."dateMouvement" >= ${yearStart} AND m."dateMouvement" <= ${yearEnd}
        ${approPdvFilter}
      `,

      // 5. OperationCaisse ENCAISSEMENT sur l'année filtrés par PDV
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM(oc.montant), 0)::text AS total, COUNT(*)::text AS cnt
        FROM "OperationCaisse" oc
        ${caissePdvJoin}
        WHERE oc.type = 'ENCAISSEMENT' AND oc."createdAt" >= ${yearStart} AND oc."createdAt" <= ${yearEnd}
        ${caissePdvFilter}
      `,

      // 6. OperationCaisse DECAISSEMENT total sur l'année filtrés par PDV
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM(oc.montant), 0)::text AS total, COUNT(*)::text AS cnt
        FROM "OperationCaisse" oc
        ${caissePdvJoin}
        WHERE oc.type = 'DECAISSEMENT' AND oc."createdAt" >= ${yearStart} AND oc."createdAt" <= ${yearEnd}
        ${caissePdvFilter}
      `,

      // 7. OperationCaisse DECAISSEMENT groupé par catégorie filtrés par PDV
      prisma.$queryRaw<{ categorie: string | null; total: string }[]>`
        SELECT oc.categorie, COALESCE(SUM(oc.montant), 0)::text AS total
        FROM "OperationCaisse" oc
        ${caissePdvJoin}
        WHERE oc.type = 'DECAISSEMENT' AND oc."createdAt" >= ${yearStart} AND oc."createdAt" <= ${yearEnd}
        ${caissePdvFilter}
        GROUP BY oc.categorie
      `,

      // 8. Ventes directes sur l'année (CPC Produits — hors packs) filtrées par PDV
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM(v."montantPaye"), 0)::text AS total, COUNT(*)::text AS cnt
        FROM "VenteDirecte" v
        WHERE v.statut NOT IN ('BROUILLON', 'ANNULEE')
          AND v."createdAt" >= ${yearStart} AND v."createdAt" <= ${yearEnd}
        ${venteDirPdvFilter}
      `,

      // 9. Créances crédits (CreditClient ACTIF/EN_RETARD — soldeRestant) — snapshot actuel
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM(cr."soldeRestant"), 0)::text AS total,
               COUNT(*)::text AS cnt
        FROM "CreditClient" cr
        JOIN "Client" cli ON cli.id = cr."clientId"
        WHERE cr.statut IN ('ACTIF', 'EN_RETARD') AND cr."soldeRestant" > 0
        ${creanceCreditPdvFilter}
      `,

      // 10. Remboursements crédits reçus sur l'année filtrés par PDV client
      prisma.$queryRaw<{ total: string; cnt: string }[]>`
        SELECT COALESCE(SUM(rc.montant), 0)::text AS total,
               COUNT(*)::text AS cnt
        FROM "RemboursementCredit" rc
        ${creditPdvJoin}
        WHERE rc."dateRemboursement" >= ${yearStart} AND rc."dateRemboursement" <= ${yearEnd}
        ${creditPdvFilter}
      `,

      // 11. Stats souscriptions pour ratios (snapshot actuel)
      prisma.$queryRaw<{
        total_montant: string;
        total_verse:   string;
        total_cnt:     string;
        complete_cnt:  string;
      }[]>`
        SELECT
          COALESCE(SUM("montantTotal"), 0)::text  AS total_montant,
          COALESCE(SUM("montantVerse"), 0)::text  AS total_verse,
          COUNT(*)::text                          AS total_cnt,
          COUNT(*) FILTER (WHERE statut = 'COMPLETE')::text AS complete_cnt
        FROM "SouscriptionPack"
      `,
    ]);

    // ── ACTIF ─────────────────────────────────────────────────────────────────

    const actifStock          = Number(stockValeur[0]?.valeur ?? 0);
    const actifCreances       = Number(creancesPacks[0]?.total ?? 0);
    const actifCreancesCnt    = Number(creancesPacks[0]?.cnt ?? 0);
    const actifCreancesCredits    = Number(creancesCredits[0]?.total ?? 0);
    const actifCreancesCreditsCnt = Number(creancesCredits[0]?.cnt ?? 0);
    const totalActif          = actifStock + actifCreances + actifCreancesCredits;

    // ── PASSIF ────────────────────────────────────────────────────────────────

    const passifEngagements    = actifCreances;
    const passifEngagementsCnt = actifCreancesCnt;
    const capitauxPropres      = Math.max(0, totalActif - passifEngagements);
    const totalPassif          = passifEngagements + capitauxPropres;

    // ── CPC PRODUITS ──────────────────────────────────────────────────────────

    const prodVersements         = Number(produitsVersements[0]?.total ?? 0);
    const prodEncaissements      = Number(opcEncTotal[0]?.total ?? 0);
    const prodVentesDirectes     = Number(ventesDirectesTotaux[0]?.total ?? 0);
    const prodRembCredits        = Number(rembCreditsAnnee[0]?.total ?? 0);
    const prodRembCreditsCnt     = Number(rembCreditsAnnee[0]?.cnt ?? 0);
    const totalProduits          = prodVersements + prodEncaissements + prodVentesDirectes + prodRembCredits;

    // ── CPC CHARGES ───────────────────────────────────────────────────────────

    const chAppro    = Number(chargesAppro[0]?.total ?? 0);
    const chCaisse   = Number(opcDecTotal[0]?.total ?? 0);
    const totalCharges = chAppro + chCaisse;

    // Détail charges caisse par catégorie
    const decMap = Object.fromEntries(
      opcDecParCat.map((r) => [r.categorie ?? "AUTRE", Number(r.total)])
    );

    const resultatNet = totalProduits - totalCharges;

    // ── RATIOS ────────────────────────────────────────────────────────────────

    const stats        = souscriptionsStats[0];
    const totalMontant = Number(stats?.total_montant ?? 0);
    const totalVerse   = Number(stats?.total_verse ?? 0);
    const totalCnt     = Number(stats?.total_cnt ?? 0);
    const completeCnt  = Number(stats?.complete_cnt ?? 0);

    const tauxRecouvrement = totalMontant > 0 ? Math.round((totalVerse / totalMontant) * 100) : 0;
    const tauxCompletion   = totalCnt > 0     ? Math.round((completeCnt / totalCnt) * 100) : 0;
    const margeNette       = totalProduits > 0 ? Math.round((resultatNet / totalProduits) * 100) : 0;
    const ratioCharges     = totalProduits > 0 ? Math.round((totalCharges / totalProduits) * 100) : 0;

    return NextResponse.json({
      success: true,
      avertissement: "Estimation opérationnelle rapide — non basée sur les écritures comptables validées. Voir /api/comptable/etats-financiers-reels pour les états officiels.",
      data: {
        annee,
        bilan: {
          actif: {
            stock:           { valeur: actifStock, nombreProduits: Number(stockValeur[0]?.nb ?? 0) },
            creancesPacks:   { valeur: actifCreances,        count: actifCreancesCnt },
            creancesCredits: { valeur: actifCreancesCredits, count: actifCreancesCreditsCnt },
            total: totalActif,
          },
          passif: {
            engagementsPacks: { valeur: passifEngagements, count: passifEngagementsCnt },
            capitauxPropres,
            total: totalPassif,
          },
        },
        compteResultat: {
          produits: {
            versementsCollectes:  prodVersements,
            encaissementsCaisse:  prodEncaissements,
            ventesDirectes:       prodVentesDirectes,
            remboursementsCredits: { montant: prodRembCredits, count: prodRembCreditsCnt },
            total:                totalProduits,
          },
          charges: {
            approvisionnements: chAppro,
            salaires:           decMap["SALAIRE"]     ?? 0,
            avances:            decMap["AVANCE"]      ?? 0,
            fournisseurs:       decMap["FOURNISSEUR"] ?? 0,
            // Carburant regroupé dans « autres » pour que le détail somme au total caisse.
            autresCaisse:       (decMap["AUTRE"] ?? 0) + (decMap["CARBURANT"] ?? 0),
            dontCarburant:      decMap["CARBURANT"]   ?? 0,
            totalCaisse:        chCaisse,
            total: totalCharges,
          },
          resultatNet,
        },
        ratios: {
          tauxRecouvrement,
          tauxCompletion,
          margeNette,
          ratioCharges,
        },
      },
    });
  } catch (error) {
    console.error("COMPTABLE ETATS FINANCIERS ERROR:", error);
    return NextResponse.json({ success: false, message: "Erreur serveur" }, { status: 500 });
  }
}

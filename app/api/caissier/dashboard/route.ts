import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { debutDonneesVisibles } from "@/lib/exerciceMasque";
import { getCaissierSession, getCaissierPdvId, souscriptionPdvWhere, creditPdvWhere } from "@/lib/authCaissier";
import { resolveViewAs } from "@/lib/viewAs";

/**  
 * GET /api/caissier/dashboard  
 *
 * Tableau de bord temps réel du caissier — strictement scoped au PDV du caissier.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getCaissierSession();
    if (!session) {
      return NextResponse.json({ message: "Accès refusé" }, { status: 403 });
    }

    const userId  = parseInt(session.user.id);
    const isAdmin = session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
    const viewAs  = isAdmin ? resolveViewAs(req) : null;
    const effectiveUserId = viewAs?.userId ?? userId;
    const pdvId   = (isAdmin && !viewAs) ? null : await getCaissierPdvId(effectiveUserId);

    const now = new Date();
    const borne = await debutDonneesVisibles();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfDay   = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    // Filtres scoped
    const souscriptionFilter = pdvId ? souscriptionPdvWhere(pdvId) : {};

    // Marquer les échéances dépassées → EN_RETARD (scoped au PDV)
    // Wrapped in try-catch pour éviter de planter tout le dashboard si le filtre de relation échoue
    try {
      await prisma.echeancePack.updateMany({
        where: {
          statut: "EN_ATTENTE",
          datePrevue: { lt: now },
          ...(pdvId ? { souscription: souscriptionFilter } : {}),
        },
        data: { statut: "EN_RETARD" },
      });
    } catch (e) {
      console.warn("echeancePack.updateMany (mark EN_RETARD) non-fatal:", e);
    }

    // ── Session active du caissier connecté ────────────────────────────────
    const sessionActive = await prisma.sessionCaisse.findFirst({
      where: {
        statut: { in: ["OUVERTE", "SUSPENDUE"] },
        ...((isAdmin && !viewAs) ? {} : { caissierId: effectiveUserId }),
      },
      orderBy: { createdAt: "desc" },
    });

    // ── Requêtes parallèles ────────────────────────────────────────────────
    const [
      versementsAujourdhui,
      ventesDirAujourdhui,
      produits,
      souscriptionsActives,
      souscriptionsEnAttente,
      echeancesEnRetard,
      derniereCloture,
      nbVersementsEnAttente,
      nbRemboursementsEnAttente,
      nbVentesEnAttente,
      remboursementsJour,
    ] = await Promise.all([

      // Versements confirmés aujourd'hui — scoped au PDV (EN_ATTENTE exclus)
      prisma.versementPack.findMany({
        where: {
          statut:       "PAYE",
          datePaiement: { gte: startOfDay, lte: endOfDay },
          ...(pdvId ? { souscription: souscriptionFilter } : {}),
        },
        select: {
          id: true,
          montant: true,
          type: true,
          datePaiement: true,
          encaisseParNom: true,
          souscription: {
            select: {
              pack:   { select: { id: true, nom: true, type: true } },
              client: { select: { id: true, nom: true, prenom: true, telephone: true } },
              user:   { select: { id: true, nom: true, prenom: true, telephone: true } },
                    },
          },
        },
        orderBy: { datePaiement: "desc" },
      }),

      // Ventes directes aujourd'hui — scoped au PDV
      prisma.venteDirecte.findMany({
        where: {
          statut: { notIn: ["BROUILLON", "ANNULEE"] },
          createdAt: { gte: startOfDay, lte: endOfDay },
          ...(pdvId ? { pointDeVenteId: pdvId } : {}),
        },
        select: {
          id: true,
          montantPaye: true,
          modePaiement: true,
          clientNom: true,
          client: { select: { nom: true, prenom: true } },
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),

      // Stock du PDV uniquement
      prisma.produit.findMany({
        select: {
          id: true,
          nom: true,
          alerteStock: true,
          prixUnitaire: true,
          prixAchat:    true,
          stocks: {
            where: pdvId ? { pointDeVenteId: pdvId } : {},
            select: { quantite: true },
          },
        },
      }),

      // Souscriptions actives — scoped au PDV
      prisma.souscriptionPack.count({
        where: { statut: "ACTIF", ...souscriptionFilter },
      }),

      // Souscriptions en attente — scoped au PDV
      prisma.souscriptionPack.count({
        where: { statut: "EN_ATTENTE", ...souscriptionFilter },
      }),

      // Échéances en retard — scoped au PDV
      prisma.echeancePack.findMany({
        where: {
          statut: "EN_RETARD",
          ...(pdvId ? { souscription: souscriptionFilter } : {}),
        },
        orderBy: { datePrevue: "asc" },
        take: 10,
        include: {
          souscription: {
            include: {
              pack:   { select: { id: true, nom: true, type: true } },
              client: { select: { id: true, nom: true, prenom: true, telephone: true } },
              user:   { select: { id: true, nom: true, prenom: true, telephone: true } },
            },
          },
        },
      }),

      // Dernière clôture du PDV/caissier
      prisma.clotureCaisse.findFirst({
        where: {
          ...((isAdmin && !viewAs)
            ? {}
            : pdvId
              ? { pointDeVenteId: pdvId }
              : { session: { caissierId: effectiveUserId } }),
          ...(borne && { date: { gte: borne } }),
        },
        orderBy: { date: "desc" },
      }),

      // Versements EN_ATTENTE à confirmer — scoped au PDV
      prisma.versementPack.count({
        where: {
          statut:      "EN_ATTENTE",
          ...(pdvId ? { souscription: souscriptionFilter } : {}),
        },
      }),

      // Remboursements EN_ATTENTE_CAISSIER à confirmer — scoped au PDV
      prisma.remboursementCredit.count({
        where: {
          statut: "EN_ATTENTE_CAISSIER",
          ...(pdvId ? { credit: creditPdvWhere(pdvId) } : {}),
        },
      }),

      // Ventes terrain PAID à confirmer — scoped au PDV
      prisma.venteDirecte.count({
        where: {
          statut: "PAID",
          ...(pdvId ? { pointDeVenteId: pdvId } : {}),
        },
      }),

      // Remboursements crédits confirmés aujourd'hui — scoped au PDV
      prisma.remboursementCredit.findMany({
        where: {
          statut: "CONFIRME",
          dateRemboursement: { gte: startOfDay, lte: endOfDay },
          ...(pdvId ? { credit: creditPdvWhere(pdvId) } : {}),
        },
        select: {
          id: true,
          montant: true,
          dateRemboursement: true,
          creditId: true,
          credit: {
            select: {
              reference: true,
              client: { select: { nom: true, prenom: true } },
            },
          },
        },
      }),
    ]);

    // ── Stats versements du jour ───────────────────────────────────────────
    const totalVersements  = versementsAujourdhui.length;
    const montantJour      = versementsAujourdhui.reduce((s, v) => s + Number(v.montant), 0);

    // ── Stats ventes directes du jour ─────────────────────────────────────
    const totalVentesDir   = ventesDirAujourdhui.length;
    const montantVentesDir = ventesDirAujourdhui.reduce((s, v) => s + Number(v.montantPaye), 0);
    const ventesParMode = {
      especes:  ventesDirAujourdhui.filter((v) => v.modePaiement === "ESPECES").reduce((s, v) => s + Number(v.montantPaye), 0),
      virement: ventesDirAujourdhui.filter((v) => v.modePaiement === "VIREMENT").reduce((s, v) => s + Number(v.montantPaye), 0),
      credit:   ventesDirAujourdhui.filter((v) => v.modePaiement === "CREDIT").reduce((s, v) => s + Number(v.montantPaye), 0),
    };

    // ── Stats remboursements crédit confirmés aujourd'hui ─────────────────
    const montantRemboursements = remboursementsJour.reduce((s, r) => s + Number(r.montant), 0);

    const clientsVus = new Set([
      ...versementsAujourdhui.map((v) => {
        const c = v.souscription.client ?? v.souscription.user;
        return c ? `${c.nom}-${c.prenom}` : null;
      }).filter(Boolean) as string[],
      ...ventesDirAujourdhui.map((v) => {
        const nom = v.client ? `${v.client.nom}-${v.client.prenom}` : v.clientNom;
        return nom || null;
      }).filter(Boolean) as string[],
      ...remboursementsJour.map((r) => {
        const c = r.credit.client;
        return c ? `${c.nom}-${c.prenom}` : null;
      }).filter(Boolean) as string[],
    ]);
    const nbClients = clientsVus.size;

    // ── Stats stock (PDV scoped) ────────────────────────────────────────────
    const produitsAvecStock = produits.map((p) => ({
      ...p,
      totalStock: p.stocks.reduce((s, ss) => s + ss.quantite, 0),
    }));
    const stockFaible = produitsAvecStock.filter((p) => p.totalStock > 0 && p.totalStock <= p.alerteStock).length;
    const enRupture   = produitsAvecStock.filter((p) => p.totalStock === 0).length;
    const valeurStock = produitsAvecStock.reduce((s, p) => s + Number(p.prixAchat ?? p.prixUnitaire) * p.totalStock, 0);

    // ── Alertes ────────────────────────────────────────────────────────────
    const alertes: { type: "danger" | "warning" | "info"; message: string }[] = [];
    if (!sessionActive)
      alertes.push({ type: "warning", message: "Aucune session de caisse ouverte — veuillez ouvrir la caisse" });
    if (sessionActive?.statut === "SUSPENDUE")
      alertes.push({ type: "warning", message: "Session de caisse suspendue — reprenez la session pour continuer" });
    if (derniereCloture && derniereCloture.ecart !== null && Number(derniereCloture.ecart) !== 0)
      alertes.push({ type: "danger",  message: `Écart de caisse détecté lors de la dernière clôture : ${Number(derniereCloture.ecart).toLocaleString("fr-FR")} FCFA` });
    if (echeancesEnRetard.length > 0)
      alertes.push({ type: "danger",  message: `${echeancesEnRetard.length} échéance(s) en retard à régulariser` });
    if (enRupture > 0)
      alertes.push({ type: "danger",  message: `${enRupture} produit(s) en rupture de stock` });
    if (stockFaible > 0)
      alertes.push({ type: "warning", message: `${stockFaible} produit(s) avec stock faible` });
    if (souscriptionsEnAttente > 0)
      alertes.push({ type: "info",    message: `${souscriptionsEnAttente} souscription(s) en attente d'acompte` });
    const nbTotalEnAttente = nbVersementsEnAttente + nbRemboursementsEnAttente + nbVentesEnAttente;
    if (nbTotalEnAttente > 0)
      alertes.push({ type: "warning", message: `${nbTotalEnAttente} opération(s) terrain en attente de confirmation caissier` });

    // ── Derniers encaissements du jour (packs + ventes directes) — top 5 ──
    const derniersPacks = versementsAujourdhui.map((v) => {
      const person = v.souscription.client ?? v.souscription.user;
      return {
        id:         v.id,
        packNom:    v.souscription.pack.nom,
        packType:   v.souscription.pack.type,
        montant:    Number(v.montant),
        clientNom:  person ? `${person.prenom} ${person.nom}` : "—",
        type:       v.type,
        heure:      v.datePaiement
          ? new Date(v.datePaiement).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
          : "—",
        sourceType: "VERSEMENT_PACK" as const,
        _time:      v.datePaiement.getTime(),
      };
    });
    const derniersVD = ventesDirAujourdhui.map((v) => {
      const nom = v.client ? `${v.client.prenom} ${v.client.nom}` : v.clientNom ?? "—";
      return {
        id:         v.id,
        packNom:    "Vente directe",
        packType:   "VENTE_DIRECTE",
        montant:    Number(v.montantPaye),
        clientNom:  nom,
        type:       "VENTE_DIRECTE",
        heure:      new Date(v.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        sourceType: "VENTE_DIRECTE" as const,
        _time:      v.createdAt.getTime(),
      };
    });
    const derniersVersements = [...derniersPacks, ...derniersVD]
      .sort((a, b) => b._time - a._time)
      .slice(0, 5)
      .map(({ _time, ...rest }) => rest);

    // ── Solde temps réel — scoped au caissier ─────────────────────────────
    const fondsCaisse = sessionActive ? Number(sessionActive.fondsCaisse) : 0;

    // Filtrer par sessionId directement (plus simple que passer par la relation session)
    const sessionIdFilter = sessionActive
      ? { sessionId: sessionActive.id }
      : (isAdmin && !viewAs)
        ? {}
        : { sessionId: -1 }; // caissier sans session → aucune opération

    const [encaissAgg, decaissAgg, transfertAgg, transfertRecuAgg] = await Promise.all([
      prisma.operationCaisse.aggregate({
        _sum: { montant: true },
        where: { ...sessionIdFilter, type: "ENCAISSEMENT", createdAt: { gte: startOfDay, lte: endOfDay } },
      }),
      prisma.operationCaisse.aggregate({
        _sum: { montant: true },
        where: { ...sessionIdFilter, type: "DECAISSEMENT", createdAt: { gte: startOfDay, lte: endOfDay } },
      }),
      prisma.transfertCaisse.aggregate({
        _sum: { montant: true },
        where: { ...sessionIdFilter, createdAt: { gte: startOfDay, lte: endOfDay } },
      }),
      // CDC §20 — transfert symétrique : montants reçus d'une autre session de
      // caisse, à créditer ici (miroir du calcul dans app/api/caissier/cloture/route.ts).
      sessionActive
        ? prisma.transfertCaisse.aggregate({
            _sum: { montant: true },
            where: { destinationSessionId: sessionActive.id, createdAt: { gte: startOfDay, lte: endOfDay } },
          })
        : Promise.resolve({ _sum: { montant: null } }),
    ]);

    const encaissJour   = Number(encaissAgg._sum.montant ?? 0);
    const decaissJour   = Number(decaissAgg._sum.montant ?? 0);
    const transfertJour = Number(transfertAgg._sum.montant ?? 0);
    const transfertRecuJour = Number(transfertRecuAgg._sum.montant ?? 0);
    const soldeTempsReel = fondsCaisse + montantJour + montantRemboursements + encaissJour + transfertRecuJour - decaissJour - transfertJour;

    return NextResponse.json({
      success: true,
      data: {
        today: {
          date:       now.toISOString(),
          startOfDay: startOfDay.toISOString(),
        },
        sessionActive: sessionActive
          ? {
              id:            sessionActive.id,
              statut:        sessionActive.statut,
              fondsCaisse,
              dateOuverture: sessionActive.dateOuverture.toISOString(),
              caissierNom:   sessionActive.caissierNom,
            }
          : null,
        soldeTempsReel,
        operationsJour: {
          encaissements: encaissJour,
          decaissements: decaissJour,
          transferts:    transfertJour,
          transfertsRecus: transfertRecuJour,
        },
        versements: {
          total:    totalVersements,
          montant:  montantJour,
          nbClients,
        },
        ventesDirectes: {
          total:   totalVentesDir,
          montant: montantVentesDir,
          parMode: ventesParMode,
        },
        remboursementsCredit: {
          total:   remboursementsJour.length,
          montant: montantRemboursements,
          items:   remboursementsJour.map((r) => ({
            id:              r.id,
            creditId:        r.creditId,
            creditReference: r.credit.reference,
            clientNom:       r.credit.client ? `${r.credit.client.prenom} ${r.credit.client.nom}` : "—",
            montant:         Number(r.montant),
            heure:           new Date(r.dateRemboursement).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
          })),
        },
        stock: {
          total:   produitsAvecStock.length,
          faible:  stockFaible,
          rupture: enRupture,
          valeur:  valeurStock,
          produitsAlerte: produitsAvecStock
            .filter((p) => p.totalStock <= p.alerteStock)
            .map((p) => ({ id: p.id, nom: p.nom, stock: p.totalStock, alerteStock: p.alerteStock })),
        },
        aConfirmer: {
          versements:     nbVersementsEnAttente,
          remboursements: nbRemboursementsEnAttente,
          ventes:         nbVentesEnAttente,
          total:          nbTotalEnAttente,
        },
        souscriptionsActives,
        souscriptionsEnAttente,
        echeancesEnRetard: echeancesEnRetard.map((e) => ({
          id:         e.id,
          numero:     e.numero,
          montant:    Number(e.montant),
          datePrevue: e.datePrevue.toISOString(),
          statut:     e.statut,
          souscription: {
            id:             e.souscription.id,
            createdAt:      e.souscription.createdAt.toISOString(),
            dateDebut:      e.souscription.dateDebut.toISOString(),
            statut:         e.souscription.statut,
            montantTotal:   String(e.souscription.montantTotal),
            montantVerse:   String(e.souscription.montantVerse),
            montantRestant: String(e.souscription.montantRestant),
            pack: {
              id:  e.souscription.pack.id,
              nom: e.souscription.pack.nom,
              type: e.souscription.pack.type,
            },
            client: e.souscription.client
              ? {
                  id:        e.souscription.client.id,
                  nom:       e.souscription.client.nom,
                  prenom:    e.souscription.client.prenom,
                  telephone: e.souscription.client.telephone,
                }
              : null,
            user: e.souscription.user
              ? {
                  id:        e.souscription.user.id,
                  nom:       e.souscription.user.nom,
                  prenom:    e.souscription.user.prenom,
                  telephone: e.souscription.user.telephone,
                }
              : null,
          },
        })),
        derniereCloture: derniereCloture
          ? {
              ...derniereCloture,
              date:         derniereCloture.date.toISOString(),
              montantTotal: Number(derniereCloture.montantTotal),
              panierMoyen:  Number(derniereCloture.panierMoyen),
            }
          : null,
        alertes,
        derniersVersements,
      },
    });
  } catch (error) {
    console.error("CAISSIER DASHBOARD ERROR:", error);
    return NextResponse.json({ success: false, message: "Erreur serveur" }, { status: 500 });
  }
}

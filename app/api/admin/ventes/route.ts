import { NextResponse } from "next/server";
import { PrioriteNotification } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { debutDonneesVisibles, masquerExercicesClos, VENTES_EN_COURS } from "@/lib/exerciceMasque";
import { getAuthSession } from "@/lib/auth";
import { randomUUID } from "crypto";
import { notifyRoles, auditLog } from "@/lib/notifications";
import { chargerParametrageCC, getCompteCourantParClient, preleverCompteCourant, extraireMetaRequete } from "@/lib/compteCourant";
import { tariferLigne } from "@/lib/venteTarification";
import { consommerFEFOBestEffort } from "@/lib/lotsFefo";
import { substitutsDisponibles } from "@/lib/substitutsServer";
import { creerEcritureVenteDepuisVenteDirecte, creerEcritureCogsVenteDirecte } from "@/lib/ecritureVenteServer";
import { validerCoupon, calculerRemiseCoupon, appliquerCoupon, type CouponValide } from "@/lib/coupon";

async function getAdminSession() {
  const s = await getAuthSession();
  if (!s) return null;
  if (s.user.role !== "ADMIN" && s.user.role !== "SUPER_ADMIN") return null;
  return s;
}

/**
 * GET /api/admin/ventes
 * Vue globale de toutes les ventes directes (tous PDV, tous vendeurs).
 * Query: pdvId, vendeurId, statut, dateDebut, dateFin, search, page, limit
 */
export async function GET(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const page      = Math.max(1, Number(searchParams.get("page")  || 1));
    const limit     = Math.min(100, Math.max(1, Number(searchParams.get("limit") || 20)));
    const skip      = (page - 1) * limit;
    const search    = searchParams.get("search")    || "";
    const statut    = searchParams.get("statut")    || "";
    const pdvId     = searchParams.get("pdvId");
    const vendeurId = searchParams.get("vendeurId");
    const dateDebut = searchParams.get("dateDebut");
    const dateFin   = searchParams.get("dateFin");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: any = {};
    if (statut)    where.statut         = statut;
    if (pdvId)     where.pointDeVenteId = Number(pdvId);
    if (vendeurId) where.vendeurId      = Number(vendeurId);
    if (dateDebut || dateFin) {
      where.createdAt = {};
      if (dateDebut) where.createdAt.gte = new Date(dateDebut);
      if (dateFin)   where.createdAt.lte = new Date(dateFin + "T23:59:59.999Z");
    }
    if (search) {
      const parts = search.split(/\s+/);
      const conditions: object[] = [
        { reference: { contains: search, mode: "insensitive" } },
        { clientNom: { contains: search, mode: "insensitive" } },
        { client:    { nom:    { contains: search, mode: "insensitive" } } },
        { client:    { prenom: { contains: search, mode: "insensitive" } } },
      ];
      if (parts.length >= 2) {
        const [first, ...rest] = parts; const restStr = rest.join(" ");
        conditions.push({ client: { AND: [{ prenom: { contains: first, mode: "insensitive" } }, { nom: { contains: restStr, mode: "insensitive" } }] } });
        conditions.push({ client: { AND: [{ nom: { contains: first, mode: "insensitive" } }, { prenom: { contains: restStr, mode: "insensitive" } }] } });
      }
      where.OR = conditions;
    }

    masquerExercicesClos(where, "createdAt", await debutDonneesVisibles(), VENTES_EN_COURS);

    const [ventes, total, allMontants, pdvs] = await Promise.all([
      prisma.venteDirecte.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          pointDeVente: { select: { id: true, nom: true, code: true } },
          vendeur:      { select: { id: true, nom: true, prenom: true } },
          client: {
            select: {
              id: true, nom: true, prenom: true, telephone: true, segment: true,
              tags: { select: { tag: { select: { id: true, nom: true, couleur: true } } } },
            },
          },
          lignes: {
            include: { produit: { select: { id: true, nom: true } } },
          },
        },
      }),
      prisma.venteDirecte.count({ where }),
      prisma.venteDirecte.findMany({
        where: { ...where, statut: "CONFIRMEE" },
        select: { montantTotal: true },
      }),
      prisma.pointDeVente.findMany({
        where: { actif: true }, select: { id: true, nom: true, code: true }, orderBy: { nom: "asc" },
      }),
    ]);

    const montantTotal  = allMontants.reduce((acc, v) => acc + Number(v.montantTotal), 0);
    const panierMoyen   = allMontants.length > 0 ? montantTotal / allMontants.length : 0;

    return NextResponse.json({
      data: ventes,
      pdvs,
      stats: { total, montantTotal, panierMoyen, nbConfirmees: allMontants.length },
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("GET /admin/ventes:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

/**
 * POST /api/admin/ventes
 * Enregistrer une vente directe en tant qu'admin.
 */
export async function POST(req: Request) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const userId = parseInt(session.user.id);
    const body = await req.json();
    const { pointDeVenteId, modePaiement, montantPaye, clientId, clientNom, clientTelephone, notes, lignes } = body;

    if (!pointDeVenteId || !modePaiement || montantPaye === undefined || !lignes?.length) {
      return NextResponse.json({ error: "pointDeVenteId, modePaiement, montantPaye et lignes sont obligatoires" }, { status: 400 });
    }
    if (modePaiement === "CREDIT") {
      return NextResponse.json(
        { error: "Les ventes à crédit doivent passer par le module Crédits clients (admin/credits), pas par une vente directe." },
        { status: 400 }
      );
    }

    // Part réglée depuis le compte courant client (CDC §3) — 0 par défaut.
    const ccMontantDemande = Math.max(0, Number(body.montantCompteCourant) || 0);

    // Segment du client enregistré (profil tarifaire / promos ciblées).
    const clientSegment = clientId
      ? (await prisma.client.findUnique({ where: { id: Number(clientId) }, select: { segment: true } }))?.segment ?? null
      : null;

    // Vérifier stocks et TARIFER côté serveur (Catalogue §4/§9 : prix résolu +
    // promotion — le prix envoyé par le client n'est plus autoritaire, cf. §15).
    let montantTotal = 0;
    const lignesTarifees: Array<{ produitId: number; quantite: number; prixUnitaire: number; montant: number }> = [];
    for (const l of lignes as Array<{ produitId: number; quantite: number }>) {
      const stock = await prisma.stockSite.findUnique({
        where: { produitId_pointDeVenteId: { produitId: Number(l.produitId), pointDeVenteId: Number(pointDeVenteId) } },
        include: { produit: { select: { id: true, nom: true, prixUnitaire: true, categorieId: true, familleId: true, marqueId: true } } },
      });
      const qteDispo = (stock?.quantite ?? 0) - (stock?.quantiteReservee ?? 0);
      if (!stock || qteDispo < Number(l.quantite)) {
        // Rupture → proposer des équivalents disponibles au PDV (Catalogue Ent.#4).
        const substituts = await substitutsDisponibles(Number(l.produitId), Number(pointDeVenteId));
        return NextResponse.json(
          { error: `Stock insuffisant pour "${stock?.produit.nom ?? l.produitId}". Disponible : ${qteDispo}, demandé : ${l.quantite}`, substituts },
          { status: 400 }
        );
      }
      const tarif = await tariferLigne(stock.produit, Number(l.quantite), {
        pointDeVenteId: Number(pointDeVenteId),
        clientId: clientId ? Number(clientId) : null,
        segment: clientSegment,
        aCredit: false,
      });
      montantTotal += tarif.montant;
      lignesTarifees.push({
        produitId: Number(l.produitId),
        quantite: Number(l.quantite),
        prixUnitaire: tarif.prixUnitaire,
        montant: tarif.montant,
      });
    }

    // Coupon marketing optionnel (CDC §35) — remise sur le panier (montantTotal),
    // câblé pour cette phase à la vente admin uniquement (cf. mémoire projet).
    let couponValide: CouponValide | null = null;
    let montantRemiseCoupon = 0;
    if (typeof body.couponCode === "string" && body.couponCode.trim()) {
      const valid = await validerCoupon(body.couponCode, {
        clientId: clientId ? Number(clientId) : null,
        pointDeVenteId: Number(pointDeVenteId),
        produitIds: lignesTarifees.map((l) => l.produitId),
      });
      if ("error" in valid) return NextResponse.json({ error: valid.error }, { status: valid.status });
      couponValide = valid.data;
      montantRemiseCoupon = calculerRemiseCoupon(couponValide, montantTotal).montantRemise;
      montantTotal = Math.max(0, montantTotal - montantRemiseCoupon);
    }

    // Part CC (plafonnée au total) et reste à régler en espèces/autre.
    const ccMontant    = Math.min(ccMontantDemande, montantTotal);
    const resteAPayer  = montantTotal - ccMontant;

    if (ccMontant > 0) {
      if (!clientId) {
        return NextResponse.json({ error: "Un client enregistré est requis pour payer avec le compte courant." }, { status: 400 });
      }
      const cc = await getCompteCourantParClient(Number(clientId));
      if (!cc) return NextResponse.json({ error: "Ce client n'a pas de compte courant." }, { status: 422 });
      if (cc.statut !== "ACTIF") return NextResponse.json({ error: `Compte courant ${cc.statut.toLowerCase()} : paiement impossible.` }, { status: 422 });
      if (ccMontant > Number(cc.solde)) return NextResponse.json({ error: "Solde du compte courant insuffisant." }, { status: 422 });
    }
    // Le paiement espèces doit couvrir au moins le reste (après part CC).
    if (Number(montantPaye) < resteAPayer) {
      return NextResponse.json({ error: `Montant payé insuffisant : reste ${resteAPayer.toLocaleString("fr-FR")} FCFA à régler.` }, { status: 400 });
    }

    const param = ccMontant > 0 ? await chargerParametrageCC() : null;
    const { ip, userAgent } = extraireMetaRequete(req);
    const pdv = await prisma.pointDeVente.findUnique({ where: { id: Number(pointDeVenteId) }, select: { nom: true } });

    const vente = await prisma.$transaction(async (tx) => {
      const ref = `VD-ADM-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;
      const monnaieRendue = Math.max(0, Number(montantPaye) - resteAPayer);

      const v = await tx.venteDirecte.create({
        data: {
          reference:       ref,
          statut:          "CONFIRMEE",
          pointDeVenteId:  Number(pointDeVenteId),
          vendeurId:       userId,
          modePaiement,
          montantTotal,
          montantPaye:     Number(montantPaye),
          monnaieRendue,
          montantCompteCourant: ccMontant,
          notes:           notes || null,
          clientId:        clientId        ? Number(clientId) : null,
          clientNom:       clientNom       || null,
          clientTelephone: clientTelephone || null,
          couponId:        couponValide?.id ?? null,
          // Attribution marketing (CDC §85) — campagne active choisie manuellement à la vente.
          campagneId:      body.campagneId ? Number(body.campagneId) : null,
          lignes: { create: lignesTarifees },
        },
        include: { lignes: true },
      });

      // Coupon marketing (CDC §35) — trace l'utilisation, plafond/unicité déjà
      // vérifiés par validerCoupon avant l'ouverture de la transaction.
      if (couponValide && clientId) {
        await appliquerCoupon(tx, {
          coupon: couponValide, clientId: Number(clientId), venteId: v.id,
          montantAvant: montantTotal + montantRemiseCoupon,
        });
      }

      // Écriture comptable automatique (CDC §8/§54) — moteur central.
      await creerEcritureVenteDepuisVenteDirecte(tx, v.id, userId);
      await creerEcritureCogsVenteDirecte(tx, v.id, userId);

      for (const ligne of v.lignes) {
        if (!ligne.produitId) continue;
        await tx.stockSite.update({
          where: { produitId_pointDeVenteId: { produitId: ligne.produitId, pointDeVenteId: Number(pointDeVenteId) } },
          data: { quantite: { decrement: ligne.quantite } },
        });
        await tx.mouvementStock.create({
          data: {
            produitId:     ligne.produitId,
            pointDeVenteId:Number(pointDeVenteId),
            type:          "SORTIE",
            typeSortie:    "VENTE_DIRECTE",
            quantite:      ligne.quantite,
            motif:         `Vente admin ${ref}`,
            reference:     `${ref}-P${ligne.produitId}`,
            operateurId:   userId,
            venteDirecteId:v.id,
          },
        });
        // Déstockage FEFO best-effort (traçabilité lots/péremption, Enterprise #5).
        await consommerFEFOBestEffort(tx, {
          produitId: ligne.produitId, pointDeVenteId: Number(pointDeVenteId), quantite: ligne.quantite,
          operateurId: userId, motif: `Vente admin ${ref}`,
        });
      }

      // Prélèvement du compte courant (CDC §3) si une part est réglée via le CC.
      if (ccMontant > 0 && param) {
        await preleverCompteCourant(tx, {
          clientId: Number(clientId), montant: ccMontant, nature: "PAIEMENT_COMPTANT",
          venteId: v.id, refLibelle: `Vente comptant ${ref}`, userId, ip, userAgent, param,
        });
      }

      await auditLog(tx, userId, "VENTE_DIRECTE_ADMIN", "VenteDirecte", v.id);

      await notifyRoles(tx, ["RESPONSABLE_POINT_DE_VENTE", "CAISSIER", "COMPTABLE"], {
        titre:    `Vente admin : ${ref}`,
        message:  `${session.user.prenom} ${session.user.nom} (Admin) a enregistré une vente de ${montantTotal.toLocaleString("fr-FR")} FCFA sur "${pdv?.nom}".`,
        priorite: PrioriteNotification.HAUTE,
        actionUrl:`/dashboard/admin/ventes/${v.id}`,
      });

      return v;
    });

    return NextResponse.json({ data: vente }, { status: 201 });
  } catch (error) {
    console.error("POST /admin/ventes:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

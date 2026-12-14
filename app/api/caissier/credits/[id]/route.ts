import { NextResponse } from "next/server";
import { StatutCredit, TypePaiement, PrioriteNotification } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCaissierSession, getCaissierPdvId, creditAppartientAuPdv } from "@/lib/authCaissier";
import { appliquerNouvelleDureeCredit } from "@/lib/dureeCredit";
import { resolveRvcPdv } from "@/lib/gestionnaireCredit";
import { mettreAJourTransactionClient } from "@/lib/clientTransaction";
import { notifyRoles, auditLog } from "@/lib/notifications";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/caissier/credits/[id]
 * Détail complet d'un crédit du périmètre du caissier (son PDV) — utilisé pour
 * générer le bordereau de remboursement (client enrichi + échéances + paiements).
 */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const session = await getCaissierSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { id } = await params;
    const creditId = parseInt(id);
    if (isNaN(creditId)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

    const userId  = parseInt(session.user.id);
    const isAdmin = session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
    const pdvId   = isAdmin ? null : await getCaissierPdvId(userId);
    if (!isAdmin && !pdvId) return NextResponse.json({ error: "Aucun point de vente associé" }, { status: 400 });

    const credit = await prisma.creditClient.findUnique({
      where: { id: creditId },
      include: {
        client: { select: {
          id: true, nom: true, prenom: true, codeClient: true, telephone: true, pointDeVenteId: true,
          sexe: true, adresse: true, quartier: true, activite: true, nomCommerce: true, numeroCNI: true, numeroCarteAfrisime: true,
          agentTerrain:  { select: { nom: true, prenom: true, telephone: true } },
          pointDeVente:  { select: { nom: true, code: true } },
          pointsDeVente: { select: { pointDeVente: { select: { nom: true, code: true } } } },
        } },
        creePar:   { select: { id: true, nom: true, prenom: true } },
        validePar: { select: { id: true, nom: true, prenom: true } },
        gestionnaireCredit: { select: { id: true, nom: true, prenom: true } },
        lignes: {
          orderBy: { id: "asc" },
          include: {
            produit:          { select: { id: true, nom: true, reference: true } },
            produitSubstitut: { select: { id: true, nom: true } },
            traitePar:        { select: { id: true, nom: true, prenom: true } },
          },
        },
        echeances:      { orderBy: { numeroEcheance: "asc" } },
        remboursements: {
          orderBy: { dateRemboursement: "desc" },
          include: {
            enregistrePar:   { select: { id: true, nom: true, prenom: true } },
            agentCollecteur: { select: { id: true, nom: true, prenom: true } },
          },
        },
      },
    });

    if (!credit) return NextResponse.json({ error: "Crédit introuvable" }, { status: 404 });
    if (pdvId !== null && !creditAppartientAuPdv(credit, pdvId)) {
      return NextResponse.json({ error: "Ce crédit n'appartient pas à votre point de vente" }, { status: 403 });
    }

    const rvcPdv = await resolveRvcPdv(credit.pointDeVenteId ?? credit.client.pointDeVenteId);
    return NextResponse.json({ data: { ...credit, rvcPdv } });
  } catch (error) {
    console.error("GET /api/caissier/credits/[id]", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

/**
 * PATCH /api/caissier/credits/[id]
 * Correction d'un crédit du périmètre du caissier (son PDV), notamment depuis
 * l'historique des encaissements.
 *
 * Body (tous optionnels) :
 *   clientId        — réaffecter le crédit au bon client (client du même PDV)
 *   montantTotal    — corriger le montant total (≥ déjà remboursé)
 *   dateDebut       — date de début des remboursements
 *   dureeJours      — durée en jours, OU
 *   dateEcheanceFin — date de dernière échéance (la durée en est déduite)
 *   garantie, observations
 *
 * L'échéancier est régénéré et le déjà-payé réimputé (cf. appliquerNouvelleDureeCredit).
 * Pour un crédit en cours (ACTIF / EN_RETARD / SOLDE), le solde dû des clients et leur
 * relevé (ClientTransaction) suivent le changement de montant et/ou de client.
 * Une formule Quinzaine / Trentaine verrouille la durée (16 / 31 jours).
 */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const session = await getCaissierSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { id } = await params;
    const creditId = parseInt(id);
    if (isNaN(creditId)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

    const userId  = parseInt(session.user.id);
    const isAdmin = session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
    const pdvId   = isAdmin ? null : await getCaissierPdvId(userId);
    if (!isAdmin && !pdvId) return NextResponse.json({ error: "Aucun point de vente associé" }, { status: 400 });

    const body = await req.json() as {
      clientId?: number; montantTotal?: number; dureeJours?: number; dateDebut?: string; dateEcheanceFin?: string;
      garantie?: string | null; observations?: string | null;
    };

    const result = await prisma.$transaction(async (tx) => {
      const credit = await tx.creditClient.findUnique({
        where: { id: creditId },
        select: {
          id: true, reference: true, statut: true, clientId: true, montantTotal: true, montantRembourse: true, soldeRestant: true,
          dureeJours: true, dateDebut: true, formule: true, pointDeVenteId: true,
          client: { select: { pointDeVenteId: true, nom: true, prenom: true } },
          autorisationPrelevement: { select: { id: true } },
          remboursements: { select: { id: true, compteCourantId: true, modePaiement: true } },
          _count: { select: { financementsRIA: true } },
        },
      });
      if (!credit) throw new Error("CREDIT_INTROUVABLE");
      if (pdvId !== null && !creditAppartientAuPdv(credit, pdvId)) throw new Error("ACCES_REFUSE");
      const enCours =
        credit.statut === StatutCredit.ACTIF ||
        credit.statut === StatutCredit.EN_RETARD ||
        credit.statut === StatutCredit.SOLDE;
      if (!enCours && credit.statut !== StatutCredit.EN_ATTENTE_VALIDATION) throw new Error("CREDIT_NON_MODIFIABLE");

      const dejaRembourse = Number(credit.montantRembourse);
      const ancienTotal   = Number(credit.montantTotal);

      // ── Montant total ──────────────────────────────────────────────────────
      let montantTotal: number | null = null;
      if (body.montantTotal !== undefined && body.montantTotal !== null) {
        const m = Number(Number(body.montantTotal).toFixed(2));
        if (!(m > 0)) throw new Error("MONTANT_INVALIDE");
        if (Math.abs(m - ancienTotal) >= 0.01) {
          if (credit._count.financementsRIA > 0) throw new Error("FINANCE_RIA");
          if (m + 0.01 < dejaRembourse) throw new Error("MONTANT_INFERIEUR_REMBOURSE");
          montantTotal = m;
        }
      }

      // ── Client ─────────────────────────────────────────────────────────────
      let nouveauClientId: number | null = null;
      if (body.clientId !== undefined && body.clientId !== null && Number(body.clientId) !== credit.clientId) {
        nouveauClientId = Number(body.clientId);
        const nc = await tx.client.findUnique({
          where: { id: nouveauClientId },
          select: { id: true, pointDeVenteId: true, pointsDeVente: { select: { pointDeVenteId: true } } },
        });
        if (!nc) throw new Error("CLIENT_INTROUVABLE");
        if (pdvId !== null && nc.pointDeVenteId !== pdvId && !nc.pointsDeVente.some((p) => p.pointDeVenteId === pdvId)) {
          throw new Error("CLIENT_HORS_PDV");
        }
        // Argent engagé sur un compte du client d'origine : réaffectation impossible ici.
        if (credit._count.financementsRIA > 0) throw new Error("FINANCE_RIA");
        if (credit.autorisationPrelevement) throw new Error("CLIENT_LIE_CC");
        if (credit.remboursements.some((r) => r.compteCourantId || r.modePaiement === TypePaiement.WALLET_GENERAL)) {
          throw new Error("CLIENT_LIE_CC");
        }
      }

      // ── Planning : la date d'échéance fin donne la durée ─────────────────────
      const debutStr = body.dateDebut || null;
      let dureeJours = body.dureeJours !== undefined && body.dureeJours !== null ? Number(body.dureeJours) : null;
      if (body.dateEcheanceFin && !credit.formule) {
        const debut = debutStr ? new Date(debutStr) : credit.dateDebut;
        const fin   = new Date(body.dateEcheanceFin);
        if (isNaN(fin.getTime())) throw new Error("ECHEANCE_INVALIDE");
        dureeJours = Math.round((Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), fin.getUTCDate())
          - Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth(), debut.getUTCDate())) / 86_400_000);
        if (dureeJours < 1) throw new Error("ECHEANCE_INVALIDE");
      }
      if (dureeJours !== null && (!Number.isInteger(dureeJours) || dureeJours < 1)) throw new Error("DUREE_INVALIDE");
      if (debutStr && isNaN(new Date(debutStr).getTime())) throw new Error("DATE_INVALIDE");

      const updated = await appliquerNouvelleDureeCredit(tx, credit, {
        dureeJours, dateDebut: debutStr, montantTotal,
        garantie: body.garantie, observations: body.observations,
      });

      if (nouveauClientId !== null) {
        await tx.creditClient.update({ where: { id: creditId }, data: { clientId: nouveauClientId } });
      }

      // ── Effets sur les clients (crédit en cours uniquement) ─────────────────
      if (enCours && (montantTotal !== null || nouveauClientId !== null)) {
        const ancienSolde  = Number(credit.soldeRestant);
        const nouveauSolde = Number(updated.soldeRestant);
        const cible = nouveauClientId ?? credit.clientId;
        if (cible === credit.clientId) {
          const delta = Number((nouveauSolde - ancienSolde).toFixed(2));
          if (delta !== 0) await tx.client.update({ where: { id: cible }, data: { soldeActuel: { increment: delta } } });
        } else {
          if (ancienSolde !== 0) await tx.client.update({ where: { id: credit.clientId }, data: { soldeActuel: { decrement: ancienSolde } } });
          if (nouveauSolde !== 0) await tx.client.update({ where: { id: cible }, data: { soldeActuel: { increment: nouveauSolde } } });
        }
        if (montantTotal !== null) {
          await mettreAJourTransactionClient(tx, { sourceType: "CREDIT_CLIENT_OCTROI", sourceId: creditId }, { montant: montantTotal });
        }
      }

      // Le relevé du client suit le crédit (octroi, annulation, remboursements).
      if (nouveauClientId !== null) {
        const rembIds = credit.remboursements.map((r) => r.id);
        await tx.clientTransaction.updateMany({
          where: {
            clientId: credit.clientId,
            OR: [
              { sourceType: { in: ["CREDIT_CLIENT_OCTROI", "CREDIT_CLIENT_ANNULATION"] }, sourceId: creditId },
              ...(rembIds.length ? [{ sourceType: "REMBOURSEMENT_CREDIT", sourceId: { in: rembIds } }] : []),
            ],
          },
          data: { clientId: nouveauClientId },
        });
      }

      await auditLog(tx, userId, "MODIFICATION_CREDIT_CAISSIER", "CreditClient", creditId);

      // Changement sensible (montant ou client) fait en caisse → information Admin + RVC.
      if (montantTotal !== null || nouveauClientId !== null) {
        const auteur = `${session.user.prenom ?? ""} ${session.user.nom ?? ""}`.trim();
        const details: string[] = [];
        if (montantTotal !== null) details.push(`montant ${ancienTotal.toLocaleString("fr-FR")} → ${montantTotal.toLocaleString("fr-FR")} FCFA`);
        if (nouveauClientId !== null) {
          const nc = await tx.client.findUnique({ where: { id: nouveauClientId }, select: { nom: true, prenom: true } });
          details.push(`client ${credit.client.prenom} ${credit.client.nom} → ${nc?.prenom ?? ""} ${nc?.nom ?? ""}`.trim());
        }
        await notifyRoles(tx, ["RESPONSABLE_VENTE_CREDIT"], {
          titre: `Crédit ${credit.reference} modifié en caisse`,
          message: `${auteur || "Le caissier"} a modifié le crédit ${credit.reference} : ${details.join(" ; ")}.`,
          priorite: PrioriteNotification.HAUTE,
          actionUrl: "/dashboard/admin/credits",
        });
      }

      return tx.creditClient.findUnique({ where: { id: creditId } });
    });

    return NextResponse.json({ data: result });
  } catch (error: unknown) {
    if (error instanceof Error) {
      const map: Record<string, [string, number]> = {
        CREDIT_INTROUVABLE:    ["Crédit introuvable", 404],
        ACCES_REFUSE:          ["Ce crédit n'appartient pas à votre point de vente", 403],
        CREDIT_NON_MODIFIABLE: ["Un crédit rejeté ou annulé ne peut plus être modifié", 422],
        DUREE_INVALIDE:        ["La durée doit être d'au moins 1 jour", 400],
        DATE_INVALIDE:         ["Date de début invalide", 400],
        ECHEANCE_INVALIDE:     ["La date d'échéance doit être postérieure à la date de début", 400],
        MONTANT_INVALIDE:      ["Le montant total doit être positif", 400],
        MONTANT_INFERIEUR_REMBOURSE: ["Le nouveau montant est inférieur à ce que le client a déjà remboursé : corrigez ou supprimez d'abord les remboursements en trop.", 422],
        FINANCE_RIA:           ["Crédit financé par un portefeuille RIA : montant et client non modifiables en caisse.", 422],
        CLIENT_INTROUVABLE:    ["Client introuvable", 404],
        CLIENT_HORS_PDV:       ["Ce client n'est pas rattaché à votre point de vente", 403],
        CLIENT_LIE_CC:         ["Ce crédit est réglé ou prélevé via le compte courant du client : changement de client impossible en caisse.", 422],
      };
      if (map[error.message]) {
        const [msg, status] = map[error.message];
        return NextResponse.json({ error: msg }, { status });
      }
    }
    console.error("PATCH /api/caissier/credits/[id]", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

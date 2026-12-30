import { NextResponse } from "next/server";
import { MemberStatus, NiveauRisque, Prisma, PrioriteNotification, Role, StatutCredit } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { debutDonneesVisibles, masquerCreditsSoldes } from "@/lib/exerciceMasque";
import { getRVCSession } from "@/lib/authRVC";
import { montantJournalierArrondi } from "@/lib/echeancierCredit";
import { chargerParametrageCC, preleverCompteCourant, extraireMetaRequete } from "@/lib/compteCourant";
import { getFidelite } from "@/lib/fidelite";
import { tariferLigne } from "@/lib/venteTarification";
import { estFormuleValide, dureeJoursPourFormule, remunerationFormule, montantCreditReel, decomposerSoldeCredit } from "@/lib/formuleCredit";
import { conditionsNomPrenom } from "@/lib/clientNameSearch";
import { notifyGestionnaires, ROLES_COMPTABLES } from "@/lib/notifications";
import { randomUUID } from "crypto";
  
/**  
 * ==========================
 * GET /api/admin/credits
 * ==========================
 * Liste paginée des crédits (filtres : statut, clientId, pointDeVenteId, search)
 */
export async function GET(req: Request) {
  try {
    const session = await getRVCSession();
    if (!session) return NextResponse.json({ message: "Accès refusé" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const page    = Math.max(1, Number(searchParams.get("page")  || 1));
    const limit   = Math.max(1, Number(searchParams.get("limit") || 20));
    const skip    = (page - 1) * limit;
    const search  = (searchParams.get("search") || "").trim();
    const statut  = searchParams.get("statut") as StatutCredit | null;
    const clientId       = searchParams.get("clientId")       ? Number(searchParams.get("clientId"))       : null;
    const pointDeVenteId = searchParams.get("pointDeVenteId") ? Number(searchParams.get("pointDeVenteId")) : null;
    // Filtre par agent terrain (portefeuille client) : Client.agentTerrainId,
    // pas de champ direct sur CreditClient.
    const agentId = searchParams.get("agentId") ? Number(searchParams.get("agentId")) : null;

    // Filtres communs à la liste ET à l'agrégat par statut (hors `statut` lui-même,
    // qui ne doit pas restreindre l'agrégat : les cartes KPI affichent tous les statuts).
    const whereBase: Prisma.CreditClientWhereInput = {
      ...(clientId     && { clientId }),
      ...(pointDeVenteId && { pointDeVenteId }),
      ...(agentId      && { client: { agentTerrainId: agentId } }),
      ...(search && {
        OR: [
          { reference: { contains: search, mode: "insensitive" } },
          {
            client: {
              OR: [
                ...conditionsNomPrenom(search),
                { telephone: { contains: search, mode: "insensitive" } },
                { codeClient: { contains: search, mode: "insensitive" } },
              ],
            },
          },
        ],
      }),
    };
    // Recherche ciblée sur un client : son historique complet reste consultable.
    if (!clientId) masquerCreditsSoldes(whereBase, await debutDonneesVisibles());
    const where: Prisma.CreditClientWhereInput = {
      ...whereBase,
      ...(statut && { statut }),
    };

    const [credits, total, creditsPourMois, statsGroup] = await Promise.all([
      prisma.creditClient.findMany({
        where,
        skip,
        take: limit,
        // Trié par date de début : même clé que le regroupement par mois, pour
        // que les crédits d'un mois se suivent au lieu d'être éparpillés entre pages.
        orderBy: [{ dateDebut: "desc" }, { id: "desc" }],
        select: {
          id: true, reference: true, statut: true,
          montantTotal: true, montantRembourse: true, soldeRestant: true,
          dureeJours: true, dateDebut: true, dateEcheanceFin: true,
          montantJournalier: true, tauxPenalite: true, delaiGraceJours: true,
          fraisDossier: true, reductionFideliteFrais: true, assurance: true, autresFrais: true, fraisLivraison: true, tauxInteret: true, montantInteret: true,
          garantie: true, observations: true, gestionnaireCreditId: true, dateValidation: true,
          garantNom: true, garantTelephone: true, garantAdresse: true, garantTypeGarantie: true, garantValeurEstimee: true,
          createdAt: true, updatedAt: true,
          client: {
            select: {
              id: true, nom: true, prenom: true, codeClient: true, telephone: true, segment: true,
              tags: { select: { tag: { select: { id: true, nom: true, couleur: true } } } },
              compteFidelite: { select: { niveau: true } },
            },
          },
          creePar:  { select: { id: true, nom: true, prenom: true } },
          validePar: { select: { id: true, nom: true, prenom: true } },
          _count: { select: { lignes: true, echeances: true, remboursements: true } },
        },
      }),
      prisma.creditClient.count({ where }),
      // Agrégat mensuel sur TOUS les crédits du filtre courant (indépendant de la
      // pagination) : les sous-totaux par mois affichés en tête de groupe doivent
      // refléter l'ensemble des crédits du mois, pas seulement la page visible.
      prisma.creditClient.findMany({
        where,
        select: { dateDebut: true, montantTotal: true, montantInteret: true, montantRembourse: true },
      }),
      // Totaux par statut (tous statuts, indépendant du filtre `statut` en cours) —
      // alimente les cartes KPI de /dashboard/admin/credits ; scopé aux mêmes
      // filtres client/PDV/agent/recherche que la liste, via whereBase.
      prisma.creditClient.findMany({
        where: whereBase,
        // Agrégé en JS : le solde « réel » (hors 16ème/31ème restant dû) n'est pas une somme SQL.
        select: { statut: true, montantTotal: true, montantInteret: true, soldeRestant: true },
      }),
    ]);

    // Regroupement par mois (clé "YYYY-MM", identique à lib/groupByMonth côté client).
    // Calculé en UTC pour ne pas dépendre du fuseau du serveur.
    // total = montant émis du mois · rembourse = déjà remboursé sur ces crédits.
    const parMoisMap = new Map<string, { total: number; rembourse: number; count: number }>();
    for (const c of creditsPourMois) {
      const d = c.dateDebut ? new Date(c.dateDebut) : null;
      const valid = d != null && !isNaN(d.getTime());
      const key = valid
        ? `${d!.getUTCFullYear()}-${String(d!.getUTCMonth() + 1).padStart(2, "0")}`
        : "0000-00";
      const e = parMoisMap.get(key) ?? { total: 0, rembourse: 0, count: 0 };
      e.total += montantCreditReel(c);
      e.rembourse += Number(c.montantRembourse);
      e.count += 1;
      parMoisMap.set(key, e);
    }
    const parMois: Record<string, { total: number; rembourse: number; count: number }> = Object.fromEntries(parMoisMap);

    // Totaux par statut, tous les statuts initialisés à zéro même sans crédit
    // (pour que les cartes KPI ne "disparaissent" pas selon le filtre agent/PDV).
    const statsParStatut: Record<string, { nb: number; montantTotal: number; soldeRestant: number }> = Object.fromEntries(
      Object.values(StatutCredit).map((s) => [s, { nb: 0, montantTotal: 0, soldeRestant: 0 }])
    );
    // Montants réels, hors rémunération 16ème/31ème (cf. montantCreditReel / decomposerSoldeCredit).
    for (const c of statsGroup) {
      const s = statsParStatut[c.statut];
      s.nb += 1;
      s.montantTotal += montantCreditReel(c);
      s.soldeRestant += decomposerSoldeCredit(c).soldeReel;
    }

    return NextResponse.json({
      data: credits,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), parMois, statsParStatut },
    });
  } catch (error) {
    console.error("GET /api/admin/credits", error);
    return NextResponse.json({ message: "Erreur lors de la récupération des crédits" }, { status: 500 });
  }
}

/**
 * ==========================
 * POST /api/admin/credits
 * ==========================
 * Créer un nouveau crédit (statut initial : EN_ATTENTE_VALIDATION)
 *
 * Body: {
 *   clientId, pointDeVenteId?,
 *   lignes: [{ produitId?, produitNom, quantite, prixUnitaire, remise? }],
 *   dureeJours, dateDebut,
 *   tauxPenalite?, garantie?, observations?
 * }
 */
export async function POST(req: Request) {
  try {
    const session = await getRVCSession();
    if (!session) return NextResponse.json({ message: "Accès refusé" }, { status: 403 });

    const body = await req.json();
    const {
      clientId, pointDeVenteId,
      lignes,
      formule, dateDebut,
      tauxPenalite, garantie, observations,
      fraisDossier, assurance, autresFrais, fraisLivraison, delaiGraceJours,
      garantNom, garantTelephone, garantAdresse, garantTypeGarantie, garantValeurEstimee,
    } = body;

    // ── Validation de base ────────────────────────────────────────────────────
    if (!clientId || !lignes?.length || !dateDebut) {
      return NextResponse.json(
        { message: "Champs obligatoires manquants (clientId, lignes, dateDebut)" },
        { status: 400 }
      );
    }
    // Formule commerciale obligatoire (module POPC) : détermine la durée et la
    // collecte de rémunération (16ème / 31ème). QUINZAINE → 16 échéances, TRENTAINE → 31.
    if (!estFormuleValide(formule)) {
      return NextResponse.json({ message: "Formule requise : QUINZAINE ou TRENTAINE" }, { status: 400 });
    }
    const dureeJours = dureeJoursPourFormule(formule);

    // Apport via compte courant (CDC §8) : réduit le montant financé (« reste à crédit »).
    const ccMontantDemande = Math.max(0, Number(body.montantCompteCourant) || 0);
    const paramCC = ccMontantDemande > 0 ? await chargerParametrageCC() : null;
    const { ip: ipReq, userAgent } = extraireMetaRequete(req);

    // Avantages fidélité (CDC §19.D) : réduction des frais de dossier + priorité
    // crédit selon le niveau du client. Lu hors transaction (état stable).
    const fidelite = await getFidelite(Number(clientId));
    const reductionPct = fidelite.avantages.reductionFraisDossier;
    const clientPrioritaire = fidelite.avantages.prioriteCredit;

    const result = await prisma.$transaction(async (tx) => {
      // ── Vérifier le client ────────────────────────────────────────────────
      const client = await tx.client.findUnique({
        where: { id: Number(clientId) },
        select: {
          id: true, nom: true, prenom: true,
          etat: true, niveauRisque: true,
          
        },
      });
      if (!client) throw new Error("CLIENT_INTROUVABLE");

      // ── Règles d'éligibilité ──────────────────────────────────────────────
      if (client.etat !== MemberStatus.ACTIF) {
        throw new Error("CLIENT_INACTIF");
      }
      
      if (client.niveauRisque === NiveauRisque.CRITIQUE) {
        const creditEnRetard = await tx.creditClient.findFirst({
          where: { clientId: client.id, statut: StatutCredit.EN_RETARD },
          select: { id: true },
        });
        if (creditEnRetard) throw new Error("CLIENT_CRITIQUE_EN_RETARD");
      }

      // ── Calcul du montant total ───────────────────────────────────────────
      // Prix CRÉDIT résolu depuis le catalogue (§4) pour les produits référencés —
      // autoritaire (§15) ; les produits saisis libres gardent le prix fourni.
      const lignesCalculees = await Promise.all((lignes as {
        produitId?: number;
        produitNom: string;
        quantite: number;
        prixUnitaire: number;
        remise?: number;
      }[]).map(async (l) => {
        const qte = Number(l.quantite);
        const rem = Number(l.remise || 0);
        let pu    = Number(l.prixUnitaire);
        if (l.produitId) {
          const produit = await tx.produit.findUnique({
            where: { id: Number(l.produitId) },
            select: { id: true, prixUnitaire: true, categorieId: true, familleId: true, marqueId: true },
          });
          if (produit) {
            const tarif = await tariferLigne(produit, qte, { pointDeVenteId: pointDeVenteId ? Number(pointDeVenteId) : null, aCredit: true });
            pu = tarif.prixUnitaire;
          }
        }
        const montantLigne = Number((pu * qte - rem).toFixed(2));
        return { ...l, qte, pu, rem, montantLigne };
      }));

      // Valeur des produits (somme des lignes) + frais/assurance/intérêts = montant total à rembourser.
      const valeurProduits = Number(
        lignesCalculees.reduce((s, l) => s + l.montantLigne, 0).toFixed(2)
      );
      if (valeurProduits <= 0) throw new Error("MONTANT_INVALIDE");

      // Frais de dossier : réduction fidélité (CDC §19.D) appliquée sur le montant brut saisi.
      const fraisDossierBrut = Math.max(0, Number(fraisDossier ?? 0));
      const reductionFideliteFrais = reductionPct > 0
        ? Number((fraisDossierBrut * reductionPct / 100).toFixed(2))
        : 0;
      const fraisDossierN   = Number((fraisDossierBrut - reductionFideliteFrais).toFixed(2));
      const assuranceN      = Math.max(0, Number(assurance ?? 0));
      const autresFraisN    = Math.max(0, Number(autresFrais ?? 0));
      const fraisLivraisonN = Math.max(0, Number(fraisLivraison ?? 0));
      // Rémunération (CDC : 1 mise supplémentaire), auto-calculée depuis la formule
      // et intégrée au montant total. Remplace la saisie manuelle du taux d'intérêt.
      const montantInteret = remunerationFormule(valeurProduits, formule);
      const tauxInteretN = valeurProduits > 0
        ? Number((montantInteret / valeurProduits * 100).toFixed(4)) : 0;
      const montantTotal = Number(
        (valeurProduits + fraisDossierN + assuranceN + autresFraisN + fraisLivraisonN + montantInteret).toFixed(2)
      );

      // Apport CC (CDC §8) : le crédit ne finance que le reste (achat − apport CC).
      const apportCC = Math.min(ccMontantDemande, montantTotal);
      if (apportCC > 0 && montantTotal - apportCC <= 0) throw new Error("CC_COUVRE_TOUT");
      const montantCredit = Number((montantTotal - apportCC).toFixed(2));

      // ── Calcul échéancier (stocké, échéances générées à la validation) ────
      const duree = Number(dureeJours);
      const debut = new Date(dateDebut);
      const montantJournalier = montantJournalierArrondi(montantCredit, duree);
      const dateEcheanceFin   = new Date(debut);
      dateEcheanceFin.setDate(dateEcheanceFin.getDate() + duree);

      // ── Référence unique ─────────────────────────────────────
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");

      const reference = `CRD-${dateStr}-${randomUUID()
        .replace(/-/g, "")
        .slice(0, 12)
        .toUpperCase()}`;

      // ── Réservation de stock (EN_ATTENTE_VALIDATION) ─────────────────────
      // Incrémenter quantiteReservee pour bloquer le stock en attente de validation
      if (pointDeVenteId) {
        for (const l of lignesCalculees) {
          if (!l.produitId) continue;
          await tx.stockSite.upsert({
            where: {
              produitId_pointDeVenteId: {
                produitId:      Number(l.produitId),
                pointDeVenteId: Number(pointDeVenteId),
              },
            },
            update: { quantiteReservee: { increment: l.qte } },
            create: {
              produitId:       Number(l.produitId),
              pointDeVenteId:  Number(pointDeVenteId),
              quantite:        0,
              quantiteReservee: l.qte,
            },
          });
        }
      }

      // ── Création du crédit ────────────────────────────────────────────────
      const credit = await tx.creditClient.create({
        data: {
          reference,
          clientId: client.id,
          pointDeVenteId: pointDeVenteId ? Number(pointDeVenteId) : null,
          statut: StatutCredit.EN_ATTENTE_VALIDATION,
          formule,
          montantTotal: montantCredit,
          montantRembourse: 0,
          soldeRestant: montantCredit,
          apportCompteCourant: apportCC,
          dureeJours: duree,
          dateDebut: debut,
          dateEcheanceFin,
          montantJournalier,
          fraisDossier:   fraisDossierN,
          reductionFideliteFrais,
          assurance:      assuranceN,
          autresFrais:    autresFraisN,
          fraisLivraison: fraisLivraisonN,
          tauxInteret:    tauxInteretN,
          montantInteret,
          tauxPenalite: tauxPenalite != null ? Number(tauxPenalite) : 0,
          delaiGraceJours: delaiGraceJours != null ? Math.max(0, Number(delaiGraceJours)) : 0,
          garantie: garantie || null,
          garantNom:           garantNom || null,
          garantTelephone:     garantTelephone || null,
          garantAdresse:       garantAdresse || null,
          garantTypeGarantie:  garantTypeGarantie || null,
          garantValeurEstimee: garantValeurEstimee != null ? Math.max(0, Number(garantValeurEstimee)) : 0,
          observations: observations || null,
          creeParId: Number(session.user.id),
          // Attribution marketing (CDC §85) — campagne active choisie manuellement au crédit.
          campagneId: body.campagneId ? Number(body.campagneId) : null,
          lignes: {
            create: lignesCalculees.map((l) => ({
              produitId:        l.produitId ? Number(l.produitId) : null,
              produitNom:       l.produitNom,
              produitNomSaisi:  l.produitNom,
              quantite:         l.qte,
              prixUnitaire:     l.pu,
              remise:           l.rem,
              montantLigne:     l.montantLigne,
              statut:           "EN_ATTENTE" as const,
              estNouveauProduit: !l.produitId,
              pointDeVenteId:   pointDeVenteId ? Number(pointDeVenteId) : null,
            })),
          },
        },
      });

      // ── Apport compte courant (CDC §8) : débite le CC de la part réglée ────
      if (apportCC > 0 && paramCC) {
        await preleverCompteCourant(tx, {
          clientId: client.id, montant: apportCC, nature: "PAIEMENT_COMPTANT",
          creditId: credit.id, refLibelle: `Apport crédit ${reference}`,
          userId: Number(session.user.id), ip: ipReq, userAgent, param: paramCC,
        });
      }

      // ── Audit log ─────────────────────────────────────────────────────────
      await tx.auditLog.create({
        data: {
          action: "CREATION_CREDIT",
          entite: "CreditClient",
          entiteId: credit.id,
          userId: Number(session.user.id),
          ...(reductionFideliteFrais > 0
            ? { details: { fidelite: fidelite.niveau, reductionFraisDossier: reductionFideliteFrais, reductionPct } }
            : {}),
        },
      });

      // ── Notifications ──────────────────────────────────────────────────────
      // Priorité fidélité (CDC §19.D) : signalée aux valideurs pour traitement prioritaire.
      const mentionFidelite =
        (clientPrioritaire ? ` ⭐ Client prioritaire (fidélité ${fidelite.niveau})` : "") +
        (reductionFideliteFrais > 0 ? ` — réduction frais de dossier ${reductionPct}% (−${reductionFideliteFrais.toLocaleString("fr-FR")} FCFA)` : "");
      const msgNotif = `Un crédit de ${montantCredit.toLocaleString("fr-FR")} FCFA a été créé pour ${client.prenom} ${client.nom} (${reference})${apportCC > 0 ? ` (apport compte courant : ${apportCC.toLocaleString("fr-FR")} FCFA)` : ""}.${mentionFidelite} En attente de validation.`;

      // Admins → page admin
      const admins = await tx.user.findMany({
        where: { role: { in: [Role.ADMIN, Role.SUPER_ADMIN] } },
        select: { id: true },
      });
      if (admins.length > 0) {
        await tx.notification.createMany({
          data: admins.map((u) => ({
            userId:   u.id,
            titre:    "Nouveau crédit en attente de validation",
            message:  msgNotif,
            priorite: PrioriteNotification.HAUTE,
            actionUrl: `/dashboard/admin/credits`,
          })),
        });
      }

      // Gestionnaires du PDV (RVC, RPV…) → leur page dédiée
      if (pointDeVenteId) {
        const adminIds = new Set(admins.map((u) => u.id));
        const pdvGest = await tx.gestionnaireAffectation.findMany({
          where: { pointDeVenteId: Number(pointDeVenteId), actif: true },
          select: { userId: true },
        });
        const pdvNonAdmins = pdvGest.filter((g) => !adminIds.has(g.userId));
        if (pdvNonAdmins.length > 0) {
          await tx.notification.createMany({
            data: pdvNonAdmins.map((g) => ({
              userId:   g.userId,
              titre:    "Nouveau crédit en attente de validation",
              message:  msgNotif,
              priorite: PrioriteNotification.HAUTE,
              actionUrl: `/dashboard/user/responsablesVenteCredit/credits`,
            })),
          });
        }
      }

      // Créance créée : le comptable suit les dettes clients
      await notifyGestionnaires(tx, ROLES_COMPTABLES, {
        titre:    "Nouveau crédit client (créance)",
        message:  msgNotif,
        priorite: PrioriteNotification.NORMAL,
        actionUrl: "/dashboard/user/comptables/journaux",
      });

      return credit;   
    });   

    return NextResponse.json({ data: result }, { status: 201 });
  } catch (error: unknown) {
    console.error("POST /api/admin/credits", error);
    if (error instanceof Error) {
      const map: Record<string, [string, number]> = {
        CLIENT_INTROUVABLE:      ["Client introuvable", 404],
        CLIENT_INACTIF:          ["Ce client n'est pas actif", 422],
        
        CLIENT_CRITIQUE_EN_RETARD: ["Client en risque CRITIQUE avec un crédit en retard", 422],
        MONTANT_INVALIDE:        ["Le montant total des lignes doit être positif", 400],
        CC_COUVRE_TOUT:          ["Le compte courant couvre la totalité de l'achat : enregistrez plutôt une vente comptant (100% CC)", 422],
        CC_ABSENT:               ["Ce client n'a pas de compte courant", 422],
        CC_INACTIF:              ["Le compte courant du client n'est pas actif", 422],
        CC_SOLDE_INSUFFISANT:    ["Solde du compte courant insuffisant pour cet apport", 422],
      };
      if (map[error.message]) {
        const [msg, status] = map[error.message];
        return NextResponse.json({ message: msg }, { status });
      }
    }
    return NextResponse.json({ message: "Erreur lors de la création du crédit" }, { status: 500 });
  }
}

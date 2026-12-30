import { NextResponse } from "next/server";
import { Prisma, PrioriteNotification } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { debutDonneesVisibles, masquerExercicesClos } from "@/lib/exerciceMasque";
import { getCaissierSession } from "@/lib/authCaissier";
import { notifyAdminsEtComptables, auditLog } from "@/lib/notifications";
import { ecritureOperationCaisse } from "@/lib/comptabilite/moteur";

function genRef(prefix: string): string {
  const d   = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}`;
}

/**
 * GET /api/caissier/operations
 * Params: sessionId?, type?, page?, limit?
 */
export async function GET(req: Request) {
  try {
    const auth = await getCaissierSession();
    if (!auth) return NextResponse.json({ message: "Accès refusé" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const sessionId  = searchParams.get("sessionId") ? parseInt(searchParams.get("sessionId")!) : undefined;
    const type       = searchParams.get("type") as "ENCAISSEMENT" | "DECAISSEMENT" | null;
    const page       = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
    const limit      = Math.min(500, parseInt(searchParams.get("limit") ?? "20"));
    const aujourdHui = searchParams.get("aujourdHui") === "true";

    const userId  = parseInt(auth.user.id);
    const isAdmin = auth.user.role === "ADMIN" || auth.user.role === "SUPER_ADMIN";

    // Restriction au périmètre du caissier (via sa session)
    const sessionScope = isAdmin ? {} : { session: { caissierId: userId } };

    const where: Record<string, unknown> = { ...sessionScope };
    if (sessionId) where.sessionId = sessionId;
    if (type)      where.type      = type;
    if (aujourdHui) {
      const now = new Date();
      where.createdAt = {
        gte: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0),
        lte: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999),
      };
    }

    if (!sessionId) masquerExercicesClos(where, "createdAt", await debutDonneesVisibles());

    // Totaux du jour pour le périmètre du caissier
    const now        = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay   = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const todayWhere: Record<string, unknown> = { ...sessionScope, createdAt: { gte: startOfDay, lte: endOfDay } };
    if (sessionId) todayWhere.sessionId = sessionId;

    const [operations, total, totalEncaissDuJour, totalDecaissDuJour] = await Promise.all([
      prisma.operationCaisse.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip:    (page - 1) * limit,
        take:    limit,
        // Fiche de décaissement rattachée (le caissier crée puis imprime la fiche après sa sortie)
        include: {
          ficheDecaissement: { select: { id: true, reference: true, statut: true } },
          beneficiaire: { select: { id: true, nom: true, prenom: true } },
        },
      }),
      prisma.operationCaisse.count({ where }),
      prisma.operationCaisse.aggregate({
        _sum: { montant: true },
        where: { ...todayWhere, type: "ENCAISSEMENT" },
      }),
      prisma.operationCaisse.aggregate({
        _sum: { montant: true },
        where: { ...todayWhere, type: "DECAISSEMENT" },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: operations.map((op) => ({
        ...op,
        montant:   Number(op.montant),
        createdAt: op.createdAt.toISOString(),
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      totalsJour: {
        encaissements: Number(totalEncaissDuJour._sum.montant ?? 0),
        decaissements: Number(totalDecaissDuJour._sum.montant ?? 0),
      },
    });
  } catch (error) {
    console.error("GET /api/caissier/operations error:", error);
    return NextResponse.json({ success: false, message: "Erreur serveur" }, { status: 500 });
  }
}

/**
 * POST /api/caissier/operations
 * Body: { type, mode?, categorie?, montant, motif }
 */
export async function POST(req: Request) {
  try {
    const auth = await getCaissierSession();
    if (!auth) return NextResponse.json({ message: "Accès refusé" }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const { type, mode, categorie, motif } = body;
    const montant = Number(body.montant);

    if (!["ENCAISSEMENT", "DECAISSEMENT"].includes(type)) {
      return NextResponse.json({ message: "Type invalide" }, { status: 400 });
    }
    if (!montant || montant <= 0) {
      return NextResponse.json({ message: "Montant invalide" }, { status: 400 });
    }
    if (!motif || typeof motif !== "string" || !motif.trim()) {
      return NextResponse.json({ message: "Motif requis" }, { status: 400 });
    }
    if (type === "ENCAISSEMENT" && !["ESPECES", "VIREMENT", "CHEQUE"].includes(mode)) {
      return NextResponse.json({ message: "Mode de paiement invalide" }, { status: 400 });
    }
    if (type === "DECAISSEMENT" && !["SALAIRE", "AVANCE", "FOURNISSEUR", "CARBURANT", "AUTRE"].includes(categorie)) {
      return NextResponse.json({ message: "Catégorie invalide" }, { status: 400 });
    }

    const operateurId  = parseInt(auth.user.id);
    const isAdmin      = auth.user.role === "ADMIN" || auth.user.role === "SUPER_ADMIN";

    // Membre bénéficiaire (facultatif, décaissements uniquement) : repris sur la fiche de décaissement.
    let beneficiaireId: number | null = null;
    if (type === "DECAISSEMENT" && body.beneficiaireId) {
      const membre = await prisma.user.findUnique({ where: { id: Number(body.beneficiaireId) }, select: { id: true } });
      if (!membre) return NextResponse.json({ message: "Bénéficiaire introuvable" }, { status: 400 });
      beneficiaireId = membre.id;
    }

    // Récupère la session active du caissier connecté uniquement
    const sessionActive = await prisma.sessionCaisse.findFirst({
      where: {
        statut: { in: ["OUVERTE", "SUSPENDUE"] },
        ...(isAdmin ? {} : { caissierId: operateurId }),
      },
      orderBy: { createdAt: "desc" },
    });
    if (!sessionActive) {
      return NextResponse.json({ message: "Aucune session de caisse ouverte. Ouvrez d'abord la caisse." }, { status: 409 });
    }

    const prefix = type === "ENCAISSEMENT" ? "ENC" : "DEC";
    const operateurNom = auth.user.name ?? `${auth.user.prenom} ${auth.user.nom}`;

    const operation = await prisma.$transaction(async (tx) => {
      const op = await tx.operationCaisse.create({
        data: {
          sessionId:    sessionActive.id,
          type,
          origine:      "SAISIE_MANUELLE",
          mode:         type === "ENCAISSEMENT" ? mode : null,
          categorie:    type === "DECAISSEMENT" ? categorie : null,
          beneficiaireId,
          montant:      new Prisma.Decimal(montant),
          motif:        motif.trim(),
          reference:    genRef(prefix),
          operateurNom,
          operateurId,
        },
      });

      // Écriture comptable (BROUILLON) de l'opération, dans la même transaction : encaissement
      // Dr Trésorerie / Cr 411 ; décaissement Dr charge (selon catégorie) / Cr Trésorerie.
      // Best-effort : sans compte/exercice ouvert, l'opération de caisse n'est jamais bloquée.
      await ecritureOperationCaisse(tx, {
        source: "CAISSE", operationId: op.id, type, categorie: type === "DECAISSEMENT" ? categorie : null,
        montant, motif: motif.trim(), modePaiement: type === "ENCAISSEMENT" ? mode : null,
        userId: operateurId, pointDeVenteId: sessionActive.pointDeVenteId,
      });

      await auditLog(tx, operateurId, `${type}_CAISSE`, "OperationCaisse", op.id);

      // Chaque entrée / sortie de caisse manuelle est à contrôler par le comptable (pièce
      // justificative + écriture en brouillon à valider) ; l'admin en est aussi informé.
      await notifyAdminsEtComptables(tx, {
        titre:    type === "DECAISSEMENT" ? `Décaissement caisse — ${categorie}` : `Encaissement caisse — ${mode}`,
        message:  `${operateurNom} a enregistré un ${type === "DECAISSEMENT" ? "décaissement" : "encaissement"} de ${montant.toLocaleString("fr-FR")} FCFA. Motif : ${motif.trim()}. Pièce justificative à contrôler et écriture à valider.`,
        priorite: PrioriteNotification.NORMAL,
        actionUrl: "/dashboard/user/caissiers",
      });

      return op;
    });

    return NextResponse.json(
      {
        success: true,
        message: type === "ENCAISSEMENT" ? "Encaissement enregistré" : "Décaissement enregistré",
        data: {
          ...operation,
          montant:   Number(operation.montant),
          createdAt: operation.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/caissier/operations error:", error);
    return NextResponse.json({ success: false, message: "Erreur serveur" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClotureExerciceSession } from "@/lib/authComptable";
import { cloturerExercice } from "@/lib/comptabilite/exercice";
import { auditLog, notifyRoles } from "@/lib/notifications";
import { getRequestMeta } from "@/lib/requestMeta";

type Ctx = { params: Promise<{ id: string }> };

const MESSAGES: Record<string, [string, number]> = {
  EXERCICE_INTROUVABLE: ["Exercice introuvable", 404],
  DEJA_CLOTURE: ["Cet exercice est déjà clôturé", 422],
  EXERCICE_NON_TERMINE: ["L'année n'est pas terminée : la clôture est possible à partir du 1er janvier suivant", 422],
  EXERCICE_ANTERIEUR_OUVERT: ["Un exercice précédent est encore ouvert : clôturez-le d'abord", 422],
  COMPTE_RESULTAT_MANQUANT: ["Clôture impossible : un compte de résultat (110, 119, 131 ou 132) manque ou est inactif dans le plan comptable", 422],
};

/**
 * POST /api/comptable/exercices/[id]/cloturer
 * Clôture définitive (CDC §31) : bloque si l'assistant de contrôles (§40) remonte
 * une anomalie bloquante, sinon détermine le résultat, le reporte à nouveau et
 * verrouille les 12 mois de l'année. Ouvert aux administrateurs, comptables et caissiers.
 * Body : { confirmation: annee, accepterNonValidees?: boolean }
 */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const session = await getClotureExerciceSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { id } = await params;
    const exercice = await prisma.exerciceComptable.findUnique({ where: { id: Number(id) } });
    if (!exercice) return NextResponse.json({ error: "Exercice introuvable" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as { confirmation?: number; accepterNonValidees?: boolean };
    if (Number(body.confirmation) !== exercice.annee) {
      return NextResponse.json({ error: `Saisissez ${exercice.annee} pour confirmer la clôture` }, { status: 400 });
    }

    // Irréversible : les écritures non validées resteraient définitivement hors du résultat.
    const nbNonValidees = await prisma.ecritureComptable.count({
      where: { statut: { in: ["BROUILLON", "A_CONTROLER"] }, date: { gte: exercice.dateDebut, lte: exercice.dateFin } },
    });
    if (nbNonValidees > 0 && !body.accepterNonValidees) {
      return NextResponse.json(
        { error: `${nbNonValidees} écriture(s) non validée(s) n'entreront pas dans le résultat : validez-les ou confirmez` },
        { status: 422 },
      );
    }

    const userId = Number(session.user.id);
    const meta = getRequestMeta(req);
    const result = await prisma.$transaction(async (tx) => {
      const r = await cloturerExercice(tx, exercice.annee, userId);
      if (r.controlesBloquants.length === 0) {
        await auditLog(tx, userId, "CLOTURE_EXERCICE", "ExerciceComptable", exercice.id, { annee: exercice.annee, resultatNet: r.resultatNet, nbNonValidees }, meta);
        await notifyRoles(tx, ["COMPTABLE", "CHEF_COMPTABLE", "CAISSIER"], {
          titre: `Exercice ${exercice.annee} clôturé`,
          message: `${session.user.prenom ?? ""} ${session.user.nom ?? ""} a clôturé l'exercice ${exercice.annee}. L'exercice ${exercice.annee + 1} est ouvert ; les données de ${exercice.annee} sont masquées et un administrateur peut les réafficher.`.trim(),
          priorite: "HAUTE",
        });
      }
      return r;
    }, { timeout: 60_000, maxWait: 10_000 });

    if (result.controlesBloquants.length > 0) {
      return NextResponse.json(
        { error: "Clôture bloquée par des anomalies non résolues", controles: result.controlesBloquants },
        { status: 422 },
      );
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error("POST /api/comptable/exercices/[id]/cloturer", error);
    if (error instanceof Error && MESSAGES[error.message]) {
      const [message, status] = MESSAGES[error.message];
      return NextResponse.json({ error: message }, { status });
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

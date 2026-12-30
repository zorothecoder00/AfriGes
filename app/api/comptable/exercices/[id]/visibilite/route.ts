import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/authAdmin";
import { definirMasqueExercice } from "@/lib/comptabilite/exercice";
import { auditLog } from "@/lib/notifications";
import { getRequestMeta } from "@/lib/requestMeta";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/comptable/exercices/[id]/visibilite — Body: { masque: boolean }
 * Masque ou réaffiche les données d'un exercice clôturé pour tout le monde.
 * Réservé aux administrateurs.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const session = await getAdminSession();
    if (!session) return NextResponse.json({ error: "Seul un administrateur peut changer l'affichage d'un exercice" }, { status: 403 });

    const { id } = await params;
    const { masque } = (await req.json()) as { masque?: unknown };
    if (typeof masque !== "boolean") return NextResponse.json({ error: "masque (booléen) requis" }, { status: 400 });

    const exercice = await prisma.exerciceComptable.findUnique({ where: { id: Number(id) }, select: { id: true, annee: true, statut: true } });
    if (!exercice) return NextResponse.json({ error: "Exercice introuvable" }, { status: 404 });
    if (exercice.statut !== "CLOTURE" && exercice.statut !== "ARCHIVE") {
      return NextResponse.json({ error: "Seul un exercice clôturé peut être masqué ou réaffiché" }, { status: 422 });
    }

    const meta = getRequestMeta(req);
    await prisma.$transaction(async (tx) => {
      await definirMasqueExercice(tx, exercice.annee, masque);
      await auditLog(tx, Number(session.user.id), masque ? "MASQUAGE_EXERCICE" : "AFFICHAGE_EXERCICE", "ExerciceComptable", exercice.id, { annee: exercice.annee }, meta);
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/comptable/exercices/[id]/visibilite", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

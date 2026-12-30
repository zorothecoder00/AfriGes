import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClotureExerciceSession } from "@/lib/authComptable";
import { construirePhotoExercice } from "@/lib/comptabilite/photoExercice";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/comptable/exercices/[id]/donnees
 * Données d'un exercice clôturé (bilan, résultat, activité), telles que figées à la
 * clôture. Toujours accessible à un administrateur ; aux comptables et caissiers
 * seulement si l'exercice a été réaffiché.
 */
export async function GET(_req: Request, { params }: Ctx) {
  try {
    const session = await getClotureExerciceSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { id } = await params;
    const exercice = await prisma.exerciceComptable.findUnique({
      where: { id: Number(id) },
      select: { annee: true, statut: true, masque: true, donneesCloture: true },
    });
    if (!exercice) return NextResponse.json({ error: "Exercice introuvable" }, { status: 404 });
    if (exercice.statut !== "CLOTURE" && exercice.statut !== "ARCHIVE") {
      return NextResponse.json({ error: "Cet exercice n'est pas clôturé" }, { status: 422 });
    }
    const estAdmin = session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
    if (exercice.masque && !estAdmin) {
      return NextResponse.json({ error: `L'exercice ${exercice.annee} est masqué. Un administrateur peut le réafficher.` }, { status: 403 });
    }

    // Exercice clôturé avant l'existence de la photo : recalculé à la demande.
    const figee = exercice.donneesCloture !== null;
    const data = figee ? exercice.donneesCloture : await construirePhotoExercice(prisma, exercice.annee);
    return NextResponse.json({ data, figee });
  } catch (error) {
    console.error("GET /api/comptable/exercices/[id]/donnees", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

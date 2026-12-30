import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { afriflowAutorise } from "@/lib/afriflow";
import { construirePhotoExercice } from "@/lib/comptabilite/photoExercice";

/**
 * GET /api/integrations/afriflow/exercices?annee=2026
 * État d'un exercice et, s'il est clôturé, ses données figées (bilan, compte de résultat, activité),
 * affichées en lecture seule dans « Clôture annuelle » d'AfriFlow. `masque` est transmis : AfriFlow
 * ne montre un exercice masqué qu'à ses administrateurs.
 * Sécurité : Authorization: Bearer <AFRIFLOW_ERP_SECRET>.
 */
export async function GET(req: Request) {
  if (!afriflowAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const annee = Number(new URL(req.url).searchParams.get("annee"));
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) {
    return NextResponse.json({ error: "annee attendue, ex. 2026" }, { status: 400 });
  }
  try {
    const exercice = await prisma.exerciceComptable.findUnique({
      where: { annee },
      select: { statut: true, masque: true, dateCloture: true, donneesCloture: true },
    });
    const cloture = exercice?.statut === "CLOTURE" || exercice?.statut === "ARCHIVE";
    return NextResponse.json({
      annee,
      statut: exercice?.statut ?? null,
      cloture,
      masque: exercice?.masque ?? false,
      clotureLe: exercice?.dateCloture ?? null,
      // Exercice clôturé avant l'existence de la photo : recalculé, comme dans l'écran d'AfriGes.
      photo: cloture ? (exercice?.donneesCloture ?? (await construirePhotoExercice(prisma, annee))) : null,
    });
  } catch (error) {
    console.error("GET /api/integrations/afriflow/exercices", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

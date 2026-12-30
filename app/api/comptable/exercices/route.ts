import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClotureExerciceSession } from "@/lib/authComptable";
import { ouvrirExercice } from "@/lib/comptabilite/exercice";
import { auditLog } from "@/lib/notifications";
import { getRequestMeta } from "@/lib/requestMeta";

/** GET /api/comptable/exercices — liste des exercices comptables (CDC §28-29). */
export async function GET() {
  try {
    const session = await getClotureExerciceSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const exercices = await prisma.exerciceComptable.findMany({
      orderBy: { annee: "desc" },
      omit: { donneesCloture: true },
      include: { cloturePar: { select: { nom: true, prenom: true } } },
    });
    const estAdmin = session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
    return NextResponse.json({ data: exercices, estAdmin });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

/** POST /api/comptable/exercices — Body: { annee } — ouvre l'exercice (idempotent). */
export async function POST(req: Request) {
  try {
    const session = await getClotureExerciceSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const body = await req.json();
    const { annee } = body as { annee?: number };
    if (!Number.isInteger(Number(annee)) || Number(annee) < 2020 || Number(annee) > new Date().getFullYear() + 1) {
      return NextResponse.json({ error: "Année invalide" }, { status: 400 });
    }

    const userId = Number(session.user.id);
    const meta = getRequestMeta(req);
    const exercice = await prisma.$transaction(async (tx) => {
      const ex = await ouvrirExercice(tx, Number(annee));
      await auditLog(tx, userId, "OUVERTURE_EXERCICE", "ExerciceComptable", ex.id, { annee: Number(annee) }, meta);
      return ex;
    });
    return NextResponse.json({ data: exercice }, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

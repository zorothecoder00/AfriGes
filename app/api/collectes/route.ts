import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { debutDonneesVisibles, masquerExercicesClos } from "@/lib/exerciceMasque";
import { getAuthSession } from "@/lib/auth";
import { getComptableSession } from "@/lib/authComptable";

/**
 * GET /api/collectes?agentId=&limit=
 * Historique des fiches journalières de collecte (une par CollecteJournaliere, hors annulées) :
 * l'agent ne voit que les siennes ; comptable/admin voient tout (filtre agentId facultatif).
 */
export async function GET(req: Request) {
  try {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 30));
    const voitTout = !!(await getComptableSession());
    const agentId = voitTout
      ? (searchParams.get("agentId") ? Number(searchParams.get("agentId")) : undefined)
      : parseInt(session.user.id);

    const where: Prisma.CollecteJournaliereWhereInput = { statut: { not: "ANNULEE" }, ...(agentId ? { agentId } : {}) };
    masquerExercicesClos(where, "dateCollecte", await debutDonneesVisibles(), ["EN_COURS"]);

    const collectes = await prisma.collecteJournaliere.findMany({
      where,
      orderBy: { dateCollecte: "desc" },
      take: limit,
      select: {
        id: true, reference: true, dateCollecte: true, statut: true, montantPrevu: true, montantCollecte: true,
        agent: { select: { nom: true, prenom: true } },
        _count: { select: { lignes: { where: { montantCollecte: { gt: 0 } } } } },
      },
    });
    return NextResponse.json({ data: collectes });
  } catch (error) {
    console.error("GET /collectes:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

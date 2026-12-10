import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { siteAfrisimeAutorise } from "@/lib/siteAfrisime";
import { PREFIXE_WEB } from "@/lib/siteAfrisimeCommandes";

/**
 * GET /api/integrations/site-afrisime/tableau-de-bord?jours=30
 * Suivi des commandes de la boutique en ligne (bons « WEB-… ») dans AfriGes, en lecture seule,
 * pour le tableau de bord « Liaisons » du back-office du site.
 * Sécurité : Authorization: Bearer <SITE_AFRISIME_ERP_SECRET>.
 */
export async function GET(req: Request) {
  if (!siteAfrisimeAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const jours = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("jours")) || 30));
  const depuis = new Date(Date.now() - jours * 86_400_000);
  const web = { reference: { startsWith: PREFIXE_WEB } };

  try {
    const [parStatut, visees, aValider, horsCatalogue] = await Promise.all([
      prisma.commandeClient.groupBy({
        by: ["statut"],
        where: { ...web, createdAt: { gte: depuis } },
        _count: { _all: true },
        _sum: { totalTTC: true },
      }),
      prisma.commandeClient.findMany({
        where: { ...web, createdAt: { gte: depuis }, dateVisaResponsable: { not: null } },
        select: { createdAt: true, dateVisaResponsable: true },
      }),
      prisma.commandeClient.findMany({
        where: { ...web, statut: { in: ["SOUMISE", "EN_VALIDATION"] } },
        select: {
          reference: true,
          totalTTC: true,
          createdAt: true,
          client: { select: { nom: true, prenom: true } },
          _count: { select: { lignes: { where: { produitId: null } } } },
        },
        orderBy: { createdAt: "asc" },
        take: 10,
      }),
      prisma.ligneCommandeClient.count({
        where: { produitId: null, commande: { ...web, statut: { notIn: ["REJETEE", "ANNULEE"] } } },
      }),
    ]);
    const delais = visees.map((c) => (c.dateVisaResponsable!.getTime() - c.createdAt.getTime()) / 3_600_000).filter((h) => h >= 0);
    return NextResponse.json({
      jours,
      commandes: parStatut.map((s) => ({ statut: s.statut, nombre: s._count._all, montant: Number(s._sum.totalTTC ?? 0) })),
      delaiValidationHeures: delais.length ? Math.round((delais.reduce((a, b) => a + b, 0) / delais.length) * 10) / 10 : null,
      lignesHorsCatalogue: horsCatalogue,
      aValider: aValider.map((c) => ({
        reference: c.reference,
        client: `${c.client.prenom} ${c.client.nom}`.trim(),
        montant: Number(c.totalTTC),
        depuis: c.createdAt.toISOString(),
        horsCatalogue: c._count.lignes,
      })),
    });
  } catch (error) {
    console.error("GET /api/integrations/site-afrisime/tableau-de-bord", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

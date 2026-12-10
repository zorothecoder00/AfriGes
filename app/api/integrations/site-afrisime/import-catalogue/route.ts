import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { siteAfrisimeAutorise } from "@/lib/siteAfrisime";
import { importerCatalogue, type LigneImport } from "@/lib/catalogueImportServer";

/**
 * POST /api/integrations/site-afrisime/import-catalogue
 * Création en lot des produits du catalogue AfriSime (Togo) depuis l'équipe du site, avec la même
 * logique que l'import des administrateurs (codes PRD-…, référentiels, historique des prix, audit).
 * Garde-fous : création seule (rien n'est modifié), statut imposé « En attente » (non commercialisé
 * tant qu'un administrateur ne l'a pas passé « Actif »), noms déjà présents ignorés.
 * Sécurité : Authorization: Bearer <SITE_AFRISIME_ERP_SECRET>.
 * Corps : { mode: "dry-run" | "apply", rows: [{ nom, prixUnitaire, description?, famille?, categorie?, uniteVente? }] }
 */
export async function POST(req: Request) {
  if (!siteAfrisimeAutorise(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { mode?: string; rows?: LigneImport[] } | null;
  if (!body || !Array.isArray(body.rows) || !body.rows.length) return NextResponse.json({ error: "Aucune ligne" }, { status: 400 });

  // Auteur des créations (journal d'audit, historique des prix) : le premier super administrateur.
  const auteur =
    (await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" }, select: { id: true }, orderBy: { id: "asc" } })) ??
    (await prisma.user.findFirst({ where: { role: "ADMIN" }, select: { id: true }, orderBy: { id: "asc" } }));
  if (!auteur) return NextResponse.json({ error: "Aucun administrateur pour porter l'import" }, { status: 503 });

  // Seuls ces champs sont acceptés (pas de code produit, de prix d'achat ni de statut libre).
  const champs = ["nom", "prixUnitaire", "description", "famille", "categorie", "uniteVente"] as const;
  const rows = body.rows.slice(0, 2000).map((r) => Object.fromEntries(champs.filter((c) => r[c] != null).map((c) => [c, String(r[c]).slice(0, 500)])));

  try {
    const data = await importerCatalogue({
      rows,
      apply: body.mode === "apply",
      cle: "codeProduit",
      userId: auteur.id,
      statutForce: "EN_ATTENTE",
      creationSeule: true,
      ignorerNomsExistants: true,
    });
    return NextResponse.json({ data });
  } catch (error) {
    console.error("POST /api/integrations/site-afrisime/import-catalogue", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { rechercherProduitsPourSite, siteAfrisimeAutorise } from "@/lib/siteAfrisime";

/**
 * GET /api/integrations/site-afrisime/produits?q=riz  (ou ?tous=1 : tous les produits actifs)
 * Recherche de produits AfriGes pour le back-office du site AfriSime : l'équipe du site choisit
 * la « Réf. AfriGes » de chaque format. Sécurité : Authorization: Bearer <SITE_AFRISIME_ERP_SECRET>.
 * Réponse : { produits: [{ ref, codeProduit, reference, nom, unite, prix, statut, stock }] }
 */
export async function GET(req: Request) {
  if (!siteAfrisimeAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = new URL(req.url).searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  // ?tous=1 : liste complète des produits actifs (page « Correspondance AfriGes » du site).
  const tous = params.get("tous") === "1";
  if (!tous && q.length < 2) return NextResponse.json({ produits: [] });

  try {
    return NextResponse.json({ produits: await rechercherProduitsPourSite(tous ? "" : q, tous ? 10000 : 20) });
  } catch (error) {
    console.error("GET /api/integrations/site-afrisime/produits", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

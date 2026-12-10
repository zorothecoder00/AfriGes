import { NextResponse } from "next/server";
import { siteAfrisimeAutorise } from "@/lib/siteAfrisime";
import { recevoirCommandeSite, validerCommandeSite } from "@/lib/siteAfrisimeCommandes";

/**
 * POST /api/integrations/site-afrisime/commandes
 * Commande confirmée de la boutique en ligne → Bon de Commande Client « WEB-<numéro> »
 * (voir lib/siteAfrisimeCommandes.ts). Sécurité : Authorization: Bearer <SITE_AFRISIME_ERP_SECRET>.
 * Idempotent : une commande déjà reçue renvoie le bon existant.
 */
export async function POST(req: Request) {
  if (!siteAfrisimeAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const commande = validerCommandeSite(body);
  if (typeof commande === "string") return NextResponse.json({ error: commande }, { status: 422 });

  try {
    const resultat = await recevoirCommandeSite(commande);
    return NextResponse.json({ data: resultat }, { status: resultat.deja ? 200 : 201 });
  } catch (error) {
    console.error("POST /api/integrations/site-afrisime/commandes", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

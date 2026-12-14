import { NextResponse } from "next/server";
import { siteAfrisimeAutorise } from "@/lib/siteAfrisime";
import { annulerCommandeSite } from "@/lib/siteAfrisimeCommandes";

/**
 * POST /api/integrations/site-afrisime/commandes/annulation   { "number": "AFS-…", "reason": "…" }
 * Commande annulée sur le site AfriSime → son bon « WEB-<numéro> » passe ANNULEE (voir
 * lib/siteAfrisimeCommandes.ts › annulerCommandeSite). Sécurité : Authorization: Bearer <SITE_AFRISIME_ERP_SECRET>.
 *   200 : annulée (ou déjà annulée / rejetée)
 *   404 : commande jamais reçue (le site peut l'annuler)
 *   409 : déjà prise en charge par le dépôt (le site ne l'annule pas)
 */
export async function POST(req: Request) {
  if (!siteAfrisimeAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { number?: unknown; reason?: unknown } | null;
  const number = typeof body?.number === "string" ? body.number.trim().toUpperCase() : "";
  if (!/^[A-Z0-9-]{3,40}$/.test(number)) return NextResponse.json({ error: "Numéro de commande invalide" }, { status: 422 });
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";

  try {
    const r = await annulerCommandeSite(number, reason);
    if (r.resultat === "inconnue") return NextResponse.json({ error: "Commande inconnue" }, { status: 404 });
    if (r.resultat === "refusee") {
      return NextResponse.json(
        { error: "La commande est déjà prise en charge par le dépôt : elle ne peut plus être annulée en ligne. Notre équipe va vous contacter.", statut: r.statut },
        { status: 409 },
      );
    }
    return NextResponse.json({ data: r });
  } catch (error) {
    console.error("POST /api/integrations/site-afrisime/commandes/annulation", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

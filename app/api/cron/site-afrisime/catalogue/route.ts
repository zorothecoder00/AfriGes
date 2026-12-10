import { NextResponse } from "next/server";
import { synchroniserCatalogueSite } from "@/lib/siteAfrisime";

/**
 * GET /api/cron/site-afrisime/catalogue
 * Envoie prix et stock des produits au site public AfriSime (voir lib/siteAfrisime.ts).
 *
 * Appelé par le cron (vercel.json). Sécurité : ?secret=CRON_SECRET.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const secret = searchParams.get("secret");
  if (process.env.CRON_SECRET && secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const resultat = await synchroniserCatalogueSite();
    if (!resultat.configure) {
      return NextResponse.json({ success: true, message: "Synchro du site non configurée (SITE_AFRISIME_URL, SITE_AFRISIME_ERP_SECRET)." });
    }
    return NextResponse.json({
      success: true,
      message: `${resultat.misAJour} produit(s) du site mis à jour depuis ${resultat.pointDeVente}.`,
      ...resultat,
    });
  } catch (error) {
    console.error("CRON site-afrisime/catalogue error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

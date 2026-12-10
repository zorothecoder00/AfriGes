import { NextResponse } from "next/server";
import { synchroniserCatalogueSite } from "@/lib/siteAfrisime";
import { envoyerStatutsSite } from "@/lib/siteAfrisimeCommandes";

/**
 * GET /api/cron/site-afrisime/catalogue
 * Envoie prix et stock des produits au site public AfriSime (voir lib/siteAfrisime.ts), et renvoie
 * le statut des commandes web modifiées depuis 26 h (rattrapage d'un envoi manqué).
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
    if (resultat.configure) await envoyerStatutsSite(new Date(Date.now() - 26 * 3600 * 1000));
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

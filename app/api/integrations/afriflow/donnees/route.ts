import { NextResponse } from "next/server";
import { afriflowAutorise, donneesAfriflow, PointDeVenteInconnu, SOURCES_AFRIFLOW, type SourceAfriflow } from "@/lib/afriflow";

/**
 * GET /api/integrations/afriflow/donnees?source=CAISSE|VENTES|STOCK|CREDIT|LIVRAISONS|REAPPRO|COMPTA|RECLAMATIONS&du=<ISO>&au=<ISO>[&pdv=<code>][&occurrence=<id AfriFlow>]
 * Chiffres AfriGes d'une période pour le contrôle des activités récurrentes dans AfriFlow
 * (clôture de caisse, ventes, stocks, crédit, livraisons, réapprovisionnement, comptabilité, réclamations). Lecture seule.
 * Sécurité : Authorization: Bearer <AFRIFLOW_ERP_SECRET>. Format : voir lib/afriflow.ts.
 */
const PERIODE_MAX_JOURS = 400;

export async function GET(req: Request) {
  if (!afriflowAutorise(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = new URL(req.url).searchParams;
  const source = params.get("source") as SourceAfriflow | null;
  if (!source || !SOURCES_AFRIFLOW.includes(source)) {
    return NextResponse.json({ error: `source attendue : ${SOURCES_AFRIFLOW.join(", ")}` }, { status: 400 });
  }
  const du = new Date(params.get("du") ?? "");
  const au = new Date(params.get("au") ?? "");
  if (Number.isNaN(du.getTime()) || Number.isNaN(au.getTime()) || du > au) {
    return NextResponse.json({ error: "du et au doivent être des dates ISO, du ≤ au" }, { status: 400 });
  }
  if (au.getTime() - du.getTime() > PERIODE_MAX_JOURS * 86_400_000) {
    return NextResponse.json({ error: `période limitée à ${PERIODE_MAX_JOURS} jours` }, { status: 400 });
  }
  const pdv = params.get("pdv")?.trim() || null;
  const occurrence = params.get("occurrence")?.trim().slice(0, 100) || null;

  try {
    return NextResponse.json(await donneesAfriflow(source, du, au, pdv, occurrence));
  } catch (error) {
    if (error instanceof PointDeVenteInconnu) {
      return NextResponse.json({ error: `Point de vente inconnu : ${pdv}` }, { status: 404 });
    }
    console.error("GET /api/integrations/afriflow/donnees", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

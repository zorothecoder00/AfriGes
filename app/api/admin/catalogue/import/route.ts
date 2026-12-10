import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/authAdmin";
import { importerCatalogue, type LigneImport } from "@/lib/catalogueImportServer";

/**
 * Import en masse de produits (Catalogue §17) — admin.
 * POST { mode: "dry-run" | "apply", cle?: "codeProduit" | "reference", rows: [...] }
 *  - dry-run : valide et simule (aucune écriture), renvoie le rapport ligne à ligne.
 *  - apply   : crée / met à jour les produits, auto-crée les référentiels manquants.
 * Le rapprochement create/update se fait sur `cle` (codeProduit par défaut). Colonne Statut
 * facultative (Actif, En attente, Suspendu, Masqué, Archivé). Logique : lib/catalogueImportServer.ts.
 */
export async function POST(req: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ message: "Accès refusé" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { mode?: string; cle?: string; rows?: LigneImport[] } | null;
  if (!body || !Array.isArray(body.rows)) return NextResponse.json({ message: "Corps invalide" }, { status: 400 });
  const rows = body.rows.slice(0, 2000);
  if (rows.length === 0) return NextResponse.json({ message: "Aucune ligne à importer" }, { status: 400 });

  const data = await importerCatalogue({
    rows,
    apply: body.mode === "apply",
    cle: body.cle === "reference" ? "reference" : "codeProduit",
    userId: Number(session.user.id),
  });
  return NextResponse.json({ data });
}

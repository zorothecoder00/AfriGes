import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * Photos de profil servies par URL (`/api/photos/[id]?v=<empreinte>`) au lieu
 * d'être recopiées en base64 dans le cookie de session et les réponses JSON.
 * L'empreinte change avec la photo : l'image peut donc être mise en cache
 * longtemps par le navigateur sans jamais être périmée.
 * Fichier serveur uniquement (importe prisma).
 */
export function empreintePhoto(photo: string): string {
  return createHash("md5").update(photo, "utf8").digest("hex");
}

/** URL affichable. Les photos hébergées ailleurs (ex. Google) gardent leur URL. */
export function urlPhoto(userId: number, photo: string | null | undefined): string | null {
  if (!photo) return null;
  if (!photo.startsWith("data:")) return photo;
  return `/api/photos/${userId}?v=${empreintePhoto(photo)}`;
}

/**
 * URLs des photos de plusieurs utilisateurs. L'empreinte est calculée par
 * PostgreSQL (même md5 que ci-dessus) : les images ne quittent pas la base.
 */
export async function urlsPhotos(userIds: number[]): Promise<Map<number, string>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const lignes = await prisma.$queryRaw<{ id: number; data: boolean; valeur: string }[]>`
    SELECT "id",
           ("photo" LIKE 'data:%') AS "data",
           CASE WHEN "photo" LIKE 'data:%' THEN md5("photo") ELSE "photo" END AS "valeur"
    FROM "User"
    WHERE "id" = ANY(${ids}::int[]) AND "photo" IS NOT NULL AND "photo" <> ''`;
  return new Map(lignes.map((l) => [l.id, l.data ? `/api/photos/${l.id}?v=${l.valeur}` : l.valeur]));
}

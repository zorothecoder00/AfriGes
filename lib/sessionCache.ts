import { prisma } from "@/lib/prisma";
import { urlsPhotos } from "@/lib/photoProfil";

/** Au-delà de cette durée, l'état du compte est relu en base. */
export const REVALIDATE_INTERVAL_MS = 60_000;

async function lireCompte(userId: number) {
  const [dbUser, gestionnaire, photos] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { etat: true, tokenVersion: true, mustChangePassword: true, prenom: true, nom: true },
    }),
    prisma.gestionnaire.findUnique({ where: { memberId: userId }, select: { role: true } }),
    urlsPhotos([userId]),
  ]);
  return { dbUser, gestionnaireRole: gestionnaire?.role ?? null, photo: photos.get(userId) ?? null };
}

type Compte = Awaited<ReturnType<typeof lireCompte>>;
type Entree = { luLe: number; compte: Promise<Compte> };

/**
 * Dans les route handlers, getServerSession() ne peut pas réécrire le cookie :
 * le `lastChecked` du jeton n'y est donc jamais enregistré, et chaque appel API
 * relisait la base. Ce cache mémoire (par instance serveur) comble ce manque et
 * regroupe les lectures simultanées d'une même page.
 */
const cache = new Map<number, Entree>();
const TAILLE_MAX = 1_000;

export async function compteSession(userId: number, forcer = false): Promise<{ luLe: number; compte: Compte }> {
  const maintenant = Date.now();
  let entree = cache.get(userId);
  if (forcer || !entree || maintenant - entree.luLe >= REVALIDATE_INTERVAL_MS) {
    if (cache.size >= TAILLE_MAX) cache.clear();
    const nouvelle: Entree = { luLe: maintenant, compte: lireCompte(userId) };
    cache.set(userId, nouvelle);
    // Un échec de lecture ne doit pas rester en cache.
    nouvelle.compte.catch(() => { if (cache.get(userId) === nouvelle) cache.delete(userId); });
    entree = nouvelle;
  }
  return { luLe: entree.luLe, compte: await entree.compte };
}

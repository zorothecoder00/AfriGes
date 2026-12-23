import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { prisma } from "@/lib/prisma";

const auth = vi.hoisted(() => ({ userId: 0 }));
vi.mock("@/lib/auth", () => ({
  getAuthSession: async () => ({ user: { id: String(auth.userId), role: "ADMIN", email: "x@test.local" } }),
}));
import { GET as getConversations } from "@/app/api/messages/conversations/route";
import { GET as getProduits } from "@/app/api/caissier/produits/route";
import { resolveurPromotions } from "@/lib/promotionsServer";

const TAG = `perf${Date.now()}`;
const JOUR = 86_400_000;
let users: number[] = [];
let produits: number[] = [];

/** Exécute `fn` en comptant les requêtes SQL réellement envoyées. */
async function compter<T>(fn: () => Promise<T>): Promise<{ sql: number; resultat: T }> {
  const espion = vi.spyOn(pg.Client.prototype, "query");
  try {
    const resultat = await fn();
    return { sql: espion.mock.calls.length, resultat };
  } finally { espion.mockRestore(); }
}

describe("requêtes groupées (pas de requête par élément)", () => {
  beforeAll(async () => {
    for (let i = 0; i < 5; i++) {
      users.push((await prisma.user.create({ data: { nom: `U${i}`, prenom: "Perf", email: `${TAG}-${i}@test.local`, role: "ADMIN", etat: "ACTIF" } })).id);
    }
    for (let i = 0; i < 4; i++) {
      produits.push((await prisma.produit.create({ data: { nom: `${TAG} ${i === 0 ? "seul" : "groupe"} ${i}`, prixUnitaire: 1000 } })).id);
    }
  });
  afterAll(async () => {
    await prisma.conversation.deleteMany({ where: { utilisateurAId: { in: users } } });
    await prisma.promotion.deleteMany({ where: { code: { startsWith: TAG } } });
    await prisma.produit.deleteMany({ where: { id: { in: produits } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    users = []; produits = [];
  });

  it("messagerie : non-lus exacts, nombre de requêtes constant", async () => {
    const [moi, ...autres] = users;
    auth.userId = moi;
    const creer = (autre: number, nonLus: number) => prisma.conversation.create({
      data: {
        utilisateurAId: moi, utilisateurBId: autre,
        messages: { create: [
          ...Array.from({ length: nonLus }, (_, i) => ({ expediteurId: autre, contenu: `non lu ${i}` })),
          { expediteurId: autre, contenu: "déjà lu", lu: true },
          { expediteurId: moi, contenu: "le mien, pas encore lu par l'autre" },
        ] },
      },
    });
    await creer(autres[0], 2);
    await getConversations(); // connexion déjà ouverte avant de compter
    const une = await compter(getConversations);
    await creer(autres[1], 0); await creer(autres[2], 3); await creer(autres[3], 1);
    const quatre = await compter(getConversations);

    const { data } = await quatre.resultat.json();
    const parAutre = Object.fromEntries(data.map((c: { autreParticipant: { id: number }; nonLus: number }) => [c.autreParticipant.id, c.nonLus]));
    expect(parAutre).toEqual({ [autres[0]]: 2, [autres[1]]: 0, [autres[2]]: 3, [autres[3]]: 1 });
    expect(une.sql).toBeGreaterThan(0);
    expect(quatre.sql).toBe(une.sql);
  });

  it("promotions : priorité, ciblage et période respectés", async () => {
    const base = { typeRemise: "POURCENTAGE" as const, dateDebut: new Date(Date.now() - JOUR), dateFin: new Date(Date.now() + JOUR) };
    const cible = { ...base, cible: "PRODUIT" as const, produitId: produits[1] };
    await prisma.promotion.createMany({ data: [
      { ...cible, code: `${TAG}-A`, nom: "A", valeur: 5, priorite: 9001 },
      { ...cible, code: `${TAG}-B`, nom: "B", valeur: 10, priorite: 9002 },
      { ...cible, code: `${TAG}-C`, nom: "inactive", valeur: 50, priorite: 9003, actif: false },
      { ...cible, code: `${TAG}-D`, nom: "expirée", valeur: 60, priorite: 9004, dateFin: new Date(Date.now() - 1000) },
    ] });
    const promotionPour = await resolveurPromotions();
    const p = (id: number) => ({ id, categorieId: null, familleId: null, marqueId: null });
    expect(promotionPour(p(produits[1]))?.code).toBe(`${TAG}-B`);
    expect(promotionPour(p(produits[2]))?.code ?? "").not.toContain(TAG);
  });

  it("produits du caissier : promo affichée, nombre de requêtes constant", async () => {
    auth.userId = users[0];
    const chercher = (q: string) => () => getProduits(new Request(`http://localhost/api/caissier/produits?limit=20&search=${encodeURIComponent(`${TAG} ${q}`)}`));
    const un = await compter(chercher("seul"));
    const trois = await compter(chercher("groupe"));
    expect((await un.resultat.json()).data).toHaveLength(1);
    const { data } = await trois.resultat.json();
    expect(data).toHaveLength(3);
    expect(data.find((p: { id: number }) => p.id === produits[1]).promo).toContain("10");
    expect(trois.sql).toBe(un.sql);
  });
});

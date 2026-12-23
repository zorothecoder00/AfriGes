import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveurGrillesPrix, resoudrePrix, TYPES_PRIX } from "@/lib/tarification";
import { prixRevendeur, resolveurPrixRevendeur } from "@/lib/revendeur";
import { projeterCatalogue } from "@/lib/catalogueProjection";

const TAG = `prix${Date.now()}`;
const JOUR = 86_400_000;
const produits: { id: number; prixUnitaire: number }[] = [];
const pdvs: number[] = [];

async function compterSql(fn: () => Promise<unknown>): Promise<number> {
  const espion = vi.spyOn(pg.Client.prototype, "query");
  try { await fn(); return espion.mock.calls.length; } finally { espion.mockRestore(); }
}

describe("prix résolus par liste = prix résolus un par un", () => {
  beforeAll(async () => {
    for (let i = 0; i < 2; i++) pdvs.push((await prisma.pointDeVente.create({ data: { nom: `${TAG} PDV ${i}`, code: `${TAG}-${i}` } })).id);
    for (let i = 0; i < 12; i++) {
      const p = await prisma.produit.create({ data: { nom: `${TAG} ${i === 0 ? "seul" : "groupe"} ${i}`, prixUnitaire: 1000 + i, statut: "ACTIF" } });
      produits.push({ id: p.id, prixUnitaire: 1000 + i });
    }
    // Grille déterministe : chaque combinaison type × portée est présente ou non
    // selon le produit, avec des lignes inactives, expirées et futures.
    const portees = [
      { portee: "GLOBAL" }, { portee: "AGENCE", pointDeVenteId: pdvs[0] }, { portee: "AGENCE", pointDeVenteId: pdvs[1] },
      { portee: "VILLE", ville: "Lomé" }, { portee: "REGION", region: "Maritime" },
    ] as const;
    const lignes: Prisma.PrixProduitCreateManyInput[] = [];
    let n = 0;
    // Le dernier produit reste sans aucun prix : repli sur prixUnitaire.
    for (const [i, p] of produits.slice(0, -1).entries()) for (const [t, type] of TYPES_PRIX.entries()) for (const [g, portee] of portees.entries()) {
      const cas = (i * 7 + t * 3 + g * 5) % 8;
      if (cas > 5) continue;
      n++;
      lignes.push({
        produitId: p.id, type, montant: 100 + n, ...portee,
        actif: cas !== 1,
        dateDebut: cas === 2 ? new Date(Date.now() + JOUR) : cas === 4 ? new Date(Date.now() - JOUR) : null,
        dateFin: cas === 3 ? new Date(Date.now() - JOUR) : cas === 4 ? new Date(Date.now() + JOUR) : null,
      });
    }
    await prisma.prixProduit.createMany({ data: lignes });
  });
  afterAll(async () => {
    await prisma.produit.deleteMany({ where: { id: { in: produits.map((p) => p.id) } } }); // prix en cascade
    await prisma.pointDeVente.deleteMany({ where: { id: { in: pdvs } } });
  });

  it("grille identique à resoudrePrix pour tous les types et contextes", async () => {
    const grillePour = await resolveurGrillesPrix(produits.map((p) => p.id));
    const contextes = [
      {}, { pointDeVenteId: null }, { pointDeVenteId: pdvs[0] }, { pointDeVenteId: pdvs[1] },
      { ville: "LOMÉ" }, { region: "maritime" }, { pointDeVenteId: pdvs[0], ville: "Lomé", region: "Maritime" },
    ];
    let compares = 0, nonNuls = 0;
    for (const p of produits) for (const ctx of contextes) {
      const grille = grillePour(p.id, ctx);
      const attendu = Object.fromEntries(await Promise.all(TYPES_PRIX.map(async (t) => [t, await resoudrePrix(p.id, t, ctx)] as const)));
      expect(grille).toEqual(attendu);
      compares += TYPES_PRIX.length;
      nonNuls += Object.values(grille).filter((v) => v !== null).length;
    }
    expect(nonNuls).toBeGreaterThan(50);
    expect(nonNuls).toBeLessThan(compares);
  });

  it("prix revendeur identique à prixRevendeur, replis compris", async () => {
    for (const pdv of [...pdvs, null]) {
      const prixPour = await resolveurPrixRevendeur(produits.map((p) => p.id), pdv);
      for (const p of produits) expect(prixPour(p)).toBe(await prixRevendeur(p, pdv));
    }
    const sansPrix = produits[produits.length - 1];
    expect((await resolveurPrixRevendeur([sansPrix.id], pdvs[0]))(sansPrix)).toBe(sansPrix.prixUnitaire);
  });

  it("nombre de requêtes constant (revendeur et catalogue)", async () => {
    const ids = produits.map((p) => p.id);
    await resolveurPrixRevendeur(ids, pdvs[0]);
    expect(await compterSql(() => resolveurPrixRevendeur(ids, pdvs[0]))).toBe(await compterSql(() => resolveurPrixRevendeur(ids.slice(0, 1), pdvs[0])));

    const catalogue = (q: string) => projeterCatalogue({ cle: "VISITEUR", search: `${TAG} ${q}`, pointDeVenteId: pdvs[0] });
    expect((await catalogue("seul"))?.data).toHaveLength(1);
    expect((await catalogue("groupe"))?.data).toHaveLength(11);
    expect(await compterSql(() => catalogue("groupe"))).toBe(await compterSql(() => catalogue("seul")));
  });
});

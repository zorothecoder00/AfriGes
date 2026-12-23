import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { urlPhoto } from "@/lib/photoProfil";

const session = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("@/lib/auth", () => ({
  getAuthSession: async () => (session.userId ? { user: { id: String(session.userId) } } : undefined),
}));
import { GET } from "@/app/api/photos/[id]/route";

const PHOTO = "data:image/png;base64,iVBORw0KGgo=";
const ids: number[] = [];
const appeler = (id: number, url = `/api/photos/${id}`) =>
  GET(new Request(`http://localhost${url}`), { params: Promise.resolve({ id: String(id) }) });

describe("GET /api/photos/[id]", () => {
  beforeAll(async () => {
    for (const role of ["USER", "USER", "ADMIN"] as const) {
      const u = await prisma.user.create({
        data: { nom: "Photo", prenom: role, email: `photo-${Date.now()}-${ids.length}@test.local`, photo: PHOTO, etat: "ACTIF", role },
      });
      ids.push(u.id);
    }
  });
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: ids } } }); });

  it("refuse un visiteur non connecté", async () => {
    session.userId = null;
    expect((await appeler(ids[0])).status).toBe(401);
  });

  it("sert sa propre photo, en cache long seulement si l'empreinte est à jour", async () => {
    session.userId = ids[0];
    const ok = await appeler(ids[0], urlPhoto(ids[0], PHOTO)!);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Type")).toBe("image/png");
    expect(ok.headers.get("Cache-Control")).toContain("immutable");
    expect(Buffer.from(await ok.arrayBuffer()).toString("base64")).toBe("iVBORw0KGgo=");
    expect((await appeler(ids[0], `/api/photos/${ids[0]}?v=perimee`)).headers.get("Cache-Control")).toContain("no-store");
  });

  it("refuse la photo d'autrui hors périmètre messagerie", async () => {
    session.userId = ids[0];
    expect((await appeler(ids[2])).status).toBe(403);
    session.userId = ids[2];
    expect((await appeler(ids[1])).status).toBe(403);
  });
});

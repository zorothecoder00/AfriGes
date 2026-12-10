🧠 CEA-IMMO
![Licence: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

# AfriGes
     
AfriGes est la plateforme web de gestion intégrée qui supporte et gère le fonctionnement d’AfriSime, un supermarché hybride. 

Voici en résumé les Activités d’AfriSime:      

1.Activité principale : Un supermarché hybride
	AfriSime est un supermarché spécialisé dans :

	La distribution de denrées alimentaires de tout genre et catégorie.

	L’accès facilité aux produits grâce à des mécanismes communautaires tels que cotisations, crédits et tontines mais actuellement plus basés sur des packs et des souscriptions à ces packs.

2.Activité communautaire : accès aux produits à crédit
	AfriSime propose des systèmes de financement solidaires, permettant aux clients d’obtenir des produits selon différentes modalités adaptées à leurs capacités financières.

Cette application est construite avec [Next.js](https://nextjs.org) et repose sur une architecture **API modulaire par rôle utilisateur , permettant de gérer efficacement toutes les opérations du supermarché et ses activités communautaires**.

---  
     
# Technologies utilisées

## Frontend

* [Next.js](https://nextjs.org)
* [React](https://react.dev)
* [TailwindCSS](https://tailwindcss.com)
* [Lucide Icons](https://lucide.dev)              

## Backend

* Next.js API Routes
* [Prisma ORM](https://www.prisma.io)
* [PostgreSQL](https://www.postgresql.org)
* [NextAuth](https://next-auth.js.org)
* [UploadThing](https://uploadthing.com)

## Outils de développement

* [TypeScript](https://www.typescriptlang.org)
* [ESLint](https://eslint.org)
* Prisma CLI

---

# Installation

## 1. Cloner le projet

```bash
git clone https://github.com/zorothecoder00/AfriGes.git
cd AfriGes
```

## 2. Installer les dépendances

```bash
npm install
```

## 3. Configurer les variables d'environnement

Créer un fichier `.env`

```env
DATABASE_URL=postgresql://user:password@localhost:5432/afriges
NEXTAUTH_SECRET=your_secret
NEXTAUTH_URL=http://localhost:3000
UPLOADTHING_TOKEN=your_uploadthing_token
UPLOADTHING_SECRET=your_uploadthing_secret
UPLOADTHING_APP_ID=your_uploadthing_app_id

# Liaison avec le site public AfriSime (voir « Intégration site AfriSime »)
SITE_AFRISIME_URL=https://www.afrisimegroup.com
SITE_AFRISIME_ERP_SECRET=cle_partagee_avec_le_site   # = ERP_WEBHOOK_SECRET et ERP_API_TOKEN du site
SITE_AFRISIME_PDV_CODE=                               # facultatif : point de vente de la boutique en ligne (défaut : dépôt central)
SITE_AFRISIME_AGENT_EMAIL=                            # facultatif : compte qui porte les commandes web
```

Les valeurs de production sont sur Vercel ; une copie locale est dans `.env.integrations.local`
(ignoré par git et **non chargé** automatiquement : ne pas le renommer en `.env.local`, sinon le
serveur local enverrait des données au site en production).
   
## 4. Générer Prisma  

```bash
npx prisma generate
```

---

# Getting Started

First, run the development server:

```bash
npm run dev
```

Open:

```
http://localhost:3000
```

with your browser to see the result.

You can start editing the page by modifying:

```
app/page.tsx
```

The page auto-updates as you edit the file.

---

# Scripts disponibles

```bash
npm run dev
```

Lancer le serveur de développement.

```bash
npm run build
```

Build de production + génération Prisma.

```bash
npm run start
```

Démarrer l'application en production.

```bash
npm run lint
```

Vérifier les règles ESLint.

```bash
npm run check
```

Vérification complète : lint + types + build.

---

# Authentification

L’authentification est gérée avec [NextAuth](https://next-auth.js.org).

Routes :

```
/api/auth/[...nextauth]
/api/auth/register
```

Les utilisateurs sont authentifiés par **rôle métier**.

---

# Architecture API

Les API sont organisées **par rôle utilisateur**, ce qui facilite la maintenance et la sécurité.

---

# Admin API

```
/api/admin/activity
/api/admin/approvisionnements
/api/admin/assemblees
/api/admin/assemblees/[id]
/api/admin/auditLogs
/api/admin/clients
/api/admin/clients/[id]
/api/admin/dashboard
/api/admin/dividendes
/api/admin/dividendes/[id]
/api/admin/gestionnaires
/api/admin/gestionnaires/[id]
/api/admin/membres
/api/admin/membres/[id]
/api/admin/messages
/api/admin/messages/[id]
/api/admin/packs
/api/admin/packs/[id]
/api/admin/packs/echeances
/api/admin/packs/receptions
/api/admin/packs/receptions/[id]
/api/admin/packs/souscriptions
/api/admin/packs/souscriptions/[id]
/api/admin/pdv
/api/admin/pdv/[id]
/api/admin/stock
/api/admin/stock/[id]
/api/admin/transferts
/api/admin/transferts/[id]
/api/admin/ventes
```

---

# Actionnaire API

```
/api/actionnaire/assemblees
/api/actionnaire/assemblees/[id]
/api/actionnaire/dividendes
/api/actionnaire/documents
/api/actionnaire/mouvements-action
/api/actionnaire/profil
/api/actionnaire/resolutions
/api/actionnaire/resolutions/[id]
/api/actionnaire/stats
```

---

# Agent Terrain API

```
/api/agentTerrain/clients
/api/agentTerrain/livraisons
/api/agentTerrain/livraisons/[id]/confirmer
/api/agentTerrain/packs
/api/agentTerrain/packs/[id]/collecte
/api/agentTerrain/ventes
/api/agentTerrain/ventes/[id]
```

---

# Auditeur API

```
/api/auditeur/anomalies-stock
/api/auditeur/bons-sortie
/api/auditeur/caisses
/api/auditeur/dashboard
/api/auditeur/logs-systeme
/api/auditeur/mouvements-stock
/api/auditeur/transferts
/api/auditeur/utilisateurs
/api/auditeur/ventes-stats
```

---

# Caissier API

```
/api/caissier/cloture
/api/caissier/dashboard
/api/caissier/operations
/api/caissier/packs/[id]/versement
/api/caissier/packs/fidelite
/api/caissier/recus
/api/caissier/session
/api/caissier/session/[id]
/api/caissier/transferts
/api/caissier/ventes
/api/caissier/versements
```

---

# Chef d'agence API

```
/api/chef-agence/approvisionnement
/api/chef-agence/caisse
/api/chef-agence/clients
/api/chef-agence/dashboard
/api/chef-agence/equipe
/api/chef-agence/pdv
/api/chef-agence/stock
/api/chef-agence/ventes
```

---

# Comptable API

```
/api/comptable/clotures
/api/comptable/ecritures/[id]
/api/comptable/etats-financiers
/api/comptable/journal
/api/comptable/journal/valider
/api/comptable/pieces
/api/comptable/pieces/[id]
/api/comptable/plan-comptable
/api/comptable/rapprochement
/api/comptable/sync-journals
/api/comptable/synthese
/api/comptable/tva
```

---

# Logistique API

```
/api/logistique/affectations
/api/logistique/fournisseurs
/api/logistique/livraisons-packs
/api/logistique/livraisons-packs/[id]/confirmer
/api/logistique/livraisons-rpv
/api/logistique/mouvements
/api/logistique/produits
/api/logistique/produits/[id]
/api/logistique/receptions
/api/logistique/receptions/[id]
/api/logistique/stock
/api/logistique/transferts
/api/logistique/transferts/[id]
```

---

# Magasinier API

```
/api/magasinier/anomalies
/api/magasinier/anomalies/[id]
/api/magasinier/bons-sortie
/api/magasinier/bons-sortie/[id]
/api/magasinier/commandes-internes
/api/magasinier/inventaires
/api/magasinier/inventaires/[id]
/api/magasinier/livraisons-rpv
/api/magasinier/livraisons-rpv/[id]
/api/magasinier/mouvements
/api/magasinier/stock
/api/magasinier/stock/[id]/ajustement
/api/magasinier/transferts
/api/magasinier/ventes-terrain
/api/magasinier/ventes-terrain/[id]
```

---

# RPV API

```
/api/rpv/anomalies
/api/rpv/caisse-rpv
/api/rpv/clients
/api/rpv/clients/[id]
/api/rpv/dashboard
/api/rpv/equipe
/api/rpv/livraisons
/api/rpv/livraisons/[id]
/api/rpv/mouvements
/api/rpv/packs
/api/rpv/packs/[id]/livrer
/api/rpv/produits
/api/rpv/produits/livrer
/api/rpv/receptions-packs
/api/rpv/receptions-packs/[id]
/api/rpv/souscriptions-actives
/api/rpv/stock
/api/rpv/ventes
/api/rpv/ventes/[id]
/api/rpv/ventes-terrain
/api/rpv/ventes-terrain/[id]
```

---

# Super Admin API

```
/api/superadmin/audit-logs
/api/superadmin/modules
/api/superadmin/settings
/api/superadmin/stats
/api/superadmin/users
/api/superadmin/users/[id]/action
```

---

# Notifications API

```
/api/notifications/[id]
/api/notifications/[id]/read
/api/notifications/readAll
/api/notifications/unread
```
 
---

# Upload de fichiers

Gestion des fichiers avec [UploadThing](https://uploadthing.com).

```
/api/uploadthing/core
/api/uploadthing/route
```

---

# Tâches planifiées (Cron)

```
/api/cron/expirations
/api/cron/fermeture-caisse
/api/cron/site-afrisime/catalogue
```

Ces endpoints automatisent :

* les expirations
* la fermeture des sessions de caisse
* l'envoi au site AfriSime des prix et du stock (chaque heure via GitHub Actions, `.github/workflows/site-afrisime-sync.yml`, et chaque nuit via Vercel ; le plan Hobby limite Vercel à une tâche par jour) et le rattrapage des statuts des commandes web

La liste complète et les horaires sont dans `vercel.json` (sécurité : `?secret=CRON_SECRET`).

---

# Intégration site AfriSime

Le site public AfriSime (boutique en ligne, Astro) et AfriGes ont chacun leur base ; ils échangent
uniquement par API, avec une clé partagée (`SITE_AFRISIME_ERP_SECRET`, envoyée en
`Authorization: Bearer …` dans les deux sens). Code : `lib/siteAfrisime.ts` (catalogue) et
`lib/siteAfrisimeCommandes.ts` (commandes, statuts).

## Correspondance des produits

Chaque format vendu sur le site porte une **Réf. AfriGes** : le `codeProduit` (ex. `PRD-000001`) ou
la `reference` du produit. L'équipe du site la choisit dans sa fiche produit grâce à la recherche
`GET /api/integrations/site-afrisime/produits?q=`.

## Flux

| Sens | Quand | Quoi |
|---|---|---|
| AfriGes → site | chaque jour à 5 h 15 (cron) | `POST <site>/api/erp/catalog` : prix de vente à l'unité (`prixUnitaire`) et stock vendable du point de vente de la boutique en ligne (0 si `disponible` est faux ou le produit inactif), par référence |
| Site → AfriGes | à la confirmation d'une commande du Togo | `POST /api/integrations/site-afrisime/commandes` : bon de commande client `WEB-<numéro du site>` |
| AfriGes → site | après chaque changement de statut, et rattrapage quotidien | `POST <site>/api/erp/order-status` |
| Site → AfriGes | à l'affichage de l'écran « Liaisons » du site | `GET /api/integrations/site-afrisime/tableau-de-bord?jours=` (lecture seule) |

Paliers de gros (par pièce, carton, sac…), quantités min / max, prix pro, types de prix et prix du Bénin et du Ghana restent gérés
sur le site : AfriGes n'envoie que le prix à l'unité et le stock.

## Commandes web

* Statut **EN_VALIDATION** au point de vente de la boutique en ligne ; admins et RPV sont notifiés et
  valident comme pour toute commande client, puis circuit habituel (bon de sortie, préparation, livraison).
* **Client** retrouvé par les 8 derniers chiffres de son téléphone, sinon créé.
* **Agent** : `SITE_AFRISIME_AGENT_EMAIL`, sinon responsable puis RPV du point de vente, sinon un admin.
* **Signature** : « Acceptation en ligne des CGV — <nom> », datée de la commande.
* **Lignes** : produit retrouvé par sa référence ; sans référence connue, ligne hors catalogue
  (`designationLibre`) à associer avant validation. Unité de gros contenant plusieurs pièces (carton de 24…) convertie en pièces (`unitsPerPack`) ; prix payés sur le site,
  remise du code promo répartie sur les lignes ; livraison et paiement dans les notes.
* **Idempotent** : la référence `WEB-…` est unique ; une commande renvoyée renvoie le bon existant.
* Seules les commandes du **Togo (FCFA)** sont acceptées.

## Import du catalogue AfriSime

* **Page Catalogue › Import** (administrateurs) : colonne **Statut** facultative (Actif, En attente,
  Suspendu, Masqué, Archivé) ; seul « Actif » est commercialisé (`actif = statut === ACTIF`). Sans
  colonne Statut : comportement inchangé (Actif). Logique dans `lib/catalogueImportServer.ts`.
* **`POST /api/integrations/site-afrisime/import-catalogue`** (Bearer `SITE_AFRISIME_ERP_SECRET`) : même
  logique, avec garde-fous : création seule, statut imposé « En attente », noms déjà présents ignorés,
  champs limités (nom, prix, description, famille, catégorie, unité de vente) ; `mode: "dry-run"` puis
  `"apply"`. Auteur des créations : le premier super administrateur.
* 294 produits du catalogue vendus au Togo ont été importés ainsi le 10 décembre 2026 (PRD-000026 à
  PRD-000319), au statut « En attente », avec des **prix indicatifs estimés** à vérifier avant de les
  passer « Actif ».
* Un produit « En attente » est listé pour la correspondance du site (`?tous=1`), mais son prix n'est
  pas envoyé au site et son stock y est envoyé à 0, tant qu'il n'est pas « Actif ».

## Statuts renvoyés au site

| AfriGes | Site |
|---|---|
| VALIDEE | confirmee |
| EN_PREPARATION | en-preparation |
| LIVREE (bon de sortie validé) | expediee |
| CLOTUREE (réception confirmée) | livree |
| REJETEE, ANNULEE | annulee (avec le motif du rejet) |

Les routes qui changent ces statuts (`PATCH /api/ventes/commandes-client/[id]`,
`PATCH /api/magasinier/bons-sortie/[id]`, `POST /api/livraison/[token]/confirmer`) sont enveloppées
par `avecStatutsSite` : après une réponse réussie, les bons `WEB-` modifiés sont renvoyés au site.
Un nouveau point de changement de statut doit être enveloppé de la même façon (sinon le rattrapage
quotidien du cron s'en charge).

---

# Structure du projet

```
afriges
 ├ app
 │   ├ api
 │   ├ auth
 │   └ dashboard
 │
 ├ components
 ├ contexts
 ├ hooks
 ├ lib
 │
 ├ prisma
 │   ├ schema.prisma
 │   └ migrations
 │
 ├ public
 ├ services
 ├ types
 │
 ├ package.json
 ├ tsconfig.json
 ├ next.config.mjs
 └ autres fichiers de configuration à la racine
```

---

# Learn More

To learn more about Next.js, take a look at the following resources:

* [Next.js Documentation](https://nextjs.org/docs)
* [Learn Next.js](https://nextjs.org/learn)

You can check out the [Next.js GitHub repository](https://github.com/vercel/next.js).

---

# Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new).

Check out the [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying).

---
✍️ Auteur

Projet développé par AMOUSSOU-GUENOU Awledou
Encadré par Mr Nelson AKPABI

---
"use client";

import { Banknote, X, Menu, RefreshCw, Plus, Wallet, CalendarCheck } from "lucide-react";
import Link from "next/link";
import NotificationBell from "@/components/NotificationBell";
import AccountMenuButton from "@/components/AccountMenuButton";
import CongesNavButton from "@/components/CongesNavButton";
import MessagesLink from "@/components/MessagesLink";
import UserPdvBadge from "@/components/UserPdvBadge";
import DashboardBackButton from "@/components/DashboardBackButton";
import SidebarLogo from "@/components/SidebarLogo";
import type { ComponentType } from "react";
import dynamic from "next/dynamic";
import ChargementOnglet from "./_caisse/ChargementOnglet";
import type { TabKey } from "./_caisse/types";
import { useCaissier, type Caissier } from "./_caisse/useCaissier";

// Chaque onglet est un fichier chargé à sa première ouverture ; l'état et les appels
// API restent dans useCaissier, pour ne rien perdre en changeant d'onglet.
const ONGLETS: Record<TabKey, ComponentType<Caissier>> = {
  synthese: dynamic(() => import("./_caisse/onglets/OngletSynthese"), { loading: ChargementOnglet }),
  session: dynamic(() => import("./_caisse/onglets/OngletSession"), { loading: ChargementOnglet }),
  encaissement_caisse: dynamic(() => import("./_caisse/onglets/OngletEncaissements"), { loading: ChargementOnglet }),
  decaissement: dynamic(() => import("./_caisse/onglets/OngletDecaissements"), { loading: ChargementOnglet }),
  transferts: dynamic(() => import("./_caisse/onglets/OngletTransferts"), { loading: ChargementOnglet }),
  packs: dynamic(() => import("./_caisse/onglets/OngletPacks"), { loading: ChargementOnglet }),
  historique: dynamic(() => import("./_caisse/onglets/OngletHistorique"), { loading: ChargementOnglet }),
  recus: dynamic(() => import("./_caisse/onglets/OngletRecus"), { loading: ChargementOnglet }),
  factures: dynamic(() => import("./_caisse/onglets/OngletFactures"), { loading: ChargementOnglet }),
  credits_clients: dynamic(() => import("./_caisse/onglets/OngletCredits"), { loading: ChargementOnglet }),
  cloture: dynamic(() => import("./_caisse/onglets/OngletCloture"), { loading: ChargementOnglet }),
  a_confirmer: dynamic(() => import("./_caisse/onglets/OngletAConfirmer"), { loading: ChargementOnglet }),
};
const ModalesCaissier = dynamic(() => import("./_caisse/ModalesCaissier"));

export default function CaissierPage() {
  const c = useCaissier();
  const {
    sidebarOpen, setSidebarOpen, tabs, setActiveTab, activeTab, refetchAll, isAllowed, ongletPret,
  } = c;
  const Onglet = ONGLETS[activeTab];

  return (
    <div className="min-h-screen bg-[#dbe7f5] font-['DM_Sans',sans-serif] lg:flex">

      <ModalesCaissier {...c} />

      {/* Overlay sidebar (mobile) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-emerald-950 bg-gradient-to-b from-emerald-800 to-emerald-950 text-white flex flex-col transition-transform duration-200 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:z-auto lg:flex-shrink-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Logo centré — la sidebar occupe toute la hauteur de l'écran et porte le logo */}
        <div className="flex-shrink-0 flex justify-center bg-white border-b border-white/10 py-2">
          <SidebarLogo className="h-36" />
        </div>
        <div className="h-16 flex items-center justify-between gap-3 px-5 border-b border-white/10 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">

            <DashboardBackButton />
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 bg-white/15 rounded-lg flex items-center justify-center flex-shrink-0">
                <Banknote className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-base font-bold truncate">Caisse</h1>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white/70 hover:text-white flex-shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => { setActiveTab(tab.key); setSidebarOpen(false); }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  activeTab === tab.key
                    ? "bg-white/15 text-white shadow-inner"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon size={17} />
                <span className="flex-1 text-left">{tab.label}</span>
                {tab.badge != null && tab.badge > 0 && (
                  <span className={`min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[11px] font-bold px-1 ${
                    activeTab === tab.key ? "bg-white text-emerald-700" : "bg-amber-500 text-white"
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
          {isAllowed("cloture") && (
            <Link href="/dashboard/user/caissiers/cloture-annuelle"
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-emerald-100/80 hover:bg-white/10 hover:text-white transition-all">
              <CalendarCheck size={17} /> Clôture annuelle
            </Link>
          )}
        </nav>
      </aside>

      {/* Colonne principale */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar */}
        <header className="topbar-couleur shadow-sm border-b border-slate-200 sticky top-0 z-30">
          <div className="px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 -ml-2 text-slate-500 hover:text-slate-700"
              >
                <Menu size={22} />
              </button>
              <div className="hidden lg:block" />
              <div className="flex items-center gap-3">
                <MessagesLink />
                <CongesNavButton />
                <NotificationBell href="/dashboard/user/notifications" />
                <AccountMenuButton settingsHref="/dashboard/user/parametres" catalogueHref="/dashboard/user/catalogue" inline />
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-[1600px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* ── Header page ── */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h2 className="text-3xl font-bold text-slate-800 mb-1">Caisse</h2>
            <p className="text-slate-500">Encaissements, décaissements et gestion de la session de caisse</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={refetchAll}
              className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors bg-white border border-slate-200 shadow-sm"
              title="Actualiser"
            >
              <RefreshCw size={18} />
            </button>
            <button
              onClick={() => setActiveTab("packs")}
              className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl text-sm font-semibold hover:from-emerald-700 hover:to-teal-700 transition-all shadow-sm flex items-center gap-2"
            >
              <Plus size={16} />
              Encaisser
            </button>
            <UserPdvBadge />
            {isAllowed("comptes-courants") && (
              <Link href="/dashboard/admin/comptes-courants"
                className="px-3 py-2 bg-white border border-emerald-200 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-50 transition-all shadow-sm flex items-center gap-2">
                <Wallet size={16} />
                Comptes courants
              </Link>
            )}
          </div>
        </div>

        {ongletPret ? <Onglet {...c} /> : <ChargementOnglet />}

      </main>
      </div>
    </div>
  );
}

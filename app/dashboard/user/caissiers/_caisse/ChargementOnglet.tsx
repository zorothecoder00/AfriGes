import { Loader2 } from "lucide-react";

/** Affiché tant que l'onglet ou ses premières données ne sont pas arrivés. */
export default function ChargementOnglet() {
  return (
    <div className="flex items-center justify-center py-20 text-slate-400">
      <Loader2 className="w-5 h-5 animate-spin mr-2" /> Chargement…
    </div>
  );
}

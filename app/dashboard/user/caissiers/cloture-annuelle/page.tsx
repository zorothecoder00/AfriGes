import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ClotureAnnuelle from "@/components/ClotureAnnuelle";

export default function Page() {
  return (
    <div className="min-h-screen bg-[#dbe7f5]">
      <main className="p-4 md:p-8 max-w-[1200px] mx-auto space-y-5">
        <Link href="/dashboard/user/caissiers" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-800">
          <ArrowLeft size={16} /> Retour à la caisse
        </Link>
        <h1 className="text-2xl font-bold text-slate-800">Clôture annuelle</h1>
        <ClotureAnnuelle />
      </main>
    </div>
  );
}

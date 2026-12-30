import ClotureAnnuelle from "@/components/ClotureAnnuelle";

export default function Page() {
  return (
    <main className="p-4 md:p-8 max-w-[1200px] mx-auto space-y-5">
      <h1 className="text-2xl font-bold text-slate-800">Clôture annuelle</h1>
      <ClotureAnnuelle />
    </main>
  );
}

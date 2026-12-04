export default function Loading() {
  return (
    <div className="min-h-screen bg-[#101216] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#f18f38]/30 border-t-[#f18f38] animate-spin" />
        <span className="text-xs font-mono text-slate-400 tracking-wider">
          Memuat halaman...
        </span>
      </div>
    </div>
  );
}

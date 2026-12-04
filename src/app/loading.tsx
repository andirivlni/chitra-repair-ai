export default function Loading() {
  return (
    <div className="min-h-screen bg-[#0f0f11] flex items-center justify-center">
      <div className="flex items-center gap-3 text-xs text-[#a1a1a6]">
        <span className="w-4 h-4 rounded-full border-2 border-white/15 border-t-[#f18f38] animate-spin" />
        <span>Memuat</span>
      </div>
    </div>
  );
}

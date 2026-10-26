export function Logo({
  compact = false,
}: {
  compact?: boolean;
  light?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 select-none">
      {/* MediStruct Glowing Clinical Node Mark */}
      <div className="relative flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#e84393]/20 to-[#a855f7]/20 border border-[#e84393]/30 shadow-[0_0_15px_rgba(232,67,147,0.25)]">
        <svg viewBox="0 0 24 24" fill="none" className="size-5">
          <circle cx="12" cy="8" r="3" stroke="#e84393" strokeWidth="1.5" />
          <path
            d="M12 11c0 3-3 5-3 8h6c0-3-3-5-3-8z"
            stroke="#a855f7"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M6 6l2 2M18 6l-2 2M4 12h3M17 12h3M7 17l2-1M17 17l-2-1"
            stroke="#e84393"
            strokeWidth="1"
            strokeLinecap="round"
            opacity="0.6"
          />
          <circle cx="12" cy="8" r="1" fill="#e84393" />
        </svg>
      </div>

      {!compact && (
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="text-[17px] font-extrabold tracking-tight text-white">
              MediStruct
            </span>
            <span className="rounded-md bg-[#e84393]/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#e84393] border border-[#e84393]/30">
              AI
            </span>
          </div>
          <span className="text-[10px] font-medium tracking-wide uppercase text-slate-400">
            Clinical Intelligence
          </span>
        </div>
      )}
    </div>
  );
}

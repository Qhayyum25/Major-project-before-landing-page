import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck, Fingerprint } from "lucide-react";

export function AuthShell({
  heading,
  sub,
  icon: Icon = Fingerprint,
  children,
}: {
  heading: string;
  sub: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen w-full bg-[#07090e] text-white flex flex-col justify-between p-4 sm:p-8 font-['Inter',sans-serif] relative overflow-x-hidden selection:bg-[#d946ef]/30 selection:text-white">
      {/* ─── Ambient Glow ──────────────────────────────────────────────── */}
      <div
        className="pointer-events-none fixed top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[600px] rounded-full opacity-15 blur-[160px]"
        style={{ background: "radial-gradient(circle, #c026d3 0%, #7e22ce 50%, transparent 70%)" }}
        aria-hidden="true"
      />

      {/* ─── Top Bar: MediStruct Brand & Back to Home ──────────────────── */}
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between py-2 z-10">
        <Link
          to="/landing"
          className="flex items-center gap-3 select-none group"
          title="MediStruct Home"
        >
          {/* Stylized Brain Logo Icon Matching Reference */}
          <div className="flex size-10 items-center justify-center rounded-xl bg-[#20102b] border border-[#a855f7]/35 shadow-[0_0_15px_rgba(168,85,247,0.25)] text-[#d946ef] group-hover:border-[#d946ef]/60 transition-colors">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="8" r="3.2" stroke="#d946ef" strokeWidth="1.6" />
              <path
                d="M12 11.2c0 3-3 5-3 7.8h6c0-2.8-3-4.8-3-7.8z"
                stroke="#c084fc"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <path
                d="M6 6.5l2 2M18 6.5l-2 2M4.5 12h2.8M16.7 12h2.8M7.2 16.8l1.8-1M16.8 16.8l-1.8-1"
                stroke="#d946ef"
                strokeWidth="1.2"
                strokeLinecap="round"
                opacity="0.8"
              />
              <circle cx="12" cy="8" r="1.1" fill="#d946ef" />
            </svg>
          </div>

          <div className="flex flex-col">
            <span className="text-[18px] font-bold tracking-tight text-white leading-tight">
              MediStruct
            </span>
            <span className="text-[9.5px] font-bold tracking-wider uppercase text-slate-400">
              CLINICAL INTELLIGENCE
            </span>
          </div>
        </Link>

        <Link
          to="/landing"
          className="flex items-center gap-1.5 text-[13.5px] font-normal text-slate-400 hover:text-white transition-colors"
        >
          <span>←</span>
          <span>Back to home</span>
        </Link>
      </header>

      {/* ─── Center Authentication Card Matching Reference Image ─────────── */}
      <main className="my-auto w-full max-w-[460px] mx-auto py-8 z-10">
        {/* Glowing Fingerprint / User Badge */}
        <div className="mx-auto mb-6 flex size-16 items-center justify-center rounded-full bg-[#1b1228] border border-[#a855f7]/40 shadow-[0_0_30px_rgba(192,38,211,0.25)] text-[#d946ef]">
          <Icon className="size-8 text-[#d946ef]" />
        </div>

        {/* Heading & Subtitle */}
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white text-center">
          {heading}
        </h1>
        <p className="mt-2 text-[14px] text-slate-400 text-center mb-8">
          {sub}
        </p>

        {/* Form Body */}
        {children}
      </main>

      {/* ─── Footer: Security & Compliance Indicator ───────────────────── */}
      <footer className="w-full max-w-5xl mx-auto py-4 flex items-center justify-center gap-2 text-[12px] text-slate-400 z-10">
        <ShieldCheck className="size-4 text-[#a855f7]" />
        <span>Secure access · Protected clinical workspace</span>
      </footer>
    </div>
  );
}

import { useState, useEffect, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { AuthShell } from "./AuthShell";
import { ApiError } from "../../api/client";

export default function RegisterPage() {
  const { register, status } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // If already authenticated, redirect immediately to dashboard
  useEffect(() => {
    if (status === "authenticated") {
      navigate("/", { replace: true });
    }
  }, [status, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register(email, password, fullName);
      navigate("/", { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_EXISTS") {
        setError("An account with this email address already exists.");
      } else if (err instanceof ApiError && err.code === "VALIDATION_ERROR") {
        setError(err.details?.[0]?.message ?? "Please verify your details and try again.");
      } else {
        setError("Could not create account. Please check your network or try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      heading="Create your workspace"
      sub="Join Medistruct clinical network and start NLP entity extraction."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="mb-2 block text-[13px] font-semibold text-slate-200">
            Full name
          </label>
          <input
            type="text"
            autoComplete="name"
            placeholder="Dr. Sarah Connor"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0e111d] px-4 py-3.5 text-[14px] text-white placeholder-slate-500 focus:border-[#d946ef] focus:outline-none focus:ring-1 focus:ring-[#d946ef] focus:shadow-[0_0_15px_rgba(217,70,239,0.25)] transition-all"
          />
        </div>

        <div>
          <label className="mb-2 block text-[13px] font-semibold text-slate-200">
            Work Email
          </label>
          <input
            type="email"
            autoComplete="email"
            required
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0e111d] px-4 py-3.5 text-[14px] text-white placeholder-slate-500 focus:border-[#d946ef] focus:outline-none focus:ring-1 focus:ring-[#d946ef] focus:shadow-[0_0_15px_rgba(217,70,239,0.25)] transition-all"
          />
        </div>

        <div>
          <label className="mb-2 block text-[13px] font-semibold text-slate-200">
            Password
          </label>
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            placeholder="Minimum 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-[#0e111d] px-4 py-3.5 text-[14px] text-white placeholder-slate-500 focus:border-[#d946ef] focus:outline-none focus:ring-1 focus:ring-[#d946ef] focus:shadow-[0_0_15px_rgba(217,70,239,0.25)] transition-all"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-[13px] text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 rounded-xl py-3.5 text-[14.5px] font-bold text-white bg-[#d946ef] hover:bg-[#c026d3] shadow-[0_4px_25px_rgba(217,70,239,0.35)] hover:shadow-[0_6px_35px_rgba(217,70,239,0.5)] active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer mt-2"
        >
          <span>{loading ? "Creating..." : "Create workspace account →"}</span>
        </button>
      </form>

      <div className="mt-5 text-center text-[13px] text-slate-400">
        <span>Already registered?</span>{" "}
        <Link
          to="/login"
          className="font-bold text-[#d946ef] hover:text-[#f472b6] hover:underline transition-colors"
        >
          Sign in
        </Link>
      </div>
    </AuthShell>
  );
}

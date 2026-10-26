import { useState, useEffect, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { AuthShell } from "./AuthShell";

export default function LoginPage() {
  const { login, status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // If already authenticated, redirect immediately to dashboard or intended route
  useEffect(() => {
    if (status === "authenticated") {
      navigate(location.state?.from ?? "/", { replace: true });
    }
  }, [status, navigate, location.state?.from]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate(location.state?.from ?? "/", { replace: true });
    } catch {
      setError("Incorrect email or password. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      heading="Welcome back"
      sub="Your clinical knowledge workspace awaits."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="mb-2 block text-[13px] font-semibold text-slate-200">
            Email address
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
          <div className="flex items-center justify-between mb-2">
            <label className="block text-[13px] font-semibold text-slate-200">
              Password
            </label>
            <button
              type="button"
              onClick={() => alert("Please contact your clinical administrator to reset your password.")}
              className="text-[12.5px] font-medium text-[#d946ef] hover:text-[#f472b6] transition-colors cursor-pointer"
            >
              Forgot password?
            </button>
          </div>
          <input
            type="password"
            autoComplete="current-password"
            required
            placeholder="Enter your password"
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
          <span>{loading ? "Signing in..." : "Sign in to MediStruct →"}</span>
        </button>
      </form>

      <div className="mt-5 text-center text-[13px] text-slate-400">
        <span>New to MediStruct?</span>{" "}
        <Link
          to="/register"
          className="font-bold text-[#d946ef] hover:text-[#f472b6] hover:underline transition-colors"
        >
          Create account
        </Link>
      </div>
    </AuthShell>
  );
}

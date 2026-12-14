import { useState } from "react";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { logout } from "../../features/auth/api/authApi.js";
import { useAuthState } from "../../features/auth/authStateContext.js";

export function PortalLayout({ title, links }) {
  const navigate = useNavigate();
  const { user, isLoading } = useAuthState();
  const [logoutError, setLogoutError] = useState("");

  async function signOut() {
    setLogoutError("");
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      setLogoutError(error?.message || "Unable to sign out. Please try again.");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Link className="text-lg font-bold tracking-tight" to="/">NutriCart AI</Link>
          <nav aria-label={`${title} navigation`} className="flex flex-wrap gap-4 text-sm">
            {links.map((link) => <Link className="text-slate-600 hover:text-emerald-700" key={link.to} to={link.to}>{link.label}</Link>)}
          </nav>
          {user ? <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50" onClick={() => void signOut()} type="button">Sign out</button> : <Link className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50" to="/login">Sign in</Link>}
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-3 text-xs text-slate-500 sm:px-6">
        {user ? `${title} layout · Signed in as ${user.email}` : `${title} layout · Sign in to access account features`}
      </div>
      {logoutError && <p className="mx-auto max-w-7xl px-4 pb-3 text-sm text-rose-700 sm:px-6" role="alert">{logoutError}</p>}
      {isLoading ? <p className="mx-auto max-w-7xl px-4 py-8 text-slate-600" role="status">Checking your session…</p> : user ? <Outlet /> : <section className="mx-auto mt-8 max-w-xl rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm"><h1 className="text-xl font-semibold">Sign in required</h1><p className="mt-2 text-sm text-slate-600">Sign in to access the {title.toLowerCase()} workspace.</p><Link className="mt-4 inline-flex rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800" to="/login">Sign in</Link></section>}
    </div>
  );
}

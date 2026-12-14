import { useState } from "react";
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useCart } from "../../features/cart/hooks/useCart.js";
import { AiAssistantProvider, AiAssistantWidget } from "../../features/ai/components/AiAssistant.jsx";
import { logout } from "../../features/auth/api/authApi.js";
import { useAuthState } from "../../features/auth/authStateContext.js";

function money(amountMinor, currency) {
  if (!Number.isSafeInteger(amountMinor) || !currency) return "";
  try {
    const digits = new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amountMinor / (10 ** digits));
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

function Icon({ name, className = "h-5 w-5" }) {
  const paths = {
    cart: <><path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.5a2 2 0 0 0 1.9-1.4L22 8H6" /><circle cx="10" cy="21" r="1" /><circle cx="18" cy="21" r="1" /></>,
    filter: <><path d="M4 6h16M4 12h16M4 18h16" /><circle cx="9" cy="6" r="2" fill="white" /><circle cx="16" cy="12" r="2" fill="white" /><circle cx="11" cy="18" r="2" fill="white" /></>,
    browse: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
    orders: <><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" /></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    nutrition: <><path d="M12 21c-4-3-7-6.2-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 3.8-3 7-7 10Z" /><path d="M12 8c0-2 1-4 3-5" /></>,
  };
  return <svg aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">{paths[name]}</svg>;
}

function cartItemCount(cart) {
  return Array.isArray(cart?.items) ? cart.items.reduce((total, item) => total + (Number.isSafeInteger(item.quantity) ? item.quantity : 0), 0) : 0;
}

function cartTotalLabel(cart) {
  const subtotals = Object.entries(cart?.currencySubtotals || {});
  return subtotals.length === 1 ? money(subtotals[0][1], subtotals[0][0]) : "";
}

export function BuyerLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchDraft, setSearchDraft] = useState("");
  const [pendingCartCount, setPendingCartCount] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const { user } = useAuthState();
  const cartQuery = useCart();
  const cart = cartQuery.data;
  const searchText = location.pathname === "/buyer" ? searchParams.get("q") || "" : searchDraft;
  const cartCount = Math.max(0, cartItemCount(cart) + pendingCartCount);
  const cartTotal = cartTotalLabel(cart);
  const cartNeedsSignIn = [401, 403].includes(cartQuery.error?.status);
  const isShopHome = location.pathname === "/buyer";
  const [profileOpen, setProfileOpen] = useState(false);

  function updateSearch(value) {
    if (location.pathname !== "/buyer") {
      setSearchDraft(value);
      return;
    }
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value.trim()) next.set("q", value);
      else next.delete("q");
      return next;
    }, { replace: true });
  }

  function submitSearch(event) {
    event.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (searchText.trim()) next.set("q", searchText);
    else next.delete("q");
    navigate(`/buyer${next.size ? `?${next}` : ""}`);
  }

  function clearSearch() {
    if (location.pathname === "/buyer") {
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("q");
        return next;
      }, { replace: true });
    } else {
      setSearchDraft("");
      navigate("/buyer");
    }
  }

  async function signOut() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      setLogoutError(error?.message || "Unable to sign out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <AiAssistantProvider>
    <div className="min-h-screen bg-[#f5f8f3] pb-28 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-emerald-950/10 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6 lg:flex-nowrap lg:gap-6">
          <Link aria-label="NutriCart home" className="flex min-w-fit items-center gap-2 text-emerald-900" to="/buyer">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <Icon name="nutrition" className="h-6 w-6" />
            </span>
            <span className="leading-tight">
              <span className="block text-lg font-extrabold tracking-tight">NutriCart</span>
              <span className="hidden text-[11px] text-slate-500 sm:block">Your nutrition & grocery partner</span>
            </span>
          </Link>

          <form aria-label="Search groceries" className="order-3 flex w-full flex-1 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100 lg:order-none lg:mx-auto lg:max-w-xl" onSubmit={submitSearch} role="search">
            <Icon name="search" className="h-5 w-5 shrink-0 text-slate-500" />
            <input
              aria-label="Search groceries"
              className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2.5 text-sm outline-none placeholder:text-slate-400 focus:ring-0"
              onChange={(event) => updateSearch(event.target.value)}
              placeholder="Search fresh groceries, protein, vitamins..."
              type="search"
              value={searchText}
            />
            {searchText && <button aria-label="Clear search" className="mr-2 rounded-full px-2 py-1 text-slate-500 hover:bg-slate-200" onClick={clearSearch} type="button">×</button>}
            <Link aria-label="Browse category filters" className="rounded-md p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700" to={`/buyer${searchText.trim() ? `?q=${encodeURIComponent(searchText)}` : ""}#category-filters`}>
              <Icon name="filter" className="h-5 w-5" />
            </Link>
          </form>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 sm:inline-flex">
              <Icon name="pin" className="h-4 w-4 text-emerald-700" />
              Delivery at checkout
            </span>
            <Link aria-label="User Settings" className="rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:border-emerald-300 hover:bg-emerald-50" to="/buyer/settings/nutrition-preferences">
              <span className="hidden sm:inline">Settings</span>
              <span className="sm:hidden">⚙</span>
            </Link>
            {user ? <button className="rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-50" disabled={loggingOut} onClick={() => void signOut()} type="button">{loggingOut ? "Signing out…" : "Sign out"}</button> : <Link className="rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:border-emerald-300 hover:bg-emerald-50" to="/login">Sign in</Link>}
            <div className="relative">
              <button aria-expanded={profileOpen} aria-haspopup="menu" aria-label="Profile menu" className="grid h-10 w-10 place-items-center rounded-full border border-slate-200 bg-white font-semibold text-emerald-800 hover:bg-emerald-50" onClick={() => setProfileOpen((value) => !value)} type="button">{user ? (user.displayName || "U").slice(0, 1).toUpperCase() : "♙"}</button>
              {profileOpen && <div className="absolute right-0 top-12 z-50 min-w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg" role="menu">
                <Link className="block rounded-lg px-3 py-2 text-sm hover:bg-emerald-50" onClick={() => setProfileOpen(false)} role="menuitem" to="/buyer/settings/nutrition-preferences">My Profile</Link>
                <Link className="block rounded-lg px-3 py-2 text-sm hover:bg-emerald-50" onClick={() => setProfileOpen(false)} role="menuitem" to="/buyer/settings/nutrition-preferences">Account Settings</Link>
                <Link className="block rounded-lg px-3 py-2 text-sm hover:bg-emerald-50" onClick={() => setProfileOpen(false)} role="menuitem" to="/buyer/checkout">My Addresses</Link>
                {user && <button className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-emerald-50 disabled:opacity-50" disabled={loggingOut} onClick={() => void signOut()} role="menuitem" type="button">{loggingOut ? "Signing out…" : "Logout"}</button>}
              </div>}
            </div>
            <Link aria-label={cartNeedsSignIn ? "Sign in to access your cart" : cartQuery.isError ? `Cart unavailable: ${cartQuery.error.message}` : `Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}${cartTotal ? `, ${cartTotal}` : ""}`} className="relative inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm font-semibold shadow-sm hover:border-emerald-300 hover:bg-emerald-50" to={cartNeedsSignIn ? "/login" : "/buyer/cart"}>
              <Icon name="cart" className="h-4 w-4 text-emerald-700" />
              <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-emerald-700 px-1 text-[10px] font-bold text-white">{cartCount}</span>
              <span aria-live="polite" className="hidden sm:inline">{cartNeedsSignIn ? "Sign in" : cartQuery.isError ? "Cart unavailable" : `Cart (${cartCount})${cartTotal ? ` · ${cartTotal}` : ""}`}</span>
              <span aria-live="polite" className="sm:hidden">{cartNeedsSignIn ? "Sign in" : cartQuery.isError ? "Cart" : `Cart (${cartCount})`}</span>
            </Link>
          </div>
        </div>
        {cartQuery.isError && (
          <p className={`mx-auto max-w-[1440px] px-4 pb-2 text-right text-xs sm:px-6 ${cartNeedsSignIn ? "text-slate-500" : "text-rose-700"}`} role={cartNeedsSignIn ? "status" : "alert"}>
            {cartNeedsSignIn ? "Sign in to sync your cart." : `Cart could not be loaded: ${cartQuery.error.message}`}
          </p>
        )}
        {logoutError && <p className="mx-auto max-w-[1440px] px-4 pb-2 text-right text-xs text-rose-700 sm:px-6" role="alert">{logoutError}</p>}
      </header>

      <div className="border-b border-emerald-900/10 bg-emerald-50/70">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs sm:px-6">
          <p><span className="font-semibold text-emerald-900">Nutrition-first shopping</span><span className="mx-2 text-emerald-700/40">•</span><span className="text-slate-600">Find food that fits your day</span></p>
          <p className="text-slate-600"><span className="font-semibold text-emerald-800">Nutrition details</span> are shown when verified</p>
        </div>
      </div>

      <Outlet context={{ adjustPendingCartCount: (delta) => setPendingCartCount((count) => count + delta) }} />

      <nav aria-label="Buyer navigation" className="fixed bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-slate-200 bg-white/95 p-2 shadow-[0_8px_32px_rgba(15,23,42,0.18)] backdrop-blur">
        <Link aria-current={isShopHome ? "page" : undefined} className={`flex min-w-[68px] flex-col items-center gap-0.5 rounded-full px-3 py-2 text-[11px] font-semibold ${isShopHome ? "bg-emerald-50 text-emerald-800" : "text-slate-500 hover:bg-slate-50"}`} to="/buyer">
          <Icon name="browse" className="h-5 w-5" />Browse
        </Link>
        <Link aria-current={location.pathname === "/buyer/orders" ? "page" : undefined} className={`flex min-w-[68px] flex-col items-center gap-0.5 rounded-full px-3 py-2 text-[11px] font-semibold ${location.pathname === "/buyer/orders" ? "bg-emerald-50 text-emerald-800" : "text-slate-500 hover:bg-slate-50"}`} to="/buyer/orders"><Icon name="orders" className="h-5 w-5" />Order History</Link>
        <button className="flex min-w-[68px] cursor-not-allowed flex-col items-center gap-0.5 rounded-full px-3 py-2 text-[11px] font-semibold text-slate-400" disabled title="Diet plans are coming soon" type="button">
          <Icon name="nutrition" className="h-5 w-5" />Diet Plans
        </button>
      </nav>
      <AiAssistantWidget />
    </div>
    </AiAssistantProvider>
  );
}

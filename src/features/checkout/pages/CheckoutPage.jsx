import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useCart } from "../../cart/hooks/useCart.js";
import { checkoutQueryKey, useCancelCheckout, useCreateCheckout } from "../hooks/useCheckout.js";
import { checkoutApi } from "../api/checkoutApi.js";

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD", "JPY", "SGD"];

export function CheckoutPage() {
  const cart = useCart();
  const create = useCreateCheckout();
  const cancel = useCancelCheckout();
  const [checkoutCurrency, setCheckoutCurrency] = useState("");
  const [checkout, setCheckout] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => globalThis.crypto?.randomUUID?.() || `checkout-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const addressSearchRef = useRef(null);
  const [placesReady, setPlacesReady] = useState(false);
  const [addressCoordinates, setAddressCoordinates] = useState(null);
  const blocked = cart.data?.items?.some((item) => item.availabilityStatus !== "available" || item.priceChanged);
  const currentCurrency = checkoutCurrency || Object.keys(cart.data?.currencySubtotals || {})[0] || "USD";
  const checkoutStatus = useQuery({
    queryKey: checkoutQueryKey(checkout?.id),
    queryFn: ({ signal }) => checkoutApi.get(checkout.id, signal),
    enabled: Boolean(checkout?.id),
    refetchInterval: checkout?.status === "pending_payment" ? 15_000 : false,
  });
  const activeCheckout = checkoutStatus.data || checkout;

  useEffect(() => {
    const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!key || !addressSearchRef.current) return undefined;
    let cancelled = false;
    const attach = () => {
      if (cancelled || !window.google?.maps?.places || !addressSearchRef.current) return;
      const autocomplete = new window.google.maps.places.Autocomplete(addressSearchRef.current, { fields: ["formatted_address", "address_components", "geometry"], types: ["address"] });
      autocomplete.addListener("place_changed", () => {
        const place = autocomplete.getPlace();
        const parts = {};
        for (const component of place.address_components || []) for (const type of component.types) parts[type] = component.long_name;
        const setField = (name, value) => { const node = document.querySelector(`[name="${name}"]`); if (node && value) { node.value = value; node.dispatchEvent(new Event("input", { bubbles: true })); } };
        setField("addressLines", place.formatted_address || "");
        setField("locality", parts.locality || parts.postal_town || parts.sublocality || "");
        setField("region", parts.administrative_area_level_1 || "");
        setField("postalCode", parts.postal_code || "");
        setField("countryCode", parts.country ? (place.address_components.find((item) => item.types.includes("country"))?.short_name || "") : "");
        if (place.geometry?.location) setAddressCoordinates({ latitude: place.geometry.location.lat(), longitude: place.geometry.location.lng() });
      });
      setPlacesReady(true);
    };
    if (window.google?.maps?.places) attach();
    else {
      const existing = document.querySelector("script[data-google-places]");
      if (existing) { existing.addEventListener("load", attach, { once: true }); return () => { cancelled = true; }; }
      const script = document.createElement("script");
      script.dataset.googlePlaces = "true";
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places`;
      script.async = true;
      script.onload = attach;
      script.onerror = () => setPlacesReady(false);
      document.head.appendChild(script);
    }
    return () => { cancelled = true; };
  }, []);

  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const lines = String(fields.get("addressLines") || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    create.mutate({
      idempotencyKey,
      body: {
        checkoutCurrency: String(fields.get("checkoutCurrency") || "").toUpperCase(),
        address: {
          recipientName: fields.get("recipientName"), phone: fields.get("phone"), addressLines: lines,
          locality: fields.get("locality"), region: fields.get("region"), postalCode: fields.get("postalCode"), countryCode: fields.get("countryCode"),
          ...(addressCoordinates ? { latitude: addressCoordinates.latitude, longitude: addressCoordinates.longitude } : {})
        }
      },
    }, { onSuccess: (result) => setCheckout(result.order) });
  }

  function cancelCheckout() {
    cancel.mutate(checkout.id, { onSuccess: (result) => setCheckout(result) });
  }

  function retry() {
    setCheckout(null);
    setIdempotencyKey(globalThis.crypto?.randomUUID?.() || `checkout-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link className="text-sm font-semibold text-emerald-800 hover:underline" to="/buyer/cart">← Back to cart</Link>
      <h1 className="mt-3 text-3xl font-bold">Checkout</h1>
      {cart.isPending && <p className="mt-5" role="status">Loading cart…</p>}
      {cart.isError && <p className="mt-5 rounded-lg bg-rose-50 p-4 text-rose-800" role="alert">{cart.error.message}</p>}
      {cart.isSuccess && cart.data.items.length === 0 && !checkout && <p className="mt-5 rounded-lg bg-white p-5">Your cart is empty. <Link className="font-semibold text-emerald-800" to="/buyer">Browse products</Link></p>}
      {cart.isSuccess && cart.data.items.length > 0 && !checkout && (
        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_20rem]">
          <form className="space-y-4 rounded-xl border border-slate-200 bg-white p-5" onSubmit={submit}>
            <h2 className="text-lg font-semibold">Select checkout currency and fulfillment address</h2>
            <label className="block text-sm font-medium">Checkout currency
              <input autoComplete="off" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 uppercase placeholder:normal-case" list="checkout-currencies" maxLength={3} minLength={3} name="checkoutCurrency" onChange={(event) => setCheckoutCurrency(event.target.value.toUpperCase())} pattern="[A-Za-z]{3}" placeholder="Choose checkout currency" required value={currentCurrency} />
              <datalist id="checkout-currencies">{[...new Set([...CURRENCIES, ...Object.keys(cart.data.currencySubtotals)])].map((code) => <option key={code} value={code} />)}</datalist>
            </label>
            <label className="block text-sm font-medium">Recipient name<input autoComplete="name" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={120} minLength={2} name="recipientName" placeholder="Enter recipient name" required /></label>
            <label className="block text-sm font-medium">Phone<input autoComplete="tel" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={30} minLength={5} name="phone" placeholder="Enter phone number" required /></label>
            <label className="block text-sm font-medium">Delivery location<input autoComplete="off" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" onChange={() => setAddressCoordinates(null)} placeholder={placesReady ? "Search your delivery location…" : "Search your delivery location or enter it below"} ref={addressSearchRef} type="search" /></label>
            <label className="block text-sm font-medium">Address lines<textarea autoComplete="street-address" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={500} name="addressLines" placeholder="Enter street address and apartment details" required rows={2} /></label>
            <input name="latitude" type="hidden" value={addressCoordinates?.latitude ?? ""} readOnly /><input name="longitude" type="hidden" value={addressCoordinates?.longitude ?? ""} readOnly />
            <label className="block text-sm font-medium">City / locality<input autoComplete="address-level2" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={100} name="locality" placeholder="Enter city or locality" required /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">Region / state<input autoComplete="address-level1" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={100} name="region" placeholder="Enter region or state" /></label>
              <label className="block text-sm font-medium">Postal code<input autoComplete="postal-code" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={32} name="postalCode" placeholder="Enter postal code" /></label>
            </div>
            <label className="block text-sm font-medium">Country code<input autoComplete="country" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 uppercase placeholder:normal-case" maxLength={2} minLength={2} name="countryCode" pattern="[A-Za-z]{2}" placeholder="Enter 2-letter country code" required /></label>
            {blocked && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">Resolve unavailable items and acknowledge changed prices in your cart before checkout.</p>}
            {create.isError && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{create.error.message}</p>}
            <button className="w-full rounded-lg bg-emerald-700 px-4 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={create.isPending || blocked} type="submit">{create.isPending ? "Reserving inventory…" : "Reserve and continue"}</button>
          </form>
          <aside className="h-fit rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Currency subtotals</h2>
            <dl className="mt-3 space-y-2">{Object.entries(cart.data.currencySubtotals).map(([currency, amount]) => <div className="flex justify-between" key={currency}><dt>{currency}</dt><dd className="font-semibold tabular-nums">{amount.toLocaleString()} minor units</dd></div>)}</dl>
            <p className="mt-4 text-xs text-slate-600">Final checkout totals use the server’s current catalog prices and a recorded exchange quote. Inventory is reserved for 15 minutes. Payment is not part of this stage.</p>
          </aside>
        </div>
      )}
      {checkout && (
        <section className="mt-6 rounded-xl border border-emerald-200 bg-white p-6" aria-live="polite">
          <h2 className="text-xl font-bold">{activeCheckout.status === "pending_payment" ? "Checkout reserved" : "Checkout closed"}</h2>
          <p className="mt-2">Order {activeCheckout.orderNumber} · {activeCheckout.status.replaceAll("_", " ")}</p>
          {activeCheckout.status === "pending_payment" && <p className="mt-2 text-sm text-slate-700">Reserved until {new Date(activeCheckout.reservationExpiresAt).toLocaleString()}. Payment is not enabled yet; inventory will release automatically at expiry.</p>}
          {checkoutStatus.isError && <p className="mt-2 text-sm text-rose-700" role="alert">{checkoutStatus.error.message}</p>}
          {cancel.isError && <p className="mt-3 text-sm text-rose-700" role="alert">{cancel.error.message}</p>}
          {activeCheckout.status === "pending_payment" && <button className="mt-5 rounded-lg border border-slate-300 px-4 py-2 font-semibold disabled:opacity-50" disabled={cancel.isPending} onClick={cancelCheckout} type="button">{cancel.isPending ? "Releasing inventory…" : "Cancel checkout and release inventory"}</button>}
          {activeCheckout.status === "cancelled" && <button className="mt-5 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white" onClick={retry} type="button">Start checkout again</button>}
        </section>
      )}
    </main>
  );
}

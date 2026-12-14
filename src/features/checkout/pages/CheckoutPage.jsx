import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useCart } from "../../cart/hooks/useCart.js";
import { checkoutQueryKey, useCancelCheckout, useCreateCheckout } from "../hooks/useCheckout.js";
import { checkoutApi } from "../api/checkoutApi.js";
import { getContactProfile, updateContactProfile } from "../../auth/api/authApi.js";
import { useAuthState } from "../../auth/authStateContext.js";

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD", "JPY", "SGD"];

export function CheckoutPage() {
  const { user } = useAuthState();
  const cart = useCart();
  const create = useCreateCheckout();
  const cancel = useCancelCheckout();
  const [checkoutCurrency, setCheckoutCurrency] = useState("");
  const [checkout, setCheckout] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => globalThis.crypto?.randomUUID?.() || `checkout-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const addressSearchRef = useRef(null);
  const [placesReady, setPlacesReady] = useState(false);
  const [addressCoordinates, setAddressCoordinates] = useState(null);
  const [contactProfile, setContactProfile] = useState(null);
  const [formValues, setFormValues] = useState({ recipientName: user?.displayName || "", email: user?.email || "", phone: "", addressId: "", addressLines: "", locality: "", region: "", postalCode: "", countryCode: "" });
  const [deliverySearch, setDeliverySearch] = useState("");
  const [saveToProfile, setSaveToProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState("");
  const [addressError, setAddressError] = useState("");
  const profileQuery = useQuery({ queryKey: ["auth", "contact-profile"], queryFn: getContactProfile, retry: false, staleTime: 60_000 });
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
    const profile = profileQuery.data?.contactProfile;
    if (!profile) return;
    setContactProfile(profile);
    const defaultAddress = profile.addresses?.[0];
    setFormValues((current) => ({
      ...current,
      recipientName: current.recipientName || profile.displayName || user?.displayName || "",
      email: current.email || profile.email || user?.email || "",
      phone: current.phone || profile.phone || "",
      ...(defaultAddress && !current.addressId && !current.addressLines ? {
        addressId: defaultAddress.id, recipientName: current.recipientName || defaultAddress.recipientName || profile.displayName || user?.displayName || "",
        phone: current.phone || defaultAddress.phone || profile.phone || "", addressLines: defaultAddress.addressLines.join("\n"),
        locality: defaultAddress.locality, region: defaultAddress.region || "", postalCode: defaultAddress.postalCode || "", countryCode: defaultAddress.countryCode
      } : {})
    }));
    if (defaultAddress && !formValues.addressId && !formValues.addressLines) {
      setAddressCoordinates(defaultAddress.latitude != null && defaultAddress.longitude != null ? { latitude: defaultAddress.latitude, longitude: defaultAddress.longitude } : null);
      setDeliverySearch(defaultAddress.addressLines.join(", "));
    }
  }, [profileQuery.data, user]);

  function updateField(name, value) {
    setFormValues((current) => ({ ...current, [name]: value }));
    if (["addressLines", "locality", "region", "postalCode", "countryCode"].includes(name)) setAddressCoordinates(null);
  }

  function selectSavedAddress(addressId) {
    const address = contactProfile?.addresses?.find((item) => item.id === addressId);
    setAddressCoordinates(address?.latitude != null && address?.longitude != null ? { latitude: address.latitude, longitude: address.longitude } : null);
    setFormValues((current) => address ? {
      ...current, addressId, recipientName: address.recipientName || current.recipientName, phone: address.phone || current.phone,
      addressLines: address.addressLines.join("\n"), locality: address.locality, region: address.region || "", postalCode: address.postalCode || "", countryCode: address.countryCode
    } : { ...current, addressId: "", addressLines: "", locality: "", region: "", postalCode: "", countryCode: "" });
    setDeliverySearch(address ? address.addressLines.join(", ") : "");
  }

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
        const street = [parts.street_number, parts.route].filter(Boolean).join(" ");
        setFormValues((current) => ({ ...current,
          addressLines: [street || parts.premise, parts.subpremise].filter(Boolean).join("\n") || place.formatted_address || current.addressLines,
          locality: parts.locality || parts.postal_town || parts.sublocality || current.locality,
          region: parts.administrative_area_level_1 || current.region,
          postalCode: parts.postal_code || current.postalCode,
          countryCode: place.address_components.find((item) => item.types.includes("country"))?.short_name || current.countryCode,
          addressId: ""
        }));
        setDeliverySearch(place.formatted_address || "");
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
  }, [cart.isSuccess, cart.data?.items?.length]);

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const lines = String(fields.get("addressLines") || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.length || lines.length > 3 || lines.some((line) => line.length < 2 || line.length > 160)) {
      setAddressError("Enter one to three address lines, with each line between 2 and 160 characters.");
      return;
    }
    setAddressError("");
    setProfileSaveError("");
    const selected = contactProfile?.addresses?.find((item) => item.id === formValues.addressId);
    let shouldSave = saveToProfile;
    const nextAddress = {
      recipientName: formValues.recipientName.trim(), phone: formValues.phone.trim(), addressLines: lines,
      locality: formValues.locality.trim(), region: formValues.region.trim(), postalCode: formValues.postalCode.trim(), countryCode: formValues.countryCode.trim().toUpperCase(), ...(selected?.label ? { label: selected.label } : {}),
      ...(addressCoordinates ? { latitude: addressCoordinates.latitude, longitude: addressCoordinates.longitude } : {})
    };
    if (shouldSave) {
      const changedProfileContact = formValues.recipientName.trim() !== (contactProfile?.displayName || "") || formValues.phone.trim() !== (contactProfile?.phone || "");
      let selectedAddressChanged = false;
      if (selected) {
      const savedSnapshot = JSON.stringify({ recipientName: selected.recipientName, phone: selected.phone, addressLines: selected.addressLines, locality: selected.locality, region: selected.region || "", postalCode: selected.postalCode || "", countryCode: selected.countryCode });
      const nextSnapshot = JSON.stringify({ recipientName: nextAddress.recipientName, phone: nextAddress.phone, addressLines: nextAddress.addressLines, locality: nextAddress.locality, region: nextAddress.region, postalCode: nextAddress.postalCode, countryCode: nextAddress.countryCode });
        selectedAddressChanged = savedSnapshot !== nextSnapshot;
      }
      if ((selectedAddressChanged || changedProfileContact) && !window.confirm("This will replace saved profile contact details or the selected address. Continue?")) shouldSave = false;
    }
    if (shouldSave) {
      try {
        const saved = await updateContactProfile({ displayName: formValues.recipientName.trim(), phone: formValues.phone.trim(), address: nextAddress, ...(formValues.addressId ? { addressId: formValues.addressId } : {}) });
        setContactProfile(saved.contactProfile);
        const storedAddress = saved.contactProfile.addresses.find((address) => address.addressLines.join("\n") === lines.join("\n") && address.locality === nextAddress.locality);
        if (storedAddress) setFormValues((current) => ({ ...current, addressId: storedAddress.id }));
      } catch (error) {
        setProfileSaveError(error?.message || "Could not save your address to your profile.");
        return;
      }
    }
    create.mutate({
      idempotencyKey,
      body: {
        checkoutCurrency: String(fields.get("checkoutCurrency") || "").toUpperCase(),
        address: {
          recipientName: formValues.recipientName.trim(), email: formValues.email.trim(), phone: formValues.phone.trim(), addressLines: lines,
          locality: formValues.locality.trim(), region: formValues.region.trim(), postalCode: formValues.postalCode.trim(), countryCode: formValues.countryCode.trim().toUpperCase(),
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
            {contactProfile?.addresses?.length > 0 && <label className="block text-sm font-medium">Saved delivery address
              <select className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3" onChange={(event) => selectSavedAddress(event.target.value)} value={formValues.addressId}>
                <option value="">Enter a new address</option>
                {contactProfile.addresses.map((address) => <option key={address.id} value={address.id}>{address.label || `${address.locality}, ${address.countryCode}`}</option>)}
              </select>
            </label>}
            <label className="block text-sm font-medium">Recipient name<input autoComplete="name" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={120} minLength={2} name="recipientName" onChange={(event) => updateField("recipientName", event.target.value)} placeholder="Enter recipient name" required value={formValues.recipientName} /></label>
            <label className="block text-sm font-medium">Email<input autoComplete="email" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={320} name="email" onChange={(event) => updateField("email", event.target.value)} placeholder="Enter your email address" required type="email" value={formValues.email} /></label>
            <p className="-mt-3 text-xs text-slate-500">Changing this checkout email will not change your sign-in email.</p>
            <label className="block text-sm font-medium">Phone<input autoComplete="tel" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={30} minLength={5} name="phone" onChange={(event) => updateField("phone", event.target.value)} pattern="[+0-9(). -]+" placeholder="Enter phone number" required value={formValues.phone} /></label>
            <label className="block text-sm font-medium">Delivery location<input autoComplete="off" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" onChange={(event) => { setDeliverySearch(event.target.value); setAddressCoordinates(null); }} placeholder={placesReady ? "Search your delivery location…" : "Search your delivery location or enter it below"} ref={addressSearchRef} type="search" value={deliverySearch} /></label>
            <label className="block text-sm font-medium">Address lines<textarea autoComplete="street-address" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={500} name="addressLines" onChange={(event) => updateField("addressLines", event.target.value)} placeholder="Enter street address and apartment details" required rows={2} value={formValues.addressLines} /></label>
            <input name="latitude" type="hidden" value={addressCoordinates?.latitude ?? ""} readOnly /><input name="longitude" type="hidden" value={addressCoordinates?.longitude ?? ""} readOnly />
            <label className="block text-sm font-medium">City / locality<input autoComplete="address-level2" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={100} name="locality" onChange={(event) => updateField("locality", event.target.value)} placeholder="Enter city or locality" required value={formValues.locality} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">Region / state<input autoComplete="address-level1" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={100} name="region" onChange={(event) => updateField("region", event.target.value)} placeholder="Enter region or state" value={formValues.region} /></label>
              <label className="block text-sm font-medium">Postal code<input autoComplete="postal-code" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 placeholder:text-slate-400" maxLength={32} name="postalCode" onChange={(event) => updateField("postalCode", event.target.value)} placeholder="Enter postal code" value={formValues.postalCode} /></label>
            </div>
            <label className="block text-sm font-medium">Country code<input autoComplete="country" className="mt-1 block w-full rounded-lg border border-slate-300 p-3 uppercase placeholder:normal-case" maxLength={2} minLength={2} name="countryCode" onChange={(event) => updateField("countryCode", event.target.value.toUpperCase())} pattern="[A-Za-z]{2}" placeholder="Enter 2-letter country code" required value={formValues.countryCode} /></label>
            {addressError && <p className="text-sm text-rose-700" role="alert">{addressError}</p>}
            <label className="flex items-start gap-2 text-sm text-slate-700"><input checked={saveToProfile} className="mt-1 accent-emerald-700" onChange={(event) => setSaveToProfile(event.target.checked)} type="checkbox" />Save these contact and delivery details to my profile</label>
            {profileSaveError && <p className="text-sm text-rose-700" role="alert">{profileSaveError}</p>}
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

import { useState } from "react";
import { Link } from "react-router-dom";
import { useCart, useClearCart, useRemoveCartItem, useUpdateCartItem } from "../hooks/useCart.js";
import { CartNutritionDashboard } from "../components/CartNutritionDashboard.jsx";

function money(amountMinor, currency) {
  if (!Number.isSafeInteger(amountMinor) || !currency) return "Price unavailable";
  try {
    const digits = new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amountMinor / (10 ** digits));
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

const availabilityLabels = {
  available: "Available",
  insufficient_stock: "Stock is lower than your quantity",
  out_of_stock: "Out of stock",
  product_unavailable: "Product unavailable",
  variant_unavailable: "Variant unavailable",
  seller_unavailable: "Seller unavailable",
};

function CartProductImage({ image, name }) {
  const [failed, setFailed] = useState(false);
  return <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-emerald-50 sm:h-28 sm:w-28">
    {image && !failed ? <img alt={image.altText || name || "Product"} className="h-full w-full rounded-xl object-contain" loading="lazy" onError={() => setFailed(true)} src={image.url} /> : <span aria-label={`Image unavailable for ${name || "product"}`} className="text-3xl" role="img">🌱</span>}
  </div>;
}

export function CartPage() {
  const cartQuery = useCart();
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();
  const clear = useClearCart();
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState("");
  const anyMutationPending = update.isPending || remove.isPending || clear.isPending;
  const cart = cartQuery.data;
  let displayedItems = cart?.items || [];
  if (clear.isPending) displayedItems = [];
  if (remove.isPending) displayedItems = displayedItems.filter((item) => item.itemId !== remove.variables);
  if (update.isPending && Number.isSafeInteger(update.variables?.body?.quantity)) {
    displayedItems = displayedItems.map((item) => item.itemId === update.variables.itemId
      ? { ...item, quantity: update.variables.body.quantity }
      : item);
  }
  const previewingCart = clear.isPending || remove.isPending || (update.isPending && Number.isSafeInteger(update.variables?.body?.quantity));
  const computedCurrencySubtotals = displayedItems.reduce((totals, item) => {
    const pricing = item.currentPricing;
    if (item.availabilityStatus !== "available" || !pricing || !/^[A-Z]{3}$/.test(pricing.currency || "") || !Number.isSafeInteger(pricing.effectivePriceMinor)) return totals;
    const lineTotal = pricing.effectivePriceMinor * item.quantity;
    if (Number.isSafeInteger(lineTotal)) totals[pricing.currency] = (totals[pricing.currency] || 0) + lineTotal;
    return totals;
  }, {});
  const currencySubtotals = previewingCart ? computedCurrencySubtotals : (cart?.currencySubtotals || computedCurrencySubtotals);

  const updateQuantity = (item, quantity) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;
    setMessage("");
    update.mutate({ itemId: item.itemId, body: { quantity } }, { onError: (error) => setMessage(error.message) });
  };

  const acknowledgePrice = (item) => {
    setMessage("");
    update.mutate({
      itemId: item.itemId,
      body: {
        acknowledgePriceChange: true,
        expectedCurrentPriceMinor: item.currentPricing.effectivePriceMinor,
        expectedCurrentCurrency: item.currentPricing.currency,
      },
    }, { onError: (error) => setMessage(error.message) });
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-semibold uppercase tracking-wide text-emerald-800">Buyer</p><h1 className="mt-1 text-3xl font-bold">Your cart</h1></div>
        <Link className="text-sm font-semibold text-emerald-800 hover:underline" to="/buyer">Continue shopping</Link>
      </div>
      {cartQuery.isPending && <p role="status">Loading cart…</p>}
      {cartQuery.isError && <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-800" role="alert">{cartQuery.error.message}</div>}
      {message && <p className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{message}</p>}
      {update.isError && !message && <p className="mb-4 text-sm text-rose-700" role="alert">{update.error.message}</p>}
      {remove.isError && <p className="mb-4 text-sm text-rose-700" role="alert">{remove.error.message}</p>}
      {clear.isError && <p className="mb-4 text-sm text-rose-700" role="alert">{clear.error.message}</p>}
      {cartQuery.isSuccess && displayedItems.length === 0 && (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-xl font-semibold">Your cart is empty</h2>
          <p className="mt-2 text-slate-600">Browse the marketplace and add products you like.</p>
          <Link className="mt-5 inline-flex rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white" to="/buyer">Browse products</Link>
        </section>
      )}
      {cartQuery.isSuccess && displayedItems.length > 0 && (
        <>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,22rem)] lg:gap-6">
          <section aria-label="Cart items" className="order-1 space-y-3">
            {displayedItems.map((item) => {
              const unavailable = item.availabilityStatus !== "available";
              const price = item.currentPricing;
              const lineTotal = price && Number.isSafeInteger(price.effectivePriceMinor * item.quantity) ? price.effectivePriceMinor * item.quantity : null;
              const image = item.product?.images?.find((entry) => typeof entry?.url === "string" && /^https?:\/\//i.test(entry.url));
              return (
                <article className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" key={item.itemId}>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 gap-4">
                      <CartProductImage image={image} name={item.product?.name} />
                      <div className="min-w-0">
                        <h2 className="font-semibold text-slate-900">{item.product?.name || "Product unavailable"}</h2>
                        <p className="mt-1 text-xs font-medium text-slate-500">{item.product?.brand && item.product.brand !== "Unbranded" ? item.product.brand : "Generic food listing"}</p>
                        <p className="mt-1 text-sm text-slate-600">{item.seller?.companyName || "Seller unavailable"}</p>
                        <p className="mt-1 text-sm text-slate-500">{item.variant?.name || "Variant"}</p>
                      {price && <p className="mt-3 text-sm text-slate-700">
                        {price.discountMinor > 0 && <><del className="mr-2 text-slate-500">{money(price.originalPriceMinor, price.currency)}</del><span className="sr-only">Discounted price </span></>}
                        {money(price.effectivePriceMinor, price.currency)} each
                        {price.discountMinor > 0 && <span className="ml-2 text-emerald-800">Save {money(price.discountMinor, price.currency)}</span>}
                      </p>}
                      {item.priceChanged && price && (
                        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950" role="status">
                          <p>Price changed{item.priceChangeType === "increased" ? " (increased)" : item.priceChangeType === "decreased" ? " (decreased)" : item.priceChangeType === "currency_changed" ? " (currency changed)" : " since this item was added"}.</p>
                          {item.snapshotUnitPriceMinor !== null && <p className="mt-1">Previous: {money(item.snapshotUnitPriceMinor, item.snapshotCurrency)} · Current: {money(price.effectivePriceMinor, price.currency)}</p>}
                          <button className="mt-2 rounded-md border border-amber-700 px-3 py-1.5 font-semibold hover:bg-amber-100 disabled:opacity-50" disabled={anyMutationPending} onClick={() => acknowledgePrice(item)} type="button">Acknowledge current price</button>
                        </div>
                      )}
                      {unavailable && (
                        <p className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="status">
                          {availabilityLabels[item.availabilityStatus] || "Availability needs review"}{item.availabilityReason ? `: ${item.availabilityReason}` : ""}
                          {Number.isSafeInteger(item.availableQuantity) && ` Available now: ${item.availableQuantity}.`}
                        </p>
                      )}
                    </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 sm:min-w-48 sm:flex-col sm:items-end sm:justify-center sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
                      {lineTotal !== null && price && <p className="font-semibold tabular-nums text-slate-900">Subtotal {money(lineTotal, price.currency)}</p>}
                      <div className="flex items-center gap-2" aria-label={`Quantity for ${item.product?.name || "item"}`}>
                        <button aria-label={`Decrease quantity for ${item.product?.name || "item"}`} className="h-9 w-9 rounded-md border border-slate-300 disabled:opacity-50" disabled={anyMutationPending || item.quantity <= 1} onClick={() => updateQuantity(item, item.quantity - 1)} type="button">−</button>
                        <span className="min-w-8 text-center tabular-nums">{item.quantity}</span>
                        <button aria-label={`Increase quantity for ${item.product?.name || "item"}`} className="h-9 w-9 rounded-md border border-slate-300 disabled:opacity-50" disabled={anyMutationPending || unavailable} onClick={() => updateQuantity(item, item.quantity + 1)} type="button">+</button>
                      </div>
                      <button className="text-sm font-semibold text-rose-700 hover:underline disabled:opacity-50" disabled={anyMutationPending} onClick={() => remove.mutate(item.itemId)} type="button">Remove</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
          <aside aria-label="Nutrition and checkout summary" className="order-2 flex min-w-0 flex-col gap-4 self-start lg:sticky lg:top-20">
            <CartNutritionDashboard className="order-2 mb-0 lg:order-1" items={displayedItems} />
            <section className="order-1 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:order-2">
              <h2 className="text-lg font-semibold">Subtotal by currency</h2>
              <p className="mt-1 text-xs text-slate-600">Current product prices. Checkout will calculate the final payment currency.</p>
              <dl className="mt-4 space-y-3">
                {Object.entries(currencySubtotals).map(([currency, amount]) => (
                  <div className="flex justify-between gap-3" key={currency}><dt>{currency}</dt><dd className="font-semibold tabular-nums">{money(amount, currency)}</dd></div>
                ))}
                {Object.keys(currencySubtotals).length === 0 && <p className="text-sm text-slate-600">No currently available items contribute to the subtotal.</p>}
              </dl>
              {cart.items.every((item) => item.availabilityStatus === "available" && !item.priceChanged) && (
                <Link className="mt-5 block w-full rounded-lg bg-emerald-700 px-4 py-2 text-center font-semibold text-white hover:bg-emerald-800" to="/buyer/checkout">Continue to checkout</Link>
              )}
              <button className="mt-5 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50" disabled={anyMutationPending} onClick={() => setConfirmClear(true)} type="button">Clear cart</button>
            </section>
          </aside>
        </div>
        </>
      )}
      {confirmClear && (
        <div aria-labelledby="clear-cart-title" aria-modal="true" className="fixed inset-0 z-10 grid place-items-center bg-slate-950/40 p-4" role="dialog">
          <section className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold" id="clear-cart-title">Clear all cart items?</h2>
            <p className="mt-2 text-sm text-slate-600">This removes every item from your cart.</p>
            <div className="mt-5 flex justify-end gap-3">
              <button className="rounded-lg border border-slate-300 px-4 py-2" onClick={() => setConfirmClear(false)} type="button">Keep cart</button>
              <button className="rounded-lg bg-rose-700 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={anyMutationPending} onClick={() => clear.mutate(undefined, { onSuccess: () => setConfirmClear(false) })} type="button">Clear cart</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

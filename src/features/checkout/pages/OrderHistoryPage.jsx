import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { checkoutApi } from "../api/checkoutApi.js";

const PAGE_SIZE = 20;

function money(amountMinor, currency) {
  if (!Number.isSafeInteger(amountMinor) || !currency) return "Amount unavailable";
  try {
    const digits = new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amountMinor / 10 ** digits);
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

function statusLabel(status = "unknown") {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function OrderCard({ order }) {
  return <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-bold text-slate-900">Order {order.orderNumber || order.id}</h2>
        <p className="mt-1 text-xs text-slate-500">{order.createdAt ? new Date(order.createdAt).toLocaleString() : "Date unavailable"}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{statusLabel(order.status)}</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">Payment: {statusLabel(order.paymentStatus)}</span>
      </div>
    </div>
    <ul className="mt-4 divide-y divide-slate-100">{(order.items || []).map((item) => <li className="flex flex-wrap justify-between gap-2 py-2 text-sm" key={item.orderItemId}>
      <span className="text-slate-700">{item.title || "Product"} <span className="text-slate-500">× {item.quantity}</span></span>
      <span className="font-medium tabular-nums text-slate-800">{money(item.lineTotalMinor, item.currency || order.checkoutCurrency)}</span>
    </li>)}</ul>
    <div className="mt-3 flex justify-between border-t border-slate-100 pt-3 text-sm">
      <span className="font-semibold text-slate-600">Order total</span>
      <span className="font-bold tabular-nums text-slate-900">{money(order.totalMinor, order.checkoutCurrency)}</span>
    </div>
  </article>;
}

export function OrderHistoryPage() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["orders", "mine", page],
    queryFn: ({ signal }) => checkoutApi.list({ page, limit: PAGE_SIZE, signal }),
    staleTime: 30_000,
  });
  const orders = query.data?.items || [];

  return <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-sm font-semibold uppercase tracking-wide text-emerald-800">Buyer</p><h1 className="mt-1 text-3xl font-bold">My orders</h1><p className="mt-1 text-sm text-slate-600">Your order and payment status, with items and totals.</p></div>
      <Link className="rounded-full border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50" to="/buyer">Continue shopping</Link>
    </div>
    {query.isPending && <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-600" role="status">Loading your orders…</p>}
    {query.isError && <section className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-800" role="alert"><h2 className="font-semibold">Orders could not be loaded</h2><p className="mt-1 text-sm">{query.error.message}</p><button className="mt-3 font-semibold underline" onClick={() => query.refetch()} type="button">Try again</button></section>}
    {query.isSuccess && orders.length === 0 && <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><span aria-hidden="true" className="text-4xl">🧾</span><h2 className="mt-3 text-lg font-semibold">No orders yet</h2><p className="mt-1 text-sm text-slate-600">Your completed checkouts will appear here.</p><Link className="mt-4 inline-block rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" to="/buyer">Browse products</Link></section>}
    {orders.length > 0 && <>
      <p className="mb-3 text-sm text-slate-500">{query.data.total} {query.data.total === 1 ? "order" : "orders"}</p>
      <div className="space-y-3">{orders.map((order) => <OrderCard key={order.id} order={order} />)}</div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-40" disabled={page <= 1 || query.isFetching} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
        <span className="text-sm text-slate-500">Page {page}</span>
        <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-40" disabled={!query.data.hasMore || query.isFetching} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
      </div>
    </>}
  </main>;
}

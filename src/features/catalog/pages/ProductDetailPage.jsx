import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { catalogApi } from "../api/catalogApi.js";
import { useAddCartItem } from "../../cart/hooks/useCart.js";

function money(amountMinor, currency) {
  if (!Number.isSafeInteger(amountMinor) || !currency) return "Price unavailable";
  try {
    const digits = new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amountMinor / (10 ** digits));
  } catch { return `${currency} ${(amountMinor / 100).toFixed(2)}`; }
}

function Panel({ title, id, children, className = "" }) {
  return <section aria-labelledby={`${id}-title`} className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 ${className}`} id={id}>
    <h2 className="text-xl font-bold tracking-tight text-slate-950" id={`${id}-title`}>{title}</h2>{children}
  </section>;
}

function ImageFallback({ name }) {
  return <div aria-label={`Image for ${name} unavailable`} className="grid aspect-square place-items-center rounded-2xl bg-emerald-50 text-7xl text-emerald-800" role="img"><span aria-hidden="true">✿</span></div>;
}

function ProductGallery({ product }) {
  const images = (product.images || []).filter((image) => typeof image?.url === "string" && /^https?:\/\//i.test(image.url));
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [broken, setBroken] = useState({});
  const current = images[active];
  function move(step) { if (images.length) setActive((active + step + images.length) % images.length); }
  return <div>
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-3">
      {current && !broken[active] ? <button aria-label="Enlarge product image" className="block aspect-square w-full cursor-zoom-in" onClick={() => setZoom(true)} type="button"><img alt={current.altText || product.name} className="h-full w-full object-contain transition duration-200 group-hover:scale-[1.02]" onError={() => setBroken((value) => ({ ...value, [active]: true }))} src={current.url} /></button> : <ImageFallback name={product.name} />}
      {images.length > 1 && <><button aria-label="Previous image" className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border bg-white/95 text-xl shadow-sm" onClick={() => move(-1)} type="button">‹</button><button aria-label="Next image" className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border bg-white/95 text-xl shadow-sm" onClick={() => move(1)} type="button">›</button><span className="absolute bottom-5 right-5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-700">{active + 1} / {images.length}</span></>}
    </div>
    {images.length > 1 && <div aria-label="Product image thumbnails" className="mt-3 flex gap-3 overflow-x-auto pb-2">{images.map((image, index) => <button aria-label={`Show image ${index + 1}`} aria-pressed={active === index} className={`h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 bg-white p-1 ${active === index ? "border-emerald-700" : "border-slate-200"}`} key={image.url} onClick={() => setActive(index)} type="button"><img alt="" className="h-full w-full object-contain" src={image.url} /></button>)}</div>}
    {zoom && current && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4" onClick={() => setZoom(false)} role="presentation"><button aria-label="Close enlarged image" className="absolute right-5 top-5 rounded-full bg-white px-4 py-2 font-semibold" onClick={() => setZoom(false)} type="button">Close</button><img alt={current.altText || product.name} className="max-h-[90vh] max-w-[95vw] object-contain" onClick={(event) => event.stopPropagation()} src={current.url} /></div>}
  </div>;
}

function verificationLabel(product) {
  const statuses = [product.ingredientStatus, product.allergenStatus].filter(Boolean);
  if (product.demoData) return "Unverified";
  if (statuses.length && statuses.every((status) => status === "verified")) return "Labels verified";
  if (statuses.includes("pending")) return "Pending verification";
  return "Unverified";
}

function listText(entries) {
  return Array.isArray(entries) ? entries.map((entry) => typeof entry === "string" ? entry : entry?.name || entry?.labelName).filter(Boolean) : [];
}

const nutritionRows = [
  ["Calories", ["calories", "energy", "energy_kcal"], "kcal"], ["Protein", ["protein", "protein_grams"], "g"],
  ["Carbohydrates", ["carbohydrate", "carbohydrates", "carbohydrate_grams"], "g"], ["Total fat", ["total_fat", "fat", "fat_grams"], "g"],
  ["Saturated fat", ["saturated_fat"], "g"], ["Dietary fiber", ["dietary_fiber", "fiber"], "g"],
  ["Sugar", ["total_sugars", "sugar", "sugars"], "g"], ["Sodium", ["sodium", "sodium_milligrams"], "mg"],
];

function NutritionPanel({ nutrition }) {
  const entries = nutrition?.verificationStatus === "verified" ? (nutrition.nutrients || []) : [];
  const rows = nutritionRows.map(([label, keys, defaultUnit]) => {
    const value = entries.find((entry) => keys.includes(String(entry.nutrient).toLowerCase().replaceAll(" ", "_")));
    return value ? { label, value: value.amount, unit: value.unit || defaultUnit } : null;
  }).filter(Boolean);
  const basis = nutrition?.measurementBasis?.replaceAll("_", " ") || "";
  return <Panel id="nutrition" title="Nutrition facts">
    {rows.length ? <><p className="mt-2 text-sm text-slate-600">USDA generic food reference values {basis && `per ${basis.replace("per ", "")}`}; these are not brand-package label facts.</p>{nutrition.referenceDescription && <p className="mt-2 text-xs text-slate-500">Reference food: {nutrition.referenceDescription}{nutrition.sourceUrl && <> · <a className="text-emerald-800 underline" href={nutrition.sourceUrl} rel="noreferrer" target="_blank">USDA source</a></>}</p>}<dl className="mt-5 divide-y divide-slate-100">{rows.map((row) => <div className="flex justify-between gap-4 py-3 text-sm" key={row.label}><dt className="text-slate-600">{row.label}</dt><dd className="font-semibold tabular-nums text-slate-950">{row.value} {row.unit}</dd></div>)}</dl></> : <p className="mt-3 text-sm leading-6 text-slate-600">Nutrition reference values are not available for this product.</p>}
  </Panel>;
}

function RelatedCard({ product }) {
  const variant = product.variants?.[0];
  const image = product.images?.find((entry) => typeof entry?.url === "string" && /^https?:\/\//i.test(entry.url));
  return <article className="min-w-56 max-w-64 flex-1 rounded-xl border border-slate-200 p-3">
    <Link className="grid aspect-square place-items-center overflow-hidden rounded-lg bg-emerald-50" to={`/buyer/products/${product.id}`}>{image ? <img alt={image.altText || product.name} className="h-full w-full object-contain p-2" src={image.url} /> : <span aria-label={`Image for ${product.name} unavailable`} role="img">✿</span>}</Link>
    <p className="mt-3 text-xs text-slate-500">{product.brand && product.brand !== "Unbranded" ? product.brand : "Generic food listing"}</p><Link className="mt-1 block min-h-10 font-semibold text-slate-900 hover:text-emerald-800" to={`/buyer/products/${product.id}`}>{product.name}</Link>
    <p className="mt-2 text-sm font-bold">{variant ? money(variant.priceMinor - (variant.sellerDiscountMinor || 0), variant.listingCurrency) : "Price unavailable"}</p><p className="mt-1 text-xs text-emerald-800">{verificationLabel(product)}</p>
    <Link className="mt-3 inline-flex rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50" to={`/buyer/products/${product.id}`}>View product</Link>
  </article>;
}

export function ProductDetailPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [copied, setCopied] = useState(false);
  const productQuery = useQuery({ queryKey: ["catalog", "product", productId], queryFn: ({ signal }) => catalogApi.getProduct(productId, signal) });
  const product = productQuery.data;
  const categoriesQuery = useQuery({ queryKey: ["catalog", "categories"], queryFn: ({ signal }) => catalogApi.listCategories(signal), staleTime: 5 * 60 * 1000 });
  const categoryName = categoriesQuery.data?.find((category) => String(category.id || category._id) === product?.categoryId)?.name;
  const addMutation = useAddCartItem();
  const relatedQuery = useQuery({ queryKey: ["catalog", "related", product?.categoryId], queryFn: ({ signal }) => catalogApi.listProducts({ categoryId: product.categoryId, limit: 8 }, signal), enabled: Boolean(product?.categoryId) });
  const selectedVariantId = product?.variants?.some((entry) => entry.id === variantId) ? variantId : product?.variants?.[0]?.id;
  const variant = product?.variants?.find((entry) => entry.id === selectedVariantId);
  const priceMinor = variant ? variant.priceMinor - (variant.sellerDiscountMinor || 0) : null;
  const related = useMemo(() => (relatedQuery.data?.items || []).filter((entry) => entry.id !== product?.id).slice(0, 4), [relatedQuery.data, product?.id]);
  const ingredients = listText(product?.ingredients);
  const safeLabels = !product?.demoData && product?.ingredientStatus === "verified";
  const declaredAllergens = !product?.demoData && Array.isArray(product?.allergens) ? product.allergens : [];
  const url = typeof window !== "undefined" ? window.location.href : "";
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(product?.name || "NutriCart product");

  async function copyLink() {
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setCopied(false); }
  }

  function addToCart(buyNow = false) {
    if (!product || !variant) return;
    addMutation.mutate({ productId: product.id, variantId: variant.id, quantity }, { onSuccess: () => { if (buyNow) navigate("/buyer/checkout"); } });
  }

  return <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-10">
    <Link className="text-sm font-semibold text-emerald-800 hover:underline" to="/buyer">← Back to products</Link>
    {productQuery.isPending && <div className="mt-6 rounded-2xl border bg-white p-8 text-slate-600" role="status">Loading product…</div>}
    {productQuery.isError && <p className="mt-6 rounded-lg bg-rose-50 p-4 text-rose-800" role="alert">{productQuery.error.message}</p>}
    {product && <>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(380px,.95fr)] lg:gap-10">
        <ProductGallery product={product} />
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">{categoryName || "Product"}</span><span className={`rounded-full px-3 py-1 text-xs font-semibold ${verificationLabel(product) === "Labels verified" ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"}`}>{verificationLabel(product)}</span></div>
          <p className="mt-5 text-sm font-semibold uppercase tracking-wide text-slate-500">{product.brand || product.seller?.companyName || ""}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{product.name}</h1>
          {product.description && <p className="mt-4 line-clamp-4 leading-7 text-slate-600">{product.description}</p>}
          {product.variants?.length > 1 && <label className="mt-6 block text-sm font-semibold text-slate-800">Product variant<select className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3" onChange={(event) => setVariantId(event.target.value)} value={selectedVariantId}>{product.variants.map((entry) => <option key={entry.id} value={entry.id}>{entry.name || entry.sku}</option>)}</select></label>}
          {variant && <div className="mt-6"><p className="text-3xl font-bold text-slate-950">{money(priceMinor, variant.listingCurrency)}</p>{variant.sellerDiscountMinor > 0 && <p className="mt-1 text-sm text-slate-500">List price <del>{money(variant.priceMinor, variant.listingCurrency)}</del></p>}<p className="mt-2 text-sm font-medium text-emerald-800">Available to order</p></div>}
          <div className="mt-6 flex flex-wrap items-end gap-3"><label className="text-sm font-semibold text-slate-700">Quantity<select aria-label="Quantity" className="mt-2 block rounded-lg border border-slate-300 bg-white p-3" onChange={(event) => setQuantity(Number(event.target.value))} value={quantity}>{Array.from({ length: 20 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
            <button className="min-h-12 flex-1 rounded-xl bg-emerald-700 px-6 py-3 font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50" disabled={!variant || addMutation.isPending} onClick={() => addToCart()} type="button">{addMutation.isPending ? "Adding…" : "Add to cart"}</button>
            <button className="min-h-12 rounded-xl border border-emerald-700 px-5 py-3 font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50" disabled={!variant || addMutation.isPending} onClick={() => addToCart(true)} type="button">Buy now</button>
          </div>
          {addMutation.error && <p className="mt-3 text-sm text-rose-700" role="alert">{addMutation.error.message}</p>}{addMutation.isSuccess && <p className="mt-3 text-sm text-emerald-800" role="status">Added to your cart.</p>}
          <p className="mt-5 border-t border-slate-100 pt-4 text-sm leading-6 text-slate-600">Delivery and fulfillment options are shown during checkout.</p>
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4"><span className="mr-1 text-sm font-semibold text-slate-700">Share</span><a className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50" href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`} rel="noreferrer" target="_blank">WhatsApp</a><a className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50" href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`} rel="noreferrer" target="_blank">Facebook</a><button className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50" onClick={copyLink} type="button">{copied ? "Copied" : "Copy link"}</button></div>
        </section>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Panel id="description" title="About this product">{product.description ? <details className="mt-4" open={product.description.length < 500}><summary className="cursor-pointer text-sm font-semibold text-emerald-800">Product description</summary><p className="mt-3 whitespace-pre-line text-sm leading-7 text-slate-700">{product.description}</p></details> : <p className="mt-3 text-sm text-slate-600">A detailed description has not been provided.</p>}
          <div className="mt-5 flex flex-wrap gap-2">{product.flavour && <span className="rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-700">{Array.isArray(product.flavour) ? product.flavour.join(", ") : product.flavour}</span>}{product.isOrganic === true && <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-900">Organic</span>}</div>
        </Panel>
        <NutritionPanel nutrition={product.nutrition} />
        <Panel id="ingredients" title="Ingredients and allergens" className="lg:col-span-2">
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            <div><h3 className="font-semibold text-slate-900">Ingredients</h3><p className="mt-2 text-sm leading-6 text-slate-600">{safeLabels && ingredients.length ? ingredients.join(", ") : "Verified ingredient information is not available."}</p>{product.ingredientLabel?.originalText && safeLabels && <p className="mt-2 text-sm text-slate-600">Label: {product.ingredientLabel.originalText}</p>}</div>
            <div><h3 className="font-semibold text-slate-900">Allergens from listed ingredients</h3>{declaredAllergens.length ? <ul className="mt-2 space-y-2">{declaredAllergens.map((entry, index) => <li className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" key={`${entry.name}-${index}`}><strong>{entry.status === "may_contain" ? "May contain" : "Contains"}:</strong> {entry.name}</li>)}</ul> : <p className="mt-2 text-sm leading-6 text-slate-700">No allergens are listed for this ingredient.</p>}<p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">This is an ingredient-based listing, not a package label. Manufacturing cross-contact and package warnings are unknown; confirm the exact label with the seller if you have an allergy.</p></div>
            <div className="sm:col-span-2"><h3 className="font-semibold text-slate-900">Dietary information</h3><p className="mt-2 text-sm text-slate-600">{product.isOrganic === true ? "Organic characteristic recorded." : "No verified dietary claims are available."}{product.isOrganic !== true && " Free from claims are not provided."}</p></div>
          </div>
        </Panel>
        <Panel id="specifications" title="Product specifications" className="lg:col-span-2"><dl className="mt-4 grid gap-x-10 sm:grid-cols-2">{[["Brand", product.brand === "Unbranded" ? null : product.brand], ["Seller", product.seller?.companyName], ["Product category", categoryName], ["Weight / volume", product.netQuantity && `${product.netQuantity.amount} ${product.netQuantity.unit}`], ["Product variant", variant?.name || variant?.sku], ["Packaging type", product.packagingType], ["Shelf life", product.shelfLife?.days && `${product.shelfLife.days} days`], ["Storage conditions", product.shelfLife?.storageInstructions], ["Country of origin", product.countryOfOrigin]].filter(([, value]) => value !== undefined && value !== null && value !== "").map(([label, value]) => <div className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm" key={label}><dt className="text-slate-500">{label}</dt><dd className="text-right font-medium text-slate-900">{value}</dd></div>)}</dl></Panel>
        <Panel id="related" title="Related products" className="lg:col-span-2">{relatedQuery.isPending ? <p className="mt-3 text-sm text-slate-500" role="status">Loading related products…</p> : related.length ? <div className="mt-5 flex gap-4 overflow-x-auto pb-2">{related.map((entry) => <RelatedCard key={entry.id} product={entry} />)}</div> : <p className="mt-3 text-sm text-slate-600">There are no related products to show yet.</p>}</Panel>
        <Panel id="reviews" title="Customer reviews" className="lg:col-span-2"><div className="mt-4 rounded-xl bg-slate-50 p-6 text-center"><p className="font-semibold text-slate-800">Reviews are not available yet</p><p className="mt-2 text-sm text-slate-600">Customer ratings and verified purchase reviews are not currently provided for this product.</p></div></Panel>
      </div>
    </>}
  </main>;
}

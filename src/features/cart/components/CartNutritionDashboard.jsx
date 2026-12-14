const NUTRIENTS = [
  { key: "calories", label: "Calories", unit: "kcal", aliases: ["energy", "calories", "energykcal"] },
  { key: "protein", label: "Protein", unit: "g", aliases: ["protein", "proteingrams"] },
  { key: "carbohydrates", label: "Carbohydrates", unit: "g", aliases: ["carbohydrates", "carbohydrate", "carbohydrategrams"] },
  { key: "fat", label: "Total fat", unit: "g", aliases: ["totalfat", "fat", "fatgrams"] },
  { key: "fiber", label: "Dietary fiber", unit: "g", aliases: ["dietaryfiber", "fiber"] },
  { key: "sugar", label: "Total sugar", unit: "g", aliases: ["totalsugars", "sugars", "sugar"] },
  { key: "sodium", label: "Sodium", unit: "mg", aliases: ["sodium", "sodiummilligrams"] },
];

const UNIT = {
  g: ["mass", 1], gram: ["mass", 1], grams: ["mass", 1], kg: ["mass", 1000], kilogram: ["mass", 1000], kilograms: ["mass", 1000],
  mg: ["mass", 0.001], mcg: ["mass", 0.000001], ug: ["mass", 0.000001], oz: ["mass", 28.349523125], ounce: ["mass", 28.349523125], ounces: ["mass", 28.349523125],
  lb: ["mass", 453.59237], lbs: ["mass", 453.59237], pound: ["mass", 453.59237], pounds: ["mass", 453.59237],
  ml: ["volume", 1], milliliter: ["volume", 1], milliliters: ["volume", 1],
  l: ["volume", 1000], liter: ["volume", 1000], liters: ["volume", 1000], litre: ["volume", 1000], litres: ["volume", 1000],
  "fl oz": ["volume", 29.5735295625], cup: ["volume", 236.5882365], cups: ["volume", 236.5882365],
  pint: ["volume", 473.176473], pints: ["volume", 473.176473], quart: ["volume", 946.352946], quarts: ["volume", 946.352946],
  tbsp: ["volume", 14.78676478125], tablespoon: ["volume", 14.78676478125], tablespoons: ["volume", 14.78676478125],
  tsp: ["volume", 4.92892159375], teaspoon: ["volume", 4.92892159375], teaspoons: ["volume", 4.92892159375],
  count: ["count", 1], each: ["count", 1], unit: ["count", 1], units: ["count", 1], piece: ["count", 1], pieces: ["count", 1],
  serving: ["serving", 1], servings: ["serving", 1],
};

function normalizedUnit(value) {
  return typeof value === "string" ? value.trim().toLowerCase().replaceAll(".", "") : "";
}

function quantityInBase(value, unit) {
  const parsedUnit = UNIT[normalizedUnit(unit)];
  if (!Number.isFinite(value) || value <= 0 || !parsedUnit) return null;
  return { dimension: parsedUnit[0], value: value * parsedUnit[1] };
}

function packageQuantity(item) {
  const attributes = item.variant?.attributes || {};
  const variantQuantity = attributes.netQuantity;
  if (typeof variantQuantity === "object" && variantQuantity !== null) {
    return { amount: variantQuantity.amount ?? variantQuantity.quantity, unit: variantQuantity.unit };
  }
  if (Number.isFinite(variantQuantity)) return { amount: variantQuantity, unit: attributes.unit || attributes.netQuantityUnit };
  const productQuantity = item.product?.netQuantity;
  if (productQuantity && typeof productQuantity === "object") return { amount: productQuantity.amount, unit: productQuantity.unit };
  return null;
}

function servingsPerPack(item, nutrition) {
  const explicit = item.product?.servingsPerPack ?? item.variant?.attributes?.servingsPerPack;
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const pack = packageQuantity(item);
  const serving = nutrition?.serving || item.product?.servingSize;
  if (!pack || !serving || !Number.isFinite(serving.quantity) || serving.quantity <= 0) return null;
  const packBase = quantityInBase(pack.amount, pack.unit);
  const servingBase = quantityInBase(serving.quantity, serving.unit);
  if (!packBase || !servingBase || packBase.dimension !== servingBase.dimension || servingBase.value <= 0) return null;
  return packBase.value / servingBase.value;
}

function quantityScale(item, nutrition) {
  const basis = nutrition?.measurementBasis;
  const pack = packageQuantity(item);
  if (basis === "per_serving") {
    const servings = servingsPerPack(item, nutrition);
    return servings === null ? null : servings * item.quantity;
  }
  const expectedUnit = basis === "per_100g" ? "g" : basis === "per_100ml" ? "ml" : null;
  if (!expectedUnit || !pack) return null;
  const packBase = quantityInBase(pack.amount, pack.unit);
  const expectedBase = quantityInBase(100, expectedUnit);
  if (!packBase || !expectedBase || packBase.dimension !== expectedBase.dimension) return null;
  return (packBase.value / expectedBase.value) * item.quantity;
}

function convertNutrient(amount, unit, targetUnit) {
  if (!Number.isFinite(amount)) return null;
  const normalized = normalizedUnit(unit);
  if (targetUnit === "kcal") {
    if (["kcal", "calorie", "calories"].includes(normalized)) return amount;
    if (["kj", "kilojoule", "kilojoules"].includes(normalized)) return amount / 4.184;
    return null;
  }
  if (targetUnit === "g") {
    if (["g", "gram", "grams"].includes(normalized)) return amount;
    if (normalized === "mg") return amount / 1000;
    return null;
  }
  if (targetUnit === "mg") {
    if (normalized === "mg") return amount;
    if (["g", "gram", "grams"].includes(normalized)) return amount * 1000;
  }
  return null;
}

function nutrientValue(nutrition, spec) {
  const facts = nutrition?.facts || {};
  const factKey = {
    calories: "energyKcal", protein: "proteinGrams", carbohydrates: "carbohydrateGrams",
    fat: "fatGrams", sodium: "sodiumMilligrams",
  }[spec.key];
  if (factKey && Number.isFinite(facts[factKey])) return facts[factKey];
  const row = (nutrition?.nutrients || []).find((entry) => {
    const name = String(entry.nutrient || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return spec.aliases.includes(name);
  });
  if (!row) return null;
  return convertNutrient(row.amount, row.unit, spec.unit);
}

function formatAmount(value, unit, digits = 1) {
  if (!Number.isFinite(value)) return "Not available";
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value)} ${unit}`;
}

function aggregateCart(items) {
  const nutrients = Object.fromEntries(NUTRIENTS.map((nutrient) => [nutrient.key, { total: 0, knownLines: 0, missingLines: 0 }]));
  const perProduct = items.map((item) => {
    const nutrition = item.product?.nutrition;
    const scale = nutrition ? quantityScale(item, nutrition) : null;
    const values = {};
    for (const spec of NUTRIENTS) {
      const baseValue = scale === null ? null : nutrientValue(nutrition, spec);
      const total = baseValue === null ? null : baseValue * scale;
      values[spec.key] = total;
      if (total === null || !Number.isFinite(total)) nutrients[spec.key].missingLines += 1;
      else {
        nutrients[spec.key].knownLines += 1;
        nutrients[spec.key].total += total;
      }
    }
    return { item, values };
  });

  const prices = {};
  for (const item of items) {
    const pricing = item.currentPricing;
    if (!pricing || !/^[A-Z]{3}$/.test(pricing.currency || "") || !Number.isSafeInteger(pricing.effectivePriceMinor)) continue;
    prices[pricing.currency] = (prices[pricing.currency] || 0) + pricing.effectivePriceMinor * item.quantity;
  }

  return {
    nutrients,
    perProduct,
    totalQuantity: items.reduce((sum, item) => sum + (Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item.quantity : 0), 0),
    distinctProducts: new Set(items.map((item) => item.productId || item.product?.id || item.itemId)).size,
    prices,
    pricedLines: items.filter((item) => Number.isSafeInteger(item.currentPricing?.effectivePriceMinor)).length,
  };
}

function ProgressRow({ label, value, unit, color, maxValue, knownLines, totalLines }) {
  const percent = value === null || maxValue <= 0 ? 0 : Math.min(100, (value / maxValue) * 100);
  return <div>
    <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      <span className="font-semibold tabular-nums text-slate-900">{value === null ? "Not available" : formatAmount(value, unit)}{knownLines < totalLines && <span className="ml-1 text-xs font-normal text-amber-700">partial</span>}</span>
    </div>
    <div aria-label={`${label} relative amount`} className="h-2.5 overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${percent}%` }} />
    </div>
  </div>;
}

function MacroDonut({ nutrients, showLegend = true }) {
  const entries = [
    { key: "protein", label: "Protein", value: nutrients.protein.total, color: "#059669" },
    { key: "carbohydrates", label: "Carbohydrates", value: nutrients.carbohydrates.total, color: "#d97706" },
    { key: "fat", label: "Fat", value: nutrients.fat.total, color: "#2563eb" },
  ].filter((entry) => nutrients[entry.key].knownLines > 0);
  const sum = entries.reduce((total, entry) => total + entry.value, 0);
  let cursor = 0;
  const slices = entries.map((entry) => {
    const start = cursor;
    cursor += sum > 0 ? (entry.value / sum) * 100 : 0;
    return `${entry.color} ${start}% ${cursor}%`;
  });
  return <div className="flex flex-col items-center gap-3 sm:flex-row lg:flex-col">
    <div aria-label={`Macronutrient proportions: ${entries.map((entry) => `${entry.label} ${formatAmount(entry.value, "g")}`).join(", ") || "not available"}`} className="relative h-32 w-32 shrink-0 rounded-full lg:h-28 lg:w-28" role="img" style={{ background: sum > 0 ? `conic-gradient(${slices.join(", ")})` : "conic-gradient(#e2e8f0 0% 100%)" }}>
      <div className="absolute inset-4 grid place-content-center rounded-full bg-white text-center"><span className="text-xs text-slate-500">Macro total</span><strong className="text-lg tabular-nums text-slate-900">{formatAmount(sum, "g")}</strong></div>
    </div>
    {showLegend && <ul className="w-full space-y-2 text-sm sm:flex-1 lg:w-auto lg:flex-1">{entries.map((entry) => <li className="flex items-center justify-between gap-2" key={entry.label}><span className="flex min-w-0 items-center gap-2 text-slate-700"><span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} /><span className="truncate">{entry.label}</span></span><span className="shrink-0 font-semibold tabular-nums">{formatAmount(entry.value, "g")}</span></li>)}{!entries.length && <li className="text-slate-500">Macronutrient values are not available.</li>}</ul>}
  </div>;
}

export function CartNutritionDashboard({ items, className = "" }) {
  const summary = aggregateCart(items);
  const calories = summary.nutrients.calories;
  const macros = [summary.nutrients.protein.total, summary.nutrients.carbohydrates.total, summary.nutrients.fat.total].filter(Number.isFinite);
  const macroMax = Math.max(0, ...macros);
  const calorieValues = summary.perProduct.map(({ values }) => values.calories).filter(Number.isFinite);
  const calorieMax = Math.max(0, ...calorieValues);
  const totals = Object.entries(summary.prices);
  const priceCoveragePartial = summary.pricedLines < items.length;

  return <section aria-labelledby="cart-nutrition-title" className={`mb-6 min-w-0 overflow-hidden rounded-3xl border border-emerald-100 bg-gradient-to-br from-white via-white to-emerald-50/70 shadow-sm ${className}`}>
    <div className="border-b border-emerald-100 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">Cart snapshot</p><h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950 sm:text-2xl lg:text-lg" id="cart-nutrition-title">Your Cart Nutrition Overview</h2></div>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">All products</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <SummaryCard label="Distinct products" value={String(summary.distinctProducts)} detail="Different products in cart" />
        <SummaryCard label="Total quantity" value={String(summary.totalQuantity)} detail="Units in cart" />
        <SummaryCard label="Cart calories" value={calories.knownLines ? formatAmount(calories.total, "kcal", 0) : "Not available"} detail={coverage(calories, items.length)} accent />
        <div className="rounded-2xl border border-emerald-100 bg-white px-3 py-3">
          <p className="text-xs font-medium text-slate-500">Total cart price</p>
          {totals.length ? <div className="mt-1 space-y-1">{totals.map(([currency, amount]) => <p className="text-base font-bold tabular-nums text-slate-950" key={currency}>{money(amount, currency)}</p>)}</div> : <p className="mt-1 text-base font-semibold text-slate-500">Not available</p>}
          <p className="mt-1 text-xs text-slate-500">{priceCoveragePartial ? `Priced ${summary.pricedLines} of ${items.length} items` : totals.length > 1 ? "Grouped by currency" : "Current listed item prices"}</p>
        </div>
      </div>
    </div>

    <div className="px-4 py-3 sm:px-5">
      <div className="rounded-2xl border border-slate-100 bg-white p-3 sm:p-4">
        <div className="grid items-center gap-3 lg:grid-cols-[7rem_minmax(0,1fr)]">
          <div><h3 className="text-sm font-bold text-slate-900">Macro split</h3><p className="mb-2 mt-1 text-[11px] text-slate-500">Relative grams</p><MacroDonut nutrients={summary.nutrients} showLegend={false} /></div>
          <div><h3 className="text-sm font-bold text-slate-900">Combined nutrition</h3><p className="mb-3 mt-1 text-[11px] text-slate-500">Relative totals, not daily targets</p>
        <div className="space-y-3">
          <ProgressRow label="Protein" value={summary.nutrients.protein.knownLines ? summary.nutrients.protein.total : null} unit="g" color="bg-emerald-600" maxValue={macroMax} knownLines={summary.nutrients.protein.knownLines} totalLines={items.length} />
          <ProgressRow label="Carbohydrates" value={summary.nutrients.carbohydrates.knownLines ? summary.nutrients.carbohydrates.total : null} unit="g" color="bg-amber-500" maxValue={macroMax} knownLines={summary.nutrients.carbohydrates.knownLines} totalLines={items.length} />
          <ProgressRow label="Total fat" value={summary.nutrients.fat.knownLines ? summary.nutrients.fat.total : null} unit="g" color="bg-blue-600" maxValue={macroMax} knownLines={summary.nutrients.fat.knownLines} totalLines={items.length} />
          <ProgressRow label="Dietary fiber" value={summary.nutrients.fiber.knownLines ? summary.nutrients.fiber.total : null} unit="g" color="bg-teal-600" maxValue={macroMax} knownLines={summary.nutrients.fiber.knownLines} totalLines={items.length} />
        </div>
          </div>
        </div>
      </div>
    </div>

    <div className="grid grid-cols-2 gap-2 border-t border-emerald-100 px-4 py-3 sm:px-5">
      <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
        <h3 className="text-sm font-bold text-slate-900">Sugar overview</h3><strong className="mt-1 block text-lg tabular-nums text-slate-950">{summary.nutrients.sugar.knownLines ? formatAmount(summary.nutrients.sugar.total, "g") : "Not available"}</strong><p className="mt-1 text-[11px] text-slate-500">{coverage(summary.nutrients.sugar, items.length)}</p>
      </div>
      <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-100">
        <h3 className="text-sm font-bold text-slate-900">Sodium overview</h3><strong className="mt-1 block text-lg tabular-nums text-slate-950">{summary.nutrients.sodium.knownLines ? formatAmount(summary.nutrients.sodium.total, "mg", 0) : "Not available"}</strong><p className="mt-1 text-[11px] text-slate-500">{coverage(summary.nutrients.sodium, items.length)}</p>
      </div>
    </div>

    <details className="border-t border-emerald-100 px-4 py-3 sm:px-5">
      <summary className="cursor-pointer font-semibold text-emerald-900">Calories and product nutrition details</summary>
      <h3 className="mb-3 mt-4 text-sm font-bold text-slate-900">Calories by product</h3>
      <div className="mt-3 space-y-3">{summary.perProduct.map(({ item, values }, index) => {
        const value = values.calories;
        const percent = value === null || calorieMax <= 0 ? 0 : (value / calorieMax) * 100;
        return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5" key={item.itemId}>
          <span aria-label={`${item.product?.name || "Product unavailable"}, quantity ${item.quantity}`} className="truncate text-sm font-medium text-slate-700">Product {index + 1} <span className="text-slate-400">× {item.quantity}</span></span>
          <span className="text-sm font-semibold tabular-nums text-slate-900">{value === null ? "Not available" : formatAmount(value, "kcal", 0)}</span>
          <div className="col-span-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${percent}%` }} /></div>
        </div>;
      })}</div>
      <h3 className="mb-3 mt-5 text-sm font-bold text-slate-900">Product nutrition details</h3>
      <div className="space-y-3">{summary.perProduct.map(({ item, values }, index) => <div className="rounded-xl bg-white p-4 ring-1 ring-slate-100" key={item.itemId}>
        <h4 aria-label={`${item.product?.name || "Product unavailable"} · quantity ${item.quantity}`} className="font-semibold text-slate-900">Product {index + 1} · quantity {item.quantity}</h4>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">{NUTRIENTS.map((spec) => <div key={spec.key}><dt className="text-slate-500">{spec.label}</dt><dd className="font-medium tabular-nums text-slate-800">{values[spec.key] === null ? "Not available" : formatAmount(values[spec.key], spec.unit)}</dd></div>)}</dl>
        {item.product?.nutrition?.measurementBasis && <p className="mt-2 text-xs text-slate-500">Based on {item.product.nutrition.measurementBasis.replaceAll("_", " ")} nutrition and the package quantity where convertible.</p>}
      </div>)}</div>
    </details>

    <p className="border-t border-emerald-100 px-4 py-3 text-xs leading-5 text-slate-500 sm:px-5">Nutrition totals include only values that can be matched to the selected variant’s package quantity. Missing or incompatible units are shown as unavailable and are not treated as zero.</p>
  </section>;
}

function SummaryCard({ label, value, detail, accent = false }) {
  return <div className="rounded-2xl border border-emerald-100 bg-white px-4 py-3">
    <p className="text-xs font-medium text-slate-500">{label}</p>
    <p className={`mt-1 text-xl font-bold tabular-nums ${accent ? "text-emerald-700" : "text-slate-950"}`}>{value}</p>
    <p className="mt-1 text-xs text-slate-500">{detail}</p>
  </div>;
}

function coverage(nutrient, totalLines) {
  if (nutrient.knownLines === 0) return "No cart nutrition data";
  return nutrient.knownLines === totalLines ? `${nutrient.knownLines} of ${totalLines} items included` : `Partial · ${nutrient.knownLines} of ${totalLines} items included`;
}

function money(amountMinor, currency) {
  if (!Number.isSafeInteger(amountMinor)) return "Not available";
  try {
    const digits = new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(amountMinor / (10 ** digits));
  } catch {
    return `${currency} ${(amountMinor / 100).toFixed(2)}`;
  }
}

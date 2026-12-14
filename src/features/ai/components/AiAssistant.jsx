import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { aiApi } from "../api/aiApi.js";
import { NutritionProfileProposal } from "./NutritionProfileProposal.jsx";
import { useAuthState } from "../../auth/authStateContext.js";

const AssistantContext = createContext(null);
const CHAT_SIZE_KEY = "nutricart-ai-chat-size-v1";
const CHAT_POSITION_KEY = "nutricart-ai-chat-position-v1";
const DEFAULT_CHAT_SIZE = { width: 384, height: 544 };
const MESSAGE_TYPES = new Set(["text", "products", "orders", "table", "bullets", "cart", "warning", "preference_selector"]);

function normalizedMessage(data) {
  const response = data?.response || data || {};
  const metadata = response.metadata && typeof response.metadata === "object" && !Array.isArray(response.metadata)
    ? response.metadata
    : {};
  return {
    id: response.id || `assistant-${Date.now()}-${Math.random()}`,
    role: response.role === "user" ? "user" : "assistant",
    content: typeof response.text === "string" ? response.text : typeof response.content === "string" ? response.content : "No response returned.",
    messageType: MESSAGE_TYPES.has(response.messageType) ? response.messageType : "text",
    metadata,
  };
}

function viewportBounds() {
  const width = typeof window === "undefined" ? 1280 : window.innerWidth;
  const height = typeof window === "undefined" ? 800 : window.innerHeight;
  const mobile = width < 640;
  const minWidth = Math.min(320, Math.max(240, width - (mobile ? 32 : 48)));
  const maxWidth = Math.max(minWidth, Math.min(640, width - (mobile ? 32 : 48)));
  const maxHeight = Math.max(240, Math.min(800, height - (mobile ? 112 : 96)));
  return { minWidth, maxWidth, minHeight: Math.min(320, maxHeight), maxHeight };
}

function clampChatSize(size) {
  const bounds = viewportBounds();
  return {
    width: Math.round(Math.min(bounds.maxWidth, Math.max(bounds.minWidth, Number(size?.width) || DEFAULT_CHAT_SIZE.width))),
    height: Math.round(Math.min(bounds.maxHeight, Math.max(bounds.minHeight, Number(size?.height) || DEFAULT_CHAT_SIZE.height))),
  };
}

function loadChatSize() {
  try {
    const saved = window.localStorage.getItem(CHAT_SIZE_KEY);
    return saved ? clampChatSize(JSON.parse(saved)) : clampChatSize(DEFAULT_CHAT_SIZE);
  } catch {
    return clampChatSize(DEFAULT_CHAT_SIZE);
  }
}

function clampChatPosition(position, size, open, minimized) {
  const margin = 12;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const wrapperWidth = open ? Math.min(width - margin * 2, Math.max(size.width, 72)) : 72;
  const wrapperHeight = open ? (minimized ? 52 : size.height) + 68 : 56;
  return {
    x: Math.round(Math.min(Math.max(margin, width - wrapperWidth - margin), Math.max(margin, Number(position?.x) || 0))),
    y: Math.round(Math.min(Math.max(margin, height - wrapperHeight - margin), Math.max(margin, Number(position?.y) || 0))),
  };
}

function loadChatPosition() {
  try {
    const saved = window.localStorage.getItem(CHAT_POSITION_KEY);
    if (saved) return JSON.parse(saved);
  } catch {
    // Fall back to the initial bottom-right position when storage is unavailable.
  }
  return {
    x: Math.max(12, window.innerWidth - 84),
    y: Math.max(12, window.innerHeight - 68),
  };
}

export function AiAssistantProvider({ children }) {
  const { user } = useAuthState();
  const [config, setConfig] = useState(null);
  const [configError, setConfigError] = useState("");
  const [messages, setMessages] = useState(() => [{ id: "welcome", role: "assistant", content: `Hi ${(user?.displayName || user?.name || user?.firstName || "there").split(" ")[0]}! What snacks would you like to have today?`, messageType: "text", metadata: {} }]);
  const [conversationId, setConversationId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const memoryEnabled = config?.memory?.enabled;

  useEffect(() => {
    let active = true;
    aiApi.getConfig()
      .then((result) => { if (active) setConfig(result); })
      .catch((requestError) => { if (active) setConfigError(requestError.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const userName = user?.displayName || user?.name || user?.firstName;
    if (!userName) return;
    setMessages((items) => items.map((item) => item.id === "welcome" || item.id.startsWith("welcome-")
      ? { ...item, content: `Hi ${userName.split(" ")[0]}! What snacks would you like to have today?` }
      : item));
  }, [user]);

  const refreshConversations = useCallback(async () => {
    const result = await aiApi.listConversations();
    setConversations(Array.isArray(result?.items) ? result.items : []);
  }, []);

  const startConversation = useCallback(async () => {
    setConversationId(null);
    setMessages([{ id: `welcome-${Date.now()}`, role: "assistant", content: `Hi ${(user?.displayName || user?.name || user?.firstName || "there").split(" ")[0]}! What snacks would you like to have today?`, messageType: "text", metadata: {} }]);
    setError("");
    if (!memoryEnabled) return;
    setLoading(true);
    try {
      const result = await aiApi.createConversation();
      const id = result?.conversation?.id;
      if (id) setConversationId(id);
      await refreshConversations();
    } catch (requestError) {
      setError(requestError.message || "Unable to start a new conversation.");
    } finally {
      setLoading(false);
    }
  }, [memoryEnabled, refreshConversations, user]);

  const openConversation = useCallback(async (id) => {
    setLoading(true);
    setError("");
    try {
      const result = await aiApi.getMessages(id);
      setConversationId(id);
      const restored = (Array.isArray(result?.items) ? result.items : []).map(normalizedMessage);
      setMessages(restored);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const removeConversation = useCallback(async (id) => {
    await aiApi.deleteConversation(id);
    setConversations((items) => items.filter((item) => item.id !== id));
    if (conversationId === id) startConversation();
  }, [conversationId, startConversation]);

  const sendMessage = useCallback(async (rawMessage, { cartAction = null, preferenceSubmission = false } = {}) => {
    const message = rawMessage.trim();
    if (!message || loading) return;
    setError("");
    setMessages((items) => [...items, {
      id: `user-${Date.now()}`,
      role: "user",
      content: message,
    }]);
    setLoading(true);
    try {
      const result = preferenceSubmission
        ? await aiApi.chat(message, conversationId, cartAction, { preferenceSubmission: true })
        : await aiApi.chat(message, conversationId, cartAction);
      if (result?.conversationId) setConversationId(result.conversationId);
      setMessages((items) => [...items, normalizedMessage(result)]);
      if (memoryEnabled) await refreshConversations().catch(() => {});
    } catch (requestError) {
      setError(requestError.message || "Unable to send your message.");
    } finally {
      setLoading(false);
    }
  }, [conversationId, loading, memoryEnabled, refreshConversations]);

  const sendCartAction = useCallback((action, message) => {
    return sendMessage(message, { cartAction: action });
  }, [sendMessage]);

  const value = useMemo(() => ({
    config,
    configError,
    conversations,
    conversationId,
    error,
    loading,
    messages,
    openConversation,
    refreshConversations,
    removeConversation,
    sendMessage,
    sendCartAction,
    startConversation,
  }), [config, configError, conversations, conversationId, error, loading, messages, openConversation, refreshConversations, removeConversation, sendCartAction, sendMessage, startConversation]);

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

function useAssistant() {
  const context = useContext(AssistantContext);
  if (!context) throw new Error("AI assistant must be rendered inside AiAssistantProvider.");
  return context;
}

function imageSource(product) {
  const image = product.images?.find((entry) => typeof entry?.url === "string");
  if (!image) return null;
  return /^https?:\/\//i.test(image.url) || (image.url.startsWith("/") && !image.url.startsWith("//"))
    ? image.url
    : null;
}

function priceLabel(variant) {
  if (!Number.isSafeInteger(variant?.priceMinor) || !variant.listingCurrency) return "Price unavailable";
  const amount = variant.priceMinor - (variant.sellerDiscountMinor || 0);
  try {
    const digits = new Intl.NumberFormat(undefined, { style: "currency", currency: variant.listingCurrency }).resolvedOptions().maximumFractionDigits;
    return new Intl.NumberFormat(undefined, { style: "currency", currency: variant.listingCurrency }).format(amount / (10 ** digits));
  } catch {
    return `${variant.listingCurrency} ${(amount / 100).toFixed(2)}`;
  }
}

function nutritionHighlights(product) {
  if (product.nutrition?.verificationStatus !== "verified") return [];
  const nutrients = product.nutrition.nutrients || [];
  return [["energy", "calories"], ["protein", "protein"], ["carbohydrates", "carbohydrates"], ["total_lipid", "fat"], ["dietary_fiber", "fiber"], ["total_sugars", "sugar"], ["sodium", "sodium"]]
    .map(([nutrient, label]) => {
      const entry = nutrients.find((row) => row.nutrient === nutrient || (nutrient === "carbohydrates" && row.nutrient === "carbohydrate_by_difference") || (nutrient === "total_lipid" && row.nutrient === "total_fat"));
      return entry ? { ...entry, label } : null;
    })
    .filter((entry) => entry && Number.isFinite(entry.amount))
    .map((entry) => `${entry.label} ${entry.amount} ${entry.unit}`);
}

function ProductServerCard({ product, onCartAction }) {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const [variantId, setVariantId] = useState(variants[0]?.id || "");
  const [quantity, setQuantity] = useState(1);
  const [imageError, setImageError] = useState(false);
  const variant = variants.find((entry) => entry.id === variantId) || variants[0];
  const source = imageSource(product);
  const highlights = nutritionHighlights(product);
  const allergyBlocked = ["matches", "unverified"].includes(product.allergyCompatibility);
  const allergenText = product.demoData
    ? "Allergen information is unavailable and unverified."
    : product.allergenWarning
      || (product.allergenStatus === "verified"
      ? (product.allergens || []).map((entry) => `${entry.name} (${entry.status.replaceAll("_", " ")})`).join(", ") || "No allergen declaration recorded; verify the package label."
      : `Allergen information ${product.allergenStatus || "incomplete"}; this product is not verified as allergy-compatible.`);
  const stockInsufficient = variant?.availabilityStatus === "out_of_stock"
    || (Number.isInteger(variant?.availableQuantity) && quantity > variant.availableQuantity);
  return (
    <article className="rounded-xl border border-emerald-100 bg-white p-3 text-sm">
      <div className="mb-3 grid h-32 place-items-center overflow-hidden rounded-lg bg-emerald-50">{source && !imageError ? <img alt={product.images?.find((entry) => entry.url === source)?.altText || product.name || "Product"} className="h-full w-full rounded-lg object-contain" loading="lazy" onError={() => setImageError(true)} src={source} /> : <span aria-label={`Image unavailable for ${product.name || "product"}`} className="text-4xl" role="img">🌱</span>}</div>
      <p className="font-semibold text-slate-900">{product.name || product.title || "Catalog product"}</p>
      {product.brand && <p className="text-xs text-slate-500">{product.brand}</p>}
      {product.description && <p className="mt-2 text-slate-600">{product.description}</p>}
      <details className="mt-2"><summary className="cursor-pointer text-xs font-medium text-slate-700">Nutrition details</summary><p className="mt-1 text-xs text-slate-700">{highlights.length ? highlights.join(" · ") : "Verified nutrition facts are unavailable."}</p></details>
      <p className={`mt-1 text-xs ${allergyBlocked || product.allergenStatus !== "verified" ? "font-medium text-amber-900" : "text-slate-600"}`}>Allergens: {allergenText}</p>
      {variants.length > 1 && <label className="mt-2 block text-xs text-slate-700">Option
        <select className="mt-1 w-full rounded border border-slate-300 p-2" onChange={(event) => setVariantId(event.target.value)} value={variant?.id || ""}>
          {variants.map((entry) => <option key={entry.id} value={entry.id}>{entry.name || entry.sku || "Option"}{entry.availabilityStatus === "out_of_stock" ? " · out of stock" : ""}</option>)}
        </select>
      </label>}
      <p className="mt-2 font-semibold text-emerald-800">{priceLabel(variant)}</p>
      <p className="text-xs text-slate-600">{variant?.availabilityStatus === "in_stock"
        ? `In stock (${variant.availableQuantity})`
        : variant?.availabilityStatus === "out_of_stock" ? "Out of stock" : "Availability not checked"}</p>
      <div className="mt-3 flex items-center gap-2">
        <Link className="rounded-lg border border-emerald-200 px-3 py-2 text-center text-xs font-semibold text-emerald-800" to={`/buyer/products/${product.id}`}>View product</Link>
      {onCartAction && <div className="flex flex-1 items-center gap-2">
        <label className="sr-only" htmlFor={`chat-quantity-${product.id}`}>Quantity to add for {product.name}</label>
        <input className="w-16 rounded border border-slate-300 px-2 py-2" id={`chat-quantity-${product.id}`} max={Math.min(100, variant?.availableQuantity || 100)} min="1" onChange={(event) => setQuantity(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} type="number" value={quantity} />
        <button className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={!variant?.id || stockInsufficient || allergyBlocked} onClick={() => onCartAction(
          { type: "add", productId: product.id, variantId: variant.id, quantity },
          `Add ${product.name || "this product"} to my cart.`,
        )} type="button">Add to cart</button>
      </div>}
      </div>
    </article>
  );
}

function CartCard({ cart, onCartAction }) {
  if (!cart || !Array.isArray(cart.items)) return null;
  return (
    <section aria-label="Current cart" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
      <h3 className="font-semibold text-slate-900">Your cart</h3>
      {!cart.items.length && <p className="mt-2 text-slate-600">Your cart is empty.</p>}
      <div className="mt-2 space-y-3">
        {cart.items.map((item) => <CartLine key={item.itemId} item={item} onCartAction={onCartAction} />)}
      </div>
      {Object.entries(cart.currencySubtotals || {}).map(([currency, amount]) => <p className="mt-3 text-right font-semibold" key={currency}>Subtotal: {priceLabel({ priceMinor: amount, listingCurrency: currency })}</p>)}
    </section>
  );
}

function CartLine({ item, onCartAction }) {
  const [quantity, setQuantity] = useState(item.quantity || 1);
  return (
    <div className="rounded-lg border border-emerald-100 bg-white p-2">
      <p className="font-medium">{item.product?.name || "Cart item"}</p>
      {item.currentPricing && <p className="text-xs text-slate-600">{priceLabel({ priceMinor: item.currentPricing.effectivePriceMinor, listingCurrency: item.currentPricing.currency })} each</p>}
      <p className="text-xs text-slate-600">Availability: {item.availabilityStatus?.replaceAll("_", " ") || "unknown"}</p>
      {item.allergyWarning && <p className="text-xs font-medium text-amber-900">{item.allergyWarning}</p>}
      <div className="mt-2 flex gap-2">
        <label className="sr-only" htmlFor={`cart-quantity-${item.itemId}`}>Quantity for {item.product?.name || "cart item"}</label>
        <input className="w-16 rounded border border-slate-300 px-2 py-1" id={`cart-quantity-${item.itemId}`} max="100" min="1" onChange={(event) => setQuantity(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} type="number" value={quantity} />
        <button className="rounded border border-emerald-700 px-2 py-1 text-xs font-semibold text-emerald-800" onClick={() => onCartAction({ type: "update", itemId: item.itemId, quantity }, `Update ${item.product?.name || "cart item"} quantity to ${quantity}.`)} type="button">Update</button>
        <button className="rounded border border-rose-300 px-2 py-1 text-xs font-semibold text-rose-700" onClick={() => onCartAction({ type: "remove", itemId: item.itemId }, `Remove ${item.product?.name || "this item"} from my cart.`)} type="button">Remove</button>
      </div>
    </div>
  );
}

function OrderCard({ order, tracking }) {
  const date = order.createdAt ? new Date(order.createdAt) : null;
  const items = Array.isArray(order.items) ? order.items : [];
  const delivery = order.deliveryInformation || {};
  const total = Number.isSafeInteger(order.totalMinor)
    ? priceLabel({ priceMinor: order.totalMinor, listingCurrency: order.checkoutCurrency || order.currency })
    : null;
  const orderTracking = tracking.find((entry) => entry.orderId === order.id);
  return (
    <article className="rounded-xl border border-sky-100 bg-white p-3 text-sm">
      <h3 className="font-semibold text-slate-900">{order.orderNumber || `Order ${order.id || ""}`}</h3>
      {date && Number.isFinite(date.getTime()) && <p className="mt-1 text-xs text-slate-500">Order date: {date.toLocaleDateString()}</p>}
      {order.status && <p className="mt-1">Status: {order.status.replaceAll("_", " ")}</p>}
      {items.length > 0 && <ul className="mt-2 list-disc pl-5">{items.map((item, index) => <li key={item.orderItemId || `${item.title || item.name}-${index}`}>{item.title || item.name || "Product"} × {item.quantity}{item.status ? ` · ${item.status.replaceAll("_", " ")}` : ""}</li>)}</ul>}
      {total && <p className="mt-2 font-semibold">Total: {total}</p>}
      {delivery.status && <p className="mt-1">Delivery: {delivery.status}</p>}
      {delivery.estimatedDeliveryAt && <p className="mt-1">Estimated delivery: {new Date(delivery.estimatedDeliveryAt).toLocaleDateString()}</p>}
      {orderTracking?.status && <p className="mt-1">Tracking: {orderTracking.status}{orderTracking.carrier ? ` · ${orderTracking.carrier}` : ""}</p>}
    </article>
  );
}

function StructuredTable({ value }) {
  if (!Array.isArray(value?.headers) || !Array.isArray(value?.rows)) return null;
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full text-left text-xs">
        {value.title && <caption className="px-3 py-2 text-left font-semibold text-slate-900">{value.title}</caption>}
        <thead className="bg-slate-50"><tr>{value.headers.map((header, index) => <th className="px-3 py-2 font-semibold" key={`${header}-${index}`} scope="col">{String(header)}</th>)}</tr></thead>
        <tbody>{value.rows.map((row, rowIndex) => <tr className="border-t border-slate-100" key={rowIndex}>{(Array.isArray(row) ? row : []).map((cell, cellIndex) => <td className="px-3 py-2 align-top" key={cellIndex}>{String(cell ?? "")}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function ServerCards({ metadata, onCartAction }) {
  const products = Array.isArray(metadata?.products)
    ? metadata.products
    : metadata?.product ? [metadata.product] : metadata?.productCard ? [metadata.productCard] : [];
  const orders = Array.isArray(metadata?.orders)
    ? metadata.orders
    : metadata?.order ? [metadata.order] : metadata?.orderCard ? [metadata.orderCard] : [];
  const tracking = Array.isArray(metadata?.tracking) ? metadata.tracking : [];
  return (
    <>
      {metadata?.comparisonTable && <StructuredTable value={metadata.comparisonTable} />}
      {!metadata?.comparisonTable && products.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {products.map((product, index) => <ProductServerCard key={product.id || `product-${index}`} onCartAction={onCartAction} product={product} />)}
      </div>}
      {orders.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {orders.map((order, index) => <OrderCard key={order.id || `order-${index}`} order={order} tracking={tracking} />)}
      </div>}
      {metadata?.cart && <CartCard cart={metadata.cart} onCartAction={onCartAction} />}
    </>
  );
}

function MessageThread({ messages, loading, onCartAction, onPreferenceSubmit }) {
  return (
    <div aria-live="polite" className="flex-1 space-y-4 overflow-y-auto p-4">
      {!messages.length && <p className="mx-auto mt-8 max-w-sm text-center text-sm text-slate-500">Ask about products, orders, or shopping with NutriCart.</p>}
      {messages.map((message, index) => (
        <div className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm ${message.role === "user" ? "ml-auto bg-emerald-700 text-white" : "bg-slate-100 text-slate-800"}`} key={message.id}>
          {message.role !== "user" && message.messageType === "bullets" && Array.isArray(message.metadata?.bullets)
            ? <ul className="list-disc space-y-1 pl-5">{message.metadata.bullets.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
            : <p className="whitespace-pre-wrap" role={message.messageType === "warning" ? "alert" : undefined}>{message.content}</p>}
          {message.role !== "user" && message.messageType !== "bullets" && Array.isArray(message.metadata?.bullets)
            && <ul className="mt-2 list-disc space-y-1 pl-5">{message.metadata.bullets.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>}
          {message.role !== "user" && <ServerCards metadata={message.metadata} onCartAction={onCartAction} />}
          {message.role !== "user" && message.metadata?.comparisonTable && message.messageType !== "table" && <StructuredTable value={message.metadata.comparisonTable} />}
          {message.role !== "user" && <NutritionProfileProposal proposal={message.metadata?.profileUpdateProposal} />}
          {message.role !== "user" && message.messageType === "preference_selector" && index === messages.length - 1
            && <SnackPreferencePicker loading={loading} onRecommend={onPreferenceSubmit} />}
        </div>
      ))}
      {loading && <p className="text-sm text-slate-500" role="status">NutriCart AI is thinking…</p>}
    </div>
  );
}

const SNACK_PREFERENCES = [["High Protein", "💪", "More protein per serving"], ["High Carbohydrates", "⚡", "More energy from carbohydrates"], ["Low Carbohydrates", "🌾", "Fewer carbohydrates"], ["Low Fat", "🥑", "Lower total fat"], ["Healthy Fats", "🫒", "Prioritize unsaturated fats"], ["High Fiber", "🌱", "More dietary fiber"], ["Low Sugar", "🍓", "Less total sugar"], ["Low Sodium", "🧂", "Less sodium"], ["Balanced Nutrition", "⚖️", "A balanced nutrient profile"], ["Energy Boost", "☀️", "An energizing snack"], ["Weight Management", "🥣", "A lighter snack option"]];

function SnackPreferencePicker({ loading, onRecommend }) {
  const [preferences, setPreferences] = useState([]);
  const [extra, setExtra] = useState({ taste: "", ingredients: "", restrictions: "", allergies: "", budget: "", category: "" });
  const toggle = (name) => setPreferences((items) => items.includes(name) ? items.filter((item) => item !== name) : [...items, name]);
  return <section aria-label="Snack preferences" className="mt-3 border-t border-slate-200 pt-3">
    <h3 className="text-sm font-semibold">Choose snack preferences</h3>
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">{SNACK_PREFERENCES.map(([name, icon, description]) => <button aria-pressed={preferences.includes(name)} className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold ${preferences.includes(name) ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "border-slate-200 hover:border-emerald-300"}`} key={name} onClick={() => toggle(name)} type="button"><span aria-hidden="true" className="mr-1">{icon}</span>{name}<span className="mt-1 block font-normal text-slate-500">{description}</span></button>)}</div>
    <details className="mt-2"><summary className="cursor-pointer text-xs font-medium text-emerald-800">Optional preferences</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{[["taste", "Sweet or savory", "Choose sweet or savory"], ["ingredients", "Preferred ingredients", "Enter preferred ingredients"], ["restrictions", "Dietary restrictions", "Enter dietary restrictions"], ["allergies", "Food allergies", "Enter allergies"], ["budget", "Budget range", "Enter your budget range"], ["category", "Snack category", "Enter a snack category"]].map(([key, label, placeholder]) => <label className="text-xs font-medium" key={key}>{label}<input className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm placeholder:text-slate-400" onChange={(event) => setExtra((value) => ({ ...value, [key]: event.target.value }))} placeholder={placeholder} value={extra[key]} /></label>)}</div></details>
    <button className="mt-3 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={loading || (!preferences.length && !Object.values(extra).some(Boolean))} onClick={() => onRecommend(preferences, extra)} type="button">Find matching snacks</button>
  </section>;
}

function selectedPreferencesFromMessages(messages) {
  const latest = [...messages].reverse().find((message) => message.role === "user" && /Selected nutrition preferences:/i.test(message.content));
  const selected = latest?.content.match(/Selected nutrition preferences:\s*([^\n]*)/i)?.[1] || "";
  return selected.split(",").map((name) => name.trim()).filter((name) => SNACK_PREFERENCES.some(([label]) => label === name));
}

function recommendationRequest(preferences, extra) {
  const extraText = Object.entries(extra).filter(([, value]) => value.trim()).map(([key, value]) => `${key}: ${value}`).join(", ");
  return `Recommend snack products from the live NutriCart catalogue using actual verified nutrition and current stock.\nSelected nutrition preferences: ${preferences.join(", ") || "none"}\nAdditional preferences: ${extraText || "none"}. Respect saved allergies and dietary restrictions. Never invent products or nutrition; explain missing facts.`;
}

function ChatComposer({ onSend, loading }) {
  const [draft, setDraft] = useState("");
  function submit(event) {
    event.preventDefault();
    if (!draft.trim() || loading) return;
    onSend(draft);
    setDraft("");
  }
  return (
    <form className="flex gap-2 border-t border-slate-200 p-3" onSubmit={submit}>
      <label className="sr-only" htmlFor="ai-assistant-message">Message NutriCart AI</label>
      <input className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100" disabled={loading} id="ai-assistant-message" onChange={(event) => setDraft(event.target.value)} placeholder="Ask a question…" value={draft} />
      <button className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={loading || !draft.trim()} type="submit">Send</button>
    </form>
  );
}

export function AiAssistantWidget() {
  const { config, configError } = useAssistant();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [size, setSize] = useState(loadChatSize);
  const [position, setPosition] = useState(loadChatPosition);
  const resizeStart = useRef(null);
  const dragStart = useRef(null);
  const restoreSize = useRef(size);
  const restorePosition = useRef(position);

  useEffect(() => {
    if (maximized) return;
    try {
      window.localStorage.setItem(CHAT_SIZE_KEY, JSON.stringify(size));
    } catch {
      return;
    }
  }, [maximized, size]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CHAT_POSITION_KEY, JSON.stringify(position));
    } catch {
      return;
    }
  }, [position]);

  useEffect(() => {
    function fitToViewport() {
      const bounds = viewportBounds();
      setSize((current) => maximized
        ? { width: bounds.maxWidth, height: bounds.maxHeight }
        : clampChatSize(current));
      setPosition((current) => clampChatPosition(current, size, open, minimized));
    }
    window.addEventListener("resize", fitToViewport);
    return () => window.removeEventListener("resize", fitToViewport);
  }, [maximized, open, minimized, size]);

  useEffect(() => {
    setPosition((current) => maximized ? { x: 12, y: 12 } : clampChatPosition(current, size, open, minimized));
  }, [maximized, open, minimized, size]);

  function beginDrag(event) {
    if (maximized || event.target.closest("button")) return;
    event.preventDefault();
    dragStart.current = { pointerId: event.pointerId, pointerX: event.clientX, pointerY: event.clientY, x: position.x, y: position.y };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
  }

  function moveDrag(event) {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    setPosition(clampChatPosition({ x: start.x + event.clientX - start.pointerX, y: start.y + event.clientY - start.pointerY }, size, open, minimized));
  }

  function finishDrag(event) {
    if (dragStart.current?.pointerId === event.pointerId) {
      dragStart.current = null;
      setDragging(false);
    }
  }

  function beginResize(event) {
    if (maximized) return;
    event.preventDefault();
    resizeStart.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      ...size,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function moveResize(event) {
    const start = resizeStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    setSize(clampChatSize({
      width: start.width + start.x - event.clientX,
      height: start.height + start.y - event.clientY,
    }));
  }

  function finishResize(event) {
    if (resizeStart.current?.pointerId === event.pointerId) resizeStart.current = null;
  }

  function resizeByKeyboard(event) {
    const adjustments = {
      ArrowLeft: { width: 16 },
      ArrowRight: { width: -16 },
      ArrowUp: { height: 16 },
      ArrowDown: { height: -16 },
    };
    const change = adjustments[event.key];
    if (!change || maximized) return;
    event.preventDefault();
    setSize((current) => clampChatSize({
      width: current.width + (change.width || 0),
      height: current.height + (change.height || 0),
    }));
  }

  function toggleMaximize() {
    if (maximized) {
      setSize(clampChatSize(restoreSize.current));
      setPosition(clampChatPosition(restorePosition.current, restoreSize.current, open, minimized));
      setMaximized(false);
      return;
    }
    restoreSize.current = size;
    restorePosition.current = position;
    const bounds = viewportBounds();
    setSize({ width: bounds.maxWidth, height: bounds.maxHeight });
    setPosition({ x: 12, y: 12 });
    setMaximized(true);
    setMinimized(false);
  }

  if (!config?.enabled || config.ui?.floatingWidget !== true || location.pathname.endsWith("/assistant")) return null;
  return (
    <div className="fixed z-50" data-testid="ai-assistant-widget" style={{ left: `${position.x}px`, top: `${position.y}px` }}>
      {open && <div aria-label="NutriCart AI chat" className="relative mb-3 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" role="dialog" style={{ width: `${size.width}px`, height: minimized ? "auto" : `${size.height}px`, maxWidth: "calc(100vw - 1rem)", maxHeight: "calc(100dvh - 7rem)" }}>
        {!minimized && <button aria-label="Resize chat window" className="absolute left-0 top-0 z-30 grid h-6 w-6 cursor-nwse-resize touch-none place-items-center rounded-br-lg bg-emerald-700 text-xs text-white shadow" disabled={maximized} onKeyDown={resizeByKeyboard} onPointerCancel={finishResize} onPointerDown={beginResize} onPointerMove={moveResize} onPointerUp={finishResize} title="Drag to resize" type="button">⋰</button>}
        <div aria-label="Drag to move NutriCart AI" className={`flex shrink-0 touch-none select-none items-center justify-between bg-emerald-800 px-4 py-3 pl-7 text-white ${maximized ? "cursor-default" : dragging ? "cursor-grabbing" : "cursor-grab"}`} onPointerCancel={finishDrag} onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={finishDrag} title={maximized ? undefined : "Drag to move"}>
          <div><h2 className="font-bold">NutriCart AI</h2><p className="text-xs text-emerald-100">{config.memory?.enabled ? "Memory enabled" : "Memory disabled"}</p></div>
          <div className="flex items-center gap-1">
            <button aria-label={minimized ? "Restore assistant" : "Minimize assistant"} className="rounded-lg px-2 py-1 hover:bg-white/10" onClick={() => setMinimized((value) => !value)} type="button">{minimized ? "□" : "−"}</button>
            <button aria-label={maximized ? "Restore chat size" : "Maximize assistant"} className="rounded-lg px-2 py-1 hover:bg-white/10" onClick={toggleMaximize} type="button">{maximized ? "❐" : "□"}</button>
            <button aria-label="Close assistant" className="rounded-lg px-2 py-1 hover:bg-white/10" onClick={() => setOpen(false)} type="button">×</button>
          </div>
        </div>
        {!minimized && <>
          {configError && <p className="p-3 text-xs text-rose-700" role="alert">Assistant settings are unavailable: {configError}</p>}
          <WidgetChat />
        </>}
      </div>}
      <div className="flex justify-end gap-2">
        {config.ui?.fullPageAssistant === true && <Link className="rounded-full border border-emerald-700 bg-white px-3 py-3 text-sm font-semibold text-emerald-800 shadow-lg hover:bg-emerald-50" to="/buyer/assistant">Open full assistant</Link>}
        <button aria-expanded={open} aria-label={open ? "Close NutriCart AI" : "Open NutriCart AI"} className="grid h-14 w-14 place-items-center rounded-full bg-emerald-700 text-2xl text-white shadow-lg hover:bg-emerald-800" onClick={() => setOpen((value) => !value)} type="button">✦</button>
      </div>
    </div>
  );
}

function WidgetChat() {
  const { error, loading, messages, sendMessage, sendCartAction, config } = useAssistant();
  const onPreferenceSubmit = (preferences, extra) => sendMessage(recommendationRequest(preferences, extra), { preferenceSubmission: true });
  const sendWithPreferences = (message) => {
    const preferences = selectedPreferencesFromMessages(messages);
    return sendMessage(preferences.length ? `${message}\nCurrent snack preferences (keep these during refinement): ${preferences.join(", ")}.` : message);
  };
  return <>
    {!config?.memory?.enabled && <p className="bg-amber-50 px-4 py-2 text-xs text-amber-900">Memory is off. Previous conversations are not loaded for personalization.</p>}
    <MessageThread loading={loading} messages={messages} onCartAction={sendCartAction} onPreferenceSubmit={onPreferenceSubmit} />
    {error && <p className="px-4 pb-2 text-xs text-rose-700" role="alert">{error}</p>}
    <ChatComposer loading={loading} onSend={sendWithPreferences} />
  </>;
}

export function AiAssistantPage() {
  const {
    config, configError, conversations, conversationId, error, loading, messages,
    openConversation, refreshConversations, removeConversation, sendMessage, sendCartAction, startConversation,
  } = useAssistant();
  const sendRecommendation = (preferences, extra) => sendMessage(recommendationRequest(preferences, extra), { preferenceSubmission: true });
  const sendWithPreferences = (message) => {
    const preferences = selectedPreferencesFromMessages(messages);
    return sendMessage(preferences.length ? `${message}\nCurrent snack preferences (keep these during refinement): ${preferences.join(", ")}. Respect my saved allergies.` : message);
  };

  useEffect(() => {
    if (config?.memory?.enabled) refreshConversations().catch(() => {});
  }, [config?.memory?.enabled, refreshConversations]);
  if (!config && !configError) return <main className="mx-auto max-w-3xl px-5 py-16"><p role="status">Loading assistant settings…</p></main>;
  if (!config || !config.enabled || config.ui?.fullPageAssistant !== true) {
    return <main className="mx-auto max-w-3xl px-5 py-16"><h1 className="text-2xl font-bold">Full-page assistant unavailable</h1><p className="mt-2 text-slate-600">This assistant view is disabled by your administrator.</p></main>;
  }
  return (
    <main className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-7xl flex-col gap-4 px-3 py-4 sm:px-6 lg:flex-row">
      <aside aria-label="Conversation history" className="flex w-full shrink-0 flex-col rounded-2xl border border-slate-200 bg-white p-3 lg:w-72">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-slate-900">AI assistant</h1>
          <button className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white" onClick={startConversation} type="button">New chat</button>
        </div>
        {!config?.memory?.enabled && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Memory is disabled. Previous conversations are not loaded for personalization.</p>}
        {configError && <p className="mt-3 text-xs text-rose-700" role="alert">{configError}</p>}
        <div className="mt-3 max-h-48 space-y-1 overflow-y-auto lg:max-h-none lg:flex-1">
          {config?.memory?.enabled && conversations.map((conversation) => <div className={`flex items-center gap-1 rounded-lg ${conversationId === conversation.id ? "bg-emerald-50" : "hover:bg-slate-50"}`} key={conversation.id}>
            <button className="min-w-0 flex-1 px-3 py-2 text-left text-sm" onClick={() => openConversation(conversation.id)} type="button"><span className="block truncate font-medium">{conversation.title || "Conversation"}</span><span className="text-xs text-slate-500">{conversation.updatedAt ? new Date(conversation.updatedAt).toLocaleDateString() : ""}</span></button>
            <button aria-label={`Delete ${conversation.title || "conversation"}`} className="px-2 text-slate-400 hover:text-rose-700" onClick={() => { if (window.confirm(`Delete “${conversation.title || "this conversation"}”?`)) removeConversation(conversation.id).catch(() => {}); }} type="button">×</button>
          </div>)}
          {config?.memory?.enabled && !conversations.length && <p className="px-3 py-3 text-sm text-slate-500">No saved conversations yet.</p>}
        </div>
      </aside>
      <section aria-label="AI conversation" className="flex min-h-[30rem] min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <header className="border-b border-slate-200 px-4 py-3"><h2 className="font-semibold text-slate-900">NutriCart AI</h2><p className="text-xs text-slate-500">{config?.memory?.enabled ? "Conversation memory is enabled" : "Memory disabled"}</p></header>
        <MessageThread loading={loading} messages={messages} onCartAction={sendCartAction} onPreferenceSubmit={sendRecommendation} />
        {error && <p className="px-4 pb-2 text-sm text-rose-700" role="alert">{error}</p>}
        <ChatComposer loading={loading} onSend={sendWithPreferences} />
      </section>
    </main>
  );
}

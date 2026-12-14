import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { AuthSyncProvider } from "../features/auth/AuthSyncProvider.jsx";
import { getMe } from "../features/auth/api/authApi.js";

vi.mock("../features/auth/api/authApi.js", () => ({ getMe: vi.fn() }));
vi.mock("../features/catalog/api/catalogApi.js", () => ({
  catalogApi: { listCategories: vi.fn().mockResolvedValue([]), listProducts: vi.fn().mockResolvedValue({ items: [] }), getProduct: vi.fn() },
}));
vi.mock("../features/cart/api/cartApi.js", () => ({
  cartApi: { getCart: vi.fn().mockResolvedValue({ items: [], currencySubtotals: {} }), addItem: vi.fn(), updateItem: vi.fn(), removeItem: vi.fn(), clearCart: vi.fn() },
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe.each([
  ["/buyer", "Buyer"], ["/seller", "Seller"], ["/stocker", "Stocker"], ["/admin", "Admin"],
])("%s role layout", (path, role) => {
  it("renders the public shell and gates portal content on verified auth state", async () => {
    getMe.mockRejectedValue({ status: 401 });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthSyncProvider><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></AuthSyncProvider>
      </QueryClientProvider>,
    );

    if (role === "Buyer") {
      expect(await screen.findByRole("heading", { name: "Good food for every day" })).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Buyer navigation" })).toBeInTheDocument();
    } else {
      expect(await screen.findByRole("heading", { name: "Sign in required" })).toBeInTheDocument();
      expect(screen.getByText(`${role} layout · Sign in to access account features`)).toBeInTheDocument();
    }
  });
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { checkoutApi } from "../api/checkoutApi.js";
import { OrderHistoryPage } from "./OrderHistoryPage.jsx";

vi.mock("../api/checkoutApi.js", () => ({ checkoutApi: { create: vi.fn(), get: vi.fn(), cancel: vi.fn(), list: vi.fn() } }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><OrderHistoryPage /></MemoryRouter></QueryClientProvider>);
}

afterEach(() => vi.clearAllMocks());

it("shows this buyer's order items, order state, payment state and total", async () => {
  checkoutApi.list.mockResolvedValue({ page: 1, limit: 20, total: 1, hasMore: false, items: [{
    id: "order-1", orderNumber: "NC-1001", status: "pending_payment", paymentStatus: "pending", checkoutCurrency: "INR", totalMinor: 12500,
    createdAt: "2026-10-01T10:00:00.000Z", items: [{ orderItemId: "line-1", title: "Rolled oats", quantity: 2, lineTotalMinor: 12500, currency: "INR" }]
  }] });
  renderPage();
  expect(await screen.findByText("Order NC-1001")).toBeInTheDocument();
  expect(screen.getByText("Payment: Pending")).toBeInTheDocument();
  expect(screen.getByText(/Rolled oats/)).toBeInTheDocument();
  expect(screen.getByText("Order total")).toBeInTheDocument();
  expect(checkoutApi.list).toHaveBeenCalledWith({ page: 1, limit: 20, signal: expect.anything() });
});

it("shows a useful empty state when the buyer has no orders", async () => {
  checkoutApi.list.mockResolvedValue({ page: 1, limit: 20, total: 0, hasMore: false, items: [] });
  renderPage();
  expect(await screen.findByText("No orders yet")).toBeInTheDocument();
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { cartApi } from "../../cart/api/cartApi.js";
import { checkoutApi } from "../api/checkoutApi.js";
import { getContactProfile, updateContactProfile } from "../../auth/api/authApi.js";
import { CheckoutPage } from "./CheckoutPage.jsx";

vi.mock("../../cart/api/cartApi.js", () => ({ cartApi: { getCart: vi.fn(), addItem: vi.fn(), updateItem: vi.fn(), removeItem: vi.fn(), clearCart: vi.fn() } }));
vi.mock("../api/checkoutApi.js", () => ({ checkoutApi: { create: vi.fn(), get: vi.fn(), cancel: vi.fn(), list: vi.fn() } }));
vi.mock("../../auth/api/authApi.js", () => ({ getContactProfile: vi.fn(), updateContactProfile: vi.fn() }));

const cart = { items: [{ itemId: "line", availabilityStatus: "available", priceChanged: false }], currencySubtotals: { INR: 1000 } };
const order = { id: "order-1", orderNumber: "NC-1", status: "pending_payment", reservationExpiresAt: "2026-05-01T00:15:00Z", items: [] };

function renderCheckout() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter><CheckoutPage /></MemoryRouter></QueryClientProvider>);
}

afterEach(() => vi.clearAllMocks());

it("submits a buyer address with idempotency, displays reservation success, and permits release", async () => {
  cartApi.getCart.mockResolvedValue(cart);
  getContactProfile.mockResolvedValue({ contactProfile: { displayName: "", email: "", phone: "", addresses: [] } });
  checkoutApi.create.mockResolvedValue({ replayed: false, order });
  checkoutApi.get.mockResolvedValue(order);
  checkoutApi.cancel.mockResolvedValue({ ...order, status: "cancelled" });
  renderCheckout();
  const recipientNameInput = await screen.findByLabelText("Recipient name");
  await userEvent.type(recipientNameInput, "Alex Buyer");
  await userEvent.type(screen.getByLabelText("Email"), "alex@example.com");
  await userEvent.type(screen.getByLabelText("Phone"), "+1 555 111 2222");
  await userEvent.type(screen.getByLabelText("Address lines"), "10 Main Street");
  await userEvent.type(screen.getByLabelText("City / locality"), "Toronto");
  await userEvent.type(screen.getByLabelText("Region / state"), "ON");
  await userEvent.type(screen.getByLabelText("Postal code"), "M5V 2T6");
  await userEvent.type(screen.getByLabelText("Country code"), "CA");
  await userEvent.click(screen.getByRole("button", { name: "Reserve and continue" }));
  await waitFor(() => expect(checkoutApi.create).toHaveBeenCalledWith(expect.objectContaining({
    checkoutCurrency: "INR",
    address: expect.objectContaining({ recipientName: "Alex Buyer", countryCode: "CA", addressLines: ["10 Main Street"] }),
  }), expect.any(String)));
  expect(await screen.findByText(/Checkout reserved/)).toBeTruthy();
  expect(screen.getByText(/Payment is not enabled yet/)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Cancel checkout and release inventory" }));
  await waitFor(() => expect(checkoutApi.cancel).toHaveBeenCalled());
  expect(checkoutApi.cancel.mock.calls[0][0]).toBe("order-1");
  expect(await screen.findByText(/cancelled/)).toBeTruthy();
});

it("blocks checkout for unavailable or unacknowledged cart items", async () => {
  cartApi.getCart.mockResolvedValue({ ...cart, items: [{ ...cart.items[0], priceChanged: true }] });
  getContactProfile.mockResolvedValue({ contactProfile: { displayName: "Alex Buyer", email: "alex@example.com", phone: "", addresses: [] } });
  renderCheckout();
  expect(await screen.findByText(/Resolve unavailable items and acknowledge changed prices/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Reserve and continue" }).disabled).toBe(true);
  expect(checkoutApi.create).not.toHaveBeenCalled();
});

it("prefills saved contact details, lets the buyer select another address, and does not save edits implicitly", async () => {
  cartApi.getCart.mockResolvedValue(cart);
  getContactProfile.mockResolvedValue({ contactProfile: {
    displayName: "Alex Buyer", email: "alex@example.com", phone: "+1 555 111 2222",
    addresses: [
      { id: "home", label: "Home", recipientName: "Alex Buyer", phone: "+1 555 111 2222", addressLines: ["10 Main Street"], locality: "Toronto", region: "ON", postalCode: "M5V 2T6", countryCode: "CA" },
      { id: "work", label: "Work", recipientName: "Alex Buyer", phone: "+1 555 111 2222", addressLines: ["20 King Street"], locality: "Toronto", region: "ON", postalCode: "M5H 1A1", countryCode: "CA" }
    ]
  } });
  checkoutApi.create.mockResolvedValue({ replayed: false, order });
  renderCheckout();
  expect((await screen.findByLabelText("Recipient name")).value).toBe("Alex Buyer");
  expect(screen.getByLabelText("Email").value).toBe("alex@example.com");
  expect(screen.getByLabelText("Phone").value).toBe("+1 555 111 2222");
  expect(screen.getByLabelText("Address lines").value).toBe("10 Main Street");
  await userEvent.selectOptions(screen.getByLabelText("Saved delivery address"), "work");
  expect(screen.getByLabelText("Address lines").value).toBe("20 King Street");
  expect(screen.getByLabelText("Postal code").value).toBe("M5H 1A1");
  await userEvent.clear(screen.getByLabelText("Address lines"));
  await userEvent.type(screen.getByLabelText("Address lines"), "21 King Street");
  await userEvent.click(screen.getByRole("button", { name: "Reserve and continue" }));
  await waitFor(() => expect(checkoutApi.create).toHaveBeenCalled());
  expect(updateContactProfile).not.toHaveBeenCalled();
});

it("saves explicitly requested changes after confirming replacement of a saved address", async () => {
  cartApi.getCart.mockResolvedValue(cart);
  getContactProfile.mockResolvedValue({ contactProfile: {
    displayName: "Alex Buyer", email: "alex@example.com", phone: "+1 555 111 2222",
    addresses: [{ id: "home", label: "Home", recipientName: "Alex Buyer", phone: "+1 555 111 2222", addressLines: ["10 Main Street"], locality: "Toronto", region: "ON", postalCode: "M5V 2T6", countryCode: "CA" }]
  } });
  updateContactProfile.mockResolvedValue({ contactProfile: { displayName: "Alex Buyer", email: "alex@example.com", phone: "+1 555 111 2222", addresses: [] } });
  checkoutApi.create.mockResolvedValue({ replayed: false, order });
  const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
  renderCheckout();
  await screen.findByLabelText("Recipient name");
  await userEvent.clear(screen.getByLabelText("Address lines"));
  await userEvent.type(screen.getByLabelText("Address lines"), "11 Main Street");
  await userEvent.click(screen.getByLabelText("Save these contact and delivery details to my profile"));
  await userEvent.click(screen.getByRole("button", { name: "Reserve and continue" }));
  await waitFor(() => expect(updateContactProfile).toHaveBeenCalledWith(expect.objectContaining({ addressId: "home", address: expect.objectContaining({ addressLines: ["11 Main Street"] }) })));
  expect(confirmSpy).toHaveBeenCalled();
  await waitFor(() => expect(checkoutApi.create).toHaveBeenCalled());
  confirmSpy.mockRestore();
});

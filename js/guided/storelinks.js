// Stores whose payee name links to their purchase history, to find what a bank line paid for.
// Each site asks for sign-in itself. "WM" alone is Waste Management; Murphy's pumps and Sam's Club aren't in Walmart's orders.
const STORES = [
  { store: "Amazon", href: "https://www.amazon.com/cpe/yourpayments/transactions", title: "Open your Amazon transactions", is: /amazon|amzn/i },
  { store: "Walmart", href: "https://www.walmart.com/orders", title: "Open your Walmart purchase history",
    is: /walmart|\bwal[^a-z0-9]{1,3}mart(?![a-z])|\bwm[^a-z0-9]*super[^a-z0-9]*cen/i, not: /murphy|sam['\u2019]?s\s*club/i },
];
/** The store a payee's shown name belongs to, or null; a name with both gets the first. */
export const storeOf = (payee) => STORES.find((s) => s.is.test(payee || "") && !s.not?.test(payee)) || null;

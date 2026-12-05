// Safe to import from both the browser and the server (no database code here).

export interface BusinessSettings {
  businessName: string;
  tagline: string;
  address: string; // one line per row, printed line by line on receipts
  phone: string;
  email: string;
  locationLabel: string; // short label on the login screen, e.g. "Fundong · Cameroon"
  productsLine: string; // what the shop sells, comma separated (login screen text, ticker, receipts)
  terminalName: string;
  receiptFooter: string; // empty = "Thank you for choosing <business name>."
  logoVersion: string; // "" = built-in default logo; otherwise a cache-busting number
}

export const DEFAULT_BUSINESS: BusinessSettings = {
  businessName: "Louis Electronics Ltd",
  tagline: "Quality Products · Trusted Service",
  address: "Fundong Commercial Street\nOpposite Main Market",
  phone: "+237 670 123 456 / +237 699 456 789",
  email: "",
  locationLabel: "Fundong · Cameroon",
  productsLine: "Electronics, Cement, Rods, Zinc, Motorbikes, Building Materials, Solar Kits, Spare Parts",
  terminalName: "CAMEROON-MAIN-01",
  receiptFooter: "",
  logoVersion: "",
};

export const TEXT_FIELDS = [
  "businessName", "tagline", "address", "phone", "email", "locationLabel", "productsLine", "terminalName", "receiptFooter",
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export const FIELD_LABELS: Record<TextField, string> = {
  businessName: "Business name",
  tagline: "Tagline",
  address: "Address",
  phone: "Phone",
  email: "Email",
  locationLabel: "Location label",
  productsLine: "What you sell",
  terminalName: "Terminal name",
  receiptFooter: "Receipt thank-you message",
};

export const addressLines = (b: BusinessSettings): string[] =>
  b.address.split("\n").map((l) => l.trim()).filter(Boolean);

export const addressOneLine = (b: BusinessSettings): string => addressLines(b).join(", ");

/** "Louis Electronics Ltd" -> { first: "Louis", rest: "Electronics Ltd" } */
export const splitName = (name: string): { first: string; rest: string } => {
  const parts = name.trim().split(/\s+/);
  return { first: parts[0] || "", rest: parts.slice(1).join(" ") };
};

export const logoSrc = (b: BusinessSettings): string =>
  b.logoVersion ? `/api/settings/logo?v=${encodeURIComponent(b.logoVersion)}` : "/logo.png";

export const productList = (b: BusinessSettings): string[] =>
  b.productsLine.split(",").map((p) => p.trim()).filter(Boolean);

/** ["a","b","c"] -> "a, b and c" */
export const naturalJoin = (items: string[]): string =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

export const footerMessage = (b: BusinessSettings): string =>
  b.receiptFooter.trim() || `Thank you for choosing ${b.businessName}.`;

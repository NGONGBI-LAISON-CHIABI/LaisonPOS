import { pgTable, serial, text, integer, numeric, timestamp } from "drizzle-orm/pg-core";

// 1. Users Table (Owner, Cashier)
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull(), // 'owner' | 'cashier'
  lastLogin: timestamp("last_login"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 2. Categories Table
export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
});

// 3. Suppliers Table
export const suppliers = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  productsSupplied: text("products_supplied"), // Simple description or tags
});

// 4. Customers Table
export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone"),
  address: text("address"),
  outstandingBalance: numeric("outstanding_balance", { precision: 12, scale: 2 }).default("0.00").notNull(),
  purchaseCount: integer("purchase_count").default(0).notNull(),
});

// 5. Products Table
export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  sku: text("sku").notNull().unique(),
  barcode: text("barcode").notNull().unique(),
  qrCode: text("qr_code"),
  categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
  brand: text("brand"),
  supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
  unit: text("unit").notNull(), // 'Bag', 'Piece', 'Kg', 'Roll', 'Set'
  costPrice: numeric("cost_price", { precision: 12, scale: 2 }).notNull(),
  sellingPrice: numeric("selling_price", { precision: 12, scale: 2 }).notNull(),
  quantity: integer("quantity").notNull().default(0),
  minStockLevel: integer("min_stock_level").notNull().default(5),
  imageUrl: text("image_url"),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 6. Sales Table
export const sales = pgTable("sales", {
  id: serial("id").primaryKey(),
  receiptNumber: text("receipt_number").notNull().unique(),
  cashierId: integer("cashier_id").references(() => users.id, { onDelete: "set null" }),
  cashierName: text("cashier_name").notNull(),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  customerName: text("customer_name"),
  saleDate: timestamp("sale_date").defaultNow().notNull(),
  totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
  discountAmount: numeric("discount_amount", { precision: 12, scale: 2 }).default("0.00").notNull(),
  paymentMethod: text("payment_method").notNull(), // 'Cash' | 'MTN Mobile Money' | 'Orange Money' | 'Split Payments'
  paymentDetails: text("payment_details"), // e.g. details on split payment
  totalProfit: numeric("total_profit", { precision: 12, scale: 2 }).notNull(),
  status: text("status").notNull().default("Completed"), // 'Completed' | 'Voided'
});

// 7. Sales Items Table
export const salesItems = pgTable("sales_items", {
  id: serial("id").primaryKey(),
  saleId: integer("sale_id").references(() => sales.id, { onDelete: "cascade" }),
  productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
  productName: text("product_name").notNull(),
  quantity: integer("quantity").notNull(),
  sellingPrice: numeric("selling_price", { precision: 12, scale: 2 }).notNull(),
  costPrice: numeric("cost_price", { precision: 12, scale: 2 }).notNull(),
  discount: numeric("discount", { precision: 12, scale: 2 }).default("0.00").notNull(),
  subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
});

// 8. Inventory Logs Table (Stock In, Stock Out, Damaged, Returned, Manual)
export const inventoryLogs = pgTable("inventory_logs", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").references(() => products.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // 'Stock In' | 'Stock Out' | 'Damaged' | 'Returned' | 'Manual Adjustment'
  quantity: integer("quantity").notNull(), // positive or negative
  reason: text("reason").notNull(),
  performedBy: text("performed_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 9. Audit Logs Table
export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  action: text("action").notNull(),
  details: text("details").notNull(),
  performedBy: text("performed_by").notNull(),
  role: text("role").notNull(),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});

// 10. Business settings (name, address, phone, logo...) as key/value rows. Edited by the owner.
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

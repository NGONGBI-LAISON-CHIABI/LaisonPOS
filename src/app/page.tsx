"use client";

import UsersPanel, { ChangePasswordModal } from "@/components/UsersPanel";
import BusinessSettingsPanel from "@/components/BusinessSettingsPanel";
import { BusinessSettings, DEFAULT_BUSINESS, addressLines, footerMessage, logoSrc, naturalJoin, productList, splitName } from "@/lib/business-defaults";
import React, { useState, useEffect, useMemo, useRef } from "react";
import * as XLSX from "xlsx";
import { createPortal } from "react-dom";
import {
  BarChart3,
  ShoppingCart,
  Package,
  FolderTree,
  Users,
  Truck,
  History,
  FileSpreadsheet,
  Database,
  ShieldAlert,
  LogIn,
  LogOut,
  Search,
  Plus,
  Trash2,
  Edit,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  FileText,
  Printer,
  ChevronRight,
  X,
  ArrowUpRight,
  ArrowDownRight,
  Tag,
  HelpCircle,
  Sun,
  Moon,
  Info,
  DollarSign,
  Download,
  Upload,
  UserCheck,
  FileUp,
  Files,
  Check,
  XCircle,
  Loader2,
  Eye,
  EyeOff,
  Lock,
  UserRound,
  Database as DatabaseIcon,
  WifiOff,
  MapPin,
  ShieldCheck,
  ArrowRight,
  Boxes,
  Zap,
  Menu as MenuIcon
} from "lucide-react";

// Types
interface User {
  id: number;
  username: string;
  role: string; // 'owner' | 'cashier'
  lastLogin?: string;
}

interface Product {
  id: number;
  name: string;
  sku: string;
  barcode: string;
  qrCode?: string;
  categoryId: number | null;
  brand?: string;
  supplierId: number | null;
  unit: string;
  costPrice: string;
  sellingPrice: string;
  quantity: number;
  minStockLevel: number;
  imageUrl?: string;
  description?: string;
  isCustom?: boolean; // one-off item typed at the till (not in the product list)
}

interface Category {
  id: number;
  name: string;
  description?: string;
}

interface Supplier {
  id: number;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  productsSupplied?: string;
}

interface Customer {
  id: number;
  name: string;
  phone?: string;
  address?: string;
  outstandingBalance: string;
  purchaseCount: number;
}

interface Sale {
  id: number;
  receiptNumber: string;
  cashierId: number | null;
  cashierName: string;
  customerId: number | null;
  customerName: string;
  saleDate: string;
  totalAmount: string;
  discountAmount: string;
  paymentMethod: string;
  paymentDetails?: string;
  totalProfit: string;
  status: string; // 'Completed' | 'Voided'
}

interface SaleItem {
  id: number;
  saleId: number;
  productId: number | null;
  productName: string;
  quantity: number;
  sellingPrice: string;
  costPrice: string;
  discount: string;
  subtotal: string;
}

interface InventoryLog {
  id: number;
  productId: number;
  productName: string;
  productSku: string;
  productUnit: string;
  type: string;
  quantity: number;
  reason: string;
  performedBy: string;
  createdAt: string;
}

interface AuditLog {
  id: number;
  action: string;
  details: string;
  performedBy: string;
  role: string;
  timestamp: string;
}

// Small self-contained live clock: ticks every second without re-rendering the whole app.
// The server (and the static build) cannot know the visitor's time, so the first render shows a
// fixed placeholder that is identical on server and client. The real time starts after mount.
function LiveClock({ className = "" }: { className?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className={className}>
      {now ? `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` : "--:--:--"}
    </span>
  );
}

interface ReportData {
  range: string;
  totalRevenue: number;
  totalProfit: number;
  totalProductSellingPrice: number;
  totalProductCostPrice: number;
  totalNetProfit: number;
  discountGiven: number;
  voidedRevenue: number;
  totalTransactions: number;
  periodSoldLines: Array<{ productName: string; quantity: number; sellingPrice: string; subtotal: string; date: string; receiptNumber: string }>;
  stockValue: {
    cost: number;
    retail: number;
    potentialProfit: number;
  };
  counts: {
    products: number;
    categories: number;
    customers: number;
    suppliers: number;
    lowStock: number;
    outOfStock: number;
  };
  lowStockItems: Product[];
  outOfStockItems: Product[];
  bestSellers: Array<{ name: string; sku: string; qty: number; revenue: number; cost: number; category: string }>;
  leastSellers: Array<{ name: string; sku: string; qty: number; revenue: number; cost: number; category: string }>;
  categoryDistribution: Array<{ name: string; value: number }>;
  cashierPerformance: Array<{ name: string; sales: number; transactions: number }>;
  paymentMethodChart: Array<{ name: string; value: number }>;
  salesTimeline: Array<{ label: string; amount: number }>;
}

export default function Home() {
  // Dark mode vs Light mode
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [theme, setTheme] = useState<string>("uba");
  useEffect(() => {
    try { const s = localStorage.getItem("louis_theme_v2"); if (s) setTheme(s); } catch {}
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const changeTheme = (t: string) => {
    setTheme(t);
    try { localStorage.setItem("louis_theme_v2", t); } catch {}
  };
  useEffect(() => { document.documentElement.classList.toggle("dark", darkMode); }, [darkMode]);

  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [loginUsername, setLoginUsername] = useState<string>("");
  const [loginPassword, setLoginPassword] = useState<string>("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [authLoading, setLoginLoading] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [mounted, setMounted] = useState<boolean>(false);
  useEffect(() => { setMounted(true); }, []);

  // Screen Tabs
  const [activeTab, setActiveTab] = useState<string>("dashboard");

  // Database Data States
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [reports, setReports] = useState<ReportData | null>(null);

  // Loading States
  const [loading, setLoading] = useState<boolean>(false); // true only while shop data is being fetched
  const [dataError, setDataError] = useState<string | null>(null);
  const [reportRange, setReportRange] = useState<string>("this-month");
  const [customStartDate, setCustomStartDate] = useState<string>("");
  const [customEndDate, setCustomEndDate] = useState<string>("");

  // POS State
  const [posSearch, setPosSearch] = useState<string>("");
  const [posCart, setPosCart] = useState<Array<{ product: Product; quantity: number; discount: number }>>([]);
  // Custom (unregistered) item form
  const [showCustomItem, setShowCustomItem] = useState<boolean>(false);
  const [customName, setCustomName] = useState<string>("");
  const [customPrice, setCustomPrice] = useState<string>("");
  const [customQty, setCustomQty] = useState<string>("1");
  const [customCost, setCustomCost] = useState<string>("");
  const [customError, setCustomError] = useState<string | null>(null);
  const customSeq = useRef<number>(0);
  const [posCustomer, setPosCustomer] = useState<number | null>(null);
  const [posPaymentMethod, setPosPaymentMethod] = useState<string>("Cash");
  const [posDiscount, setPosDiscount] = useState<number>(0);
  const [checkoutProcessing, setCheckoutLoading] = useState<boolean>(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState<{ receiptNum: string; saleId: number } | null>(null);
  
  // Barcode search typed helper (simulate scanner)
  const [barcodeInput, setBarcode] = useState<string>("");

  // Receipt Modal State
  const [viewingReceipt, setViewReceipt] = useState<{ sale: Sale; items: SaleItem[] } | null>(null);
  const [receiptType, setReceiptType] = useState<"58" | "80" | "A4">("80");

  // Restock Form Modal
  const [selectedRestockProduct, setSelectedRestockProduct] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState<number>(10);
  const [restockType, setRestockType] = useState<string>("Stock In");
  const [restockReason, setRestockReason] = useState<string>("Regular supplier restocking");
  const [restockLoading, setRestockLoading] = useState<boolean>(false);

  // New Product Modal
  const [showProductModal, setShowProductModal] = useState<boolean>(false);
  const [productForm, setProductForm] = useState({
    name: "", sku: "", barcode: "", categoryId: "", brand: "", supplierId: "", unit: "Piece",
    costPrice: "", sellingPrice: "", quantity: "0", minStockLevel: "5", description: ""
  });
  const [productFormError, setProductFormError] = useState<string | null>(null);

  // Category Form State
  const [showCatModal, setShowCatModal] = useState<boolean>(false);
  const [catForm, setCatForm] = useState({ name: "", description: "" });

  // Customer Form State
  const [showCustModal, setShowCustModal] = useState<boolean>(false);
  const [custForm, setCustForm] = useState({ name: "", phone: "", address: "", outstandingBalance: "0" });

  // Supplier Form State
  const [showSupModal, setShowSupModal] = useState<boolean>(false);
  const [supForm, setSupForm] = useState({ name: "", phone: "", email: "", address: "", productsSupplied: "" });

  // Excel Import State (supports both paste + direct file upload)
  const [excelPasteText, setExcelPasteText] = useState<string>("");
  const [excelErrors, setExcelErrors] = useState<string[]>([]);
  const [excelPreview, setExcelPreview] = useState<any[]>([]);
  const [excelImporting, setExcelImporting] = useState<boolean>(false);
  const [excelFileName, setExcelFileName] = useState<string>("");
  const [excelDetectedHeaders, setExcelDetectedHeaders] = useState<string[]>([]);
  const [excelMappedHeaders, setExcelMappedHeaders] = useState<Array<{ field: string; matched: string | null }>>([]);
  const [excelDragOver, setExcelDragOver] = useState<boolean>(false);
  const [excelParsing, setExcelParsing] = useState<boolean>(false);
  const [showPasteToggle, setShowPasteToggle] = useState<boolean>(false);
  const excelFileInputRef = useRef<HTMLInputElement | null>(null);

  // Alias dictionary for fuzzy header matching
  const EXCEL_FIELD_ALIASES: Record<string, string[]> = {
    name: ["product name", "name", "product", "item", "item name", "description", "title", "product title"],
    category: ["category", "category name", "group", "department", "product group", "class"],
    costPrice: ["cost price", "cost", "wholesale price", "wholesale", "purchase price", "purchase", "cost_price", "buy price"],
    sellingPrice: ["selling price", "sale price", "price", "retail price", "retail", "selling_price", "sales price", "mrp", "unit price"],
    quantity: ["quantity", "qty", "stock", "amount", "units", "stock qty", "on hand"],
    barcode: ["barcode", "bar code", "upc", "ean", "code", "barcode number", "ean13"],
    sku: ["sku", "sku code", "stock keeping unit", "item code", "product code"],
    supplier: ["supplier", "vendor", "supplier name", "vendor name", "manufacturer", "brand supplier"],
    brand: ["brand", "brand name", "make", "manufacturer name"],
    unit: ["unit", "unit of measure", "uom", "measure", "measurement", "unit name"],
    minStockLevel: ["min stock", "minimum stock", "reorder level", "safety stock", "min stock level", "min_stock"]
  };

  // Search filter across pages
  const [globalFilter, setGlobalFilter] = useState<string>("");

  // Backup reminder state
  const [lastBackupDate, setLastBackupDate] = useState<string>("Never");
  const [backupNotice, setBackupNotice] = useState<boolean>(true);

  // ---- Session: the server keeps it in a signed httpOnly cookie. Nothing sensitive lives in the browser. ----
  // ---- Responsive shell: on phones and tablets the sidebar is a slide-in drawer ----
  const [navOpen, setNavOpen] = useState<boolean>(false);
  const selectTab = (tab: string) => {
    setActiveTab(tab);
    setNavOpen(false);
  };
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNavOpen(false); };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // the page behind the menu must not scroll
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => { if (mq.matches) setNavOpen(false); };
    mq.addEventListener?.("change", onMq);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      mq.removeEventListener?.("change", onMq);
    };
  }, [navOpen]);

  // Phone POS: a bottom bar shows the cart total while the cart itself is off-screen
  const cartPanelRef = useRef<HTMLDivElement>(null);
  const [cartInView, setCartInView] = useState<boolean>(false);
  useEffect(() => {
    const el = cartPanelRef.current;
    if (!el || activeTab !== "pos" || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setCartInView(entry.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, [activeTab, user]);

  // Business profile (name, address, phone, logo...). Edited by the owner, used everywhere on screen and on receipts.
  const [biz, setBiz] = useState<BusinessSettings>(DEFAULT_BUSINESS);
  const bizLogo = logoSrc(biz);
  const bizAddr = addressLines(biz);
  const bizName = splitName(biz.businessName);
  const bizProducts = productList(biz);
  const handleBizSaved = (next: BusinessSettings) => {
    const merged = { ...DEFAULT_BUSINESS, ...next };
    setBiz(merged);
    try { localStorage.setItem("louis_biz_cache", JSON.stringify(merged)); } catch {}
  };
  useEffect(() => {
    // Show the last known profile instantly (no flash of the old logo), then confirm with the server
    try {
      const cached = localStorage.getItem("louis_biz_cache");
      if (cached) setBiz({ ...DEFAULT_BUSINESS, ...JSON.parse(cached) });
    } catch {}
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && d.businessName) handleBizSaved(d); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    document.title = `${biz.businessName} · Smart POS & Inventory System`;
    let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = logoSrc(biz);
  }, [biz]);

  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [setupConfirm, setSetupConfirm] = useState<string>("");
  const [mustChangePassword, setMustChangePassword] = useState<boolean>(false);
  const [showPwModal, setShowPwModal] = useState<boolean>(false);
  const [splitCash, setSplitCash] = useState<string>("");
  const [splitMtn, setSplitMtn] = useState<string>("");
  const [splitOrange, setSplitOrange] = useState<string>("");

  const asArray = async (url: string) => {
    const res = await fetch(url);
    // 401 is handled globally (back to login); 403 simply means "not for this role"
    if (res.status === 401 || res.status === 403) return [];
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.error || `${url} failed (${res.status})`);
    }
    const j = await res.json();
    return Array.isArray(j) ? j : [];
  };

  // Load everything (only once someone is signed in)
  const fetchAllData = async () => {
    if (!user) return;
    try {
      setLoading(true);
      setDataError(null);
      const isOwner = user.role === "owner";
      const [prod, cats, sups, custs, salesList] = await Promise.all([
        asArray("/api/products"),
        asArray("/api/categories"),
        asArray("/api/suppliers"),
        asArray("/api/customers"),
        asArray("/api/sales"),
      ]);
      setProducts(prod);
      setCategories(cats);
      setSuppliers(sups);
      setCustomers(custs);
      setSales(salesList);

      if (isOwner) {
        setAuditLogs(await asArray("/api/logs"));
        setInventoryLogs(await asArray("/api/logs?type=inventory"));
      }

      let reportsUrl = `/api/reports?range=${reportRange}`;
      if (reportRange === "custom" && customStartDate && customEndDate) {
        reportsUrl += `&startDate=${customStartDate}&endDate=${customEndDate}`;
      }
      const reportsRes = await fetch(reportsUrl);
      if (reportsRes.ok) setReports(await reportsRes.json());
      else if (reportsRes.status !== 401) throw new Error("Reports could not be loaded.");
    } catch (err) {
      console.error("Error fetching data:", err);
      setDataError(err instanceof Error ? err.message : "Could not load shop data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) fetchAllData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, reportRange, customStartDate, customEndDate]);

  // Restore the session from the server cookie (and learn whether first-time setup is needed)
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/auth");
        const d = await res.json();
        if (!res.ok) {
          setLoginError(d.error || "The server could not reach the database. Make sure PostgreSQL is running.");
        }
        setNeedsSetup(!!d.needsSetup);
        try { const lb = localStorage.getItem("louis_last_backup"); if (lb) { setLastBackupDate(lb); setBackupNotice(false); } } catch {}
        if (d.user) {
          setUser(d.user);
          setActiveTab(d.user.role === "cashier" ? "pos" : "dashboard");
        }
      } catch {
        setLoginError("Cannot reach the server. Check that the app and PostgreSQL are running.");
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  // If the server says our session is gone (expired, account removed), return to the login screen
  useEffect(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      const res = await original(...args);
      const url = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].pathname : (args[0] as Request).url;
      if (res.status === 401 && url.includes("/api/") && !url.includes("/api/auth")) {
        setUser(null);
        setLoginError("Your session ended. Please sign in again.");
      }
      return res;
    };
    return () => {
      window.fetch = original;
    };
  }, []);

  // Enforce role-based tab access. Cashiers may only use POS and Customer Register;
  // if a cashier somehow lands on a restricted tab (e.g. via role switch), bounce to POS.
  useEffect(() => {
    if (user?.role === "cashier") {
      const allowed = new Set(["pos", "customers"]);
      if (!allowed.has(activeTab)) {
        setActiveTab("pos");
      }
    }
  }, [user?.role, activeTab]);

  // Perform the login request with the given credentials (used by both form submit and quick-demo taps)
  const performLogin = async (username: string, password: string) => {
    if (!username || !password) {
      setLoginError("Please provide both username and password.");
      return;
    }
    if (needsSetup && password !== setupConfirm) {
      setLoginError("The two passwords do not match.");
      return;
    }

    setLoginLoading(true);
    setLoginError(null);

    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: needsSetup ? "setup" : "login",
          username: username.trim(),
          password,
        }),
      });

      let data: any = {};
      try {
        data = await res.json();
      } catch {
        data = { error: "Server returned an unexpected response." };
      }

      if (!res.ok || !data.user) {
        setLoginError(data.error || "Authentication failed. Please check credentials.");
        return;
      }

      setUser(data.user);
      setNeedsSetup(false);
      setSetupConfirm("");
      setLoginPassword("");
      if (data.mustChangePassword) setMustChangePassword(true);

      // Auto-default cashier roles directly to the POS checkout register
      if (data.user.role === "cashier") {
        setActiveTab("pos");
      } else {
        setActiveTab("dashboard");
      }

    } catch (err: any) {
      setLoginError("Unable to reach the POS server. Verify the connection and try again.");
    } finally {
      setLoginLoading(false);
    }
  };

  // Form submit handler — reads credentials from the controlled inputs
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(loginUsername, loginPassword);
  };

  // Logout handler
  const handleLogout = async () => {
    if (!user) return;
    try {
      await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "logout",
          username: user.username,
          role: user.role,
        }),
      });
    } catch (err) {
      console.error(err);
    }
    setUser(null);
    setMustChangePassword(false);
    setProducts([]); setSales([]); setCustomers([]); setReports(null);
    // Clear temporary screens
    setPosCart([]);
    setViewReceipt(null);
    setCheckoutSuccess(null);
    setActiveTab("dashboard");
  };

  // Trigger simulated barcode scan
  const triggerBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput) return;
    
    // Search product with matches barcode or SKU
    const matched = products.find(
      p => p.barcode === barcodeInput.trim() || p.sku.toLowerCase() === barcodeInput.trim().toLowerCase()
    );

    if (matched) {
      // Add to cart
      addProductToCart(matched);
      setBarcode("");
      // Flash indicator
      const notification = document.getElementById("barcode-alert-toast");
      if (notification) {
        notification.classList.remove("hidden");
        setTimeout(() => notification.classList.add("hidden"), 2000);
      }
    } else {
      alert(`Barcode/SKU "${barcodeInput}" not found in inventory!`);
    }
  };

  // Cart operations
  const addProductToCart = (prod: Product) => {
    if (prod.quantity <= 0) {
      alert(`Cannot sell "${prod.name}" because it is currently Out of Stock!`);
      return;
    }

    setPosCart(currentCart => {
      const existing = currentCart.find(item => item.product.id === prod.id);
      if (existing) {
        const targetQty = existing.quantity + 1;
        if (targetQty > prod.quantity) {
          alert(`Warning: Requested quantity (${targetQty}) exceeds available warehouse stock (${prod.quantity})!`);
          return currentCart;
        }
        return currentCart.map(item =>
          item.product.id === prod.id ? { ...item, quantity: targetQty } : item
        );
      }
      return [...currentCart, { product: prod, quantity: 1, discount: 0 }];
    });
  };

  // Add an item that is not registered in the system (name, price and quantity typed by hand).
  // It is saved on the sale with its name, so it prints on the receipt and shows in sales history.
  const addCustomItemToCart = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim().replace(/\s+/g, " ");
    const price = parseFloat(customPrice);
    const qty = Number(customQty);
    const cost = customCost.trim() === "" ? null : parseFloat(customCost);
    if (name.length < 2) { setCustomError("Type the item name (at least 2 letters)."); return; }
    if (!Number.isFinite(price) || price <= 0) { setCustomError("Enter the selling price for one unit."); return; }
    if (!Number.isInteger(qty) || qty < 1) { setCustomError("Quantity must be a whole number, 1 or more."); return; }
    if (cost !== null && (!Number.isFinite(cost) || cost < 0)) { setCustomError("Cost price must be a valid amount."); return; }

    customSeq.current += 1;
    const pseudo: Product = {
      id: -customSeq.current, // negative id: can never clash with a real product
      name,
      sku: "CUSTOM",
      barcode: "",
      categoryId: null,
      supplierId: null,
      unit: "Item",
      costPrice: cost === null ? "" : String(cost),
      sellingPrice: String(price),
      quantity: 1000000, // no stock limit for one-off items
      minStockLevel: 0,
      isCustom: true,
    };
    setPosCart(curr => [...curr, { product: pseudo, quantity: qty, discount: 0 }]);
    setCustomName(""); setCustomPrice(""); setCustomQty("1"); setCustomCost(""); setCustomError(null);
    setShowCustomItem(false);
  };

  // Fix the price of a custom line directly in the cart
  const updateCustomPrice = (productId: number, priceStr: string) => {
    const price = parseFloat(priceStr);
    if (!Number.isFinite(price) || price <= 0) return false;
    setPosCart(curr => curr.map(item =>
      item.product.id === productId ? { ...item, product: { ...item.product, sellingPrice: String(price) } } : item
    ));
    return true;
  };

  const updateCartQty = (productId: number, qtyStr: string) => {
    const qty = parseInt(qtyStr, 10);
    if (isNaN(qty) || qty <= 0) return;

    const prodObj = products.find(p => p.id === productId) || posCart.find(i => i.product.id === productId)?.product;
    if (!prodObj) return;

    if (qty > prodObj.quantity) {
      alert(`Warning: Only ${prodObj.quantity} units available in stock! Adjusting back to max available.`);
      setPosCart(curr => curr.map(item =>
        item.product.id === productId ? { ...item, quantity: prodObj.quantity } : item
      ));
      return;
    }

    setPosCart(curr => curr.map(item =>
      item.product.id === productId ? { ...item, quantity: qty } : item
    ));
  };

  const updateCartDiscount = (productId: number, discStr: string) => {
    const discount = parseFloat(discStr);
    if (isNaN(discount) || discount < 0) return;

    setPosCart(curr => curr.map(item =>
      item.product.id === productId ? { ...item, discount } : item
    ));
  };

  const removeCartItem = (productId: number) => {
    setPosCart(curr => curr.filter(item => item.product.id !== productId));
  };

  // Computed Cart metrics
  const cartSubtotal = useMemo(() => {
    return posCart.reduce((sum, item) => {
      const price = parseFloat(item.product.sellingPrice);
      const sub = (price - item.discount) * item.quantity;
      return sum + sub;
    }, 0);
  }, [posCart]);

  const cartTotal = useMemo(() => {
    return Math.max(0, cartSubtotal - posDiscount);
  }, [cartSubtotal, posDiscount]);

  // Checkout submit
  const handlePOSCheckout = async () => {
    if (posCart.length === 0) {
      alert("Cart is empty! Scan/select items before checking out.");
      return;
    }

    // Guard against stale cart entries whose product is no longer loaded
    const badLine = posCart.find(i => !i.product || i.product.id == null);
    if (badLine) {
      alert("Your cart contains an invalid item. Please clear the cart and re-scan.");
      setPosCart([]);
      return;
    }

    setCheckoutLoading(true);
    setCheckoutSuccess(null);

    let res: Response;
    try {
      const selectedCustomerObj = customers.find(c => c.id === posCustomer);

      const payload = {
        cashierId: user?.id,
        cashierName: user?.username || "cashier",
        customerId: posCustomer,
        customerName: selectedCustomerObj ? selectedCustomerObj.name : "Walk-In Customer",
        discountAmount: Number.isFinite(posDiscount) ? posDiscount : 0,
        paymentMethod: posPaymentMethod,
        paymentDetails: posPaymentMethod === "Split Payments" ? { cash: splitCash || "0", mtn: splitMtn || "0", orange: splitOrange || "0" } : null,
        items: posCart.map(item => item.product.isCustom
          ? {
              custom: true,
              name: item.product.name,
              quantity: item.quantity,
              sellingPrice: item.product.sellingPrice,
              costPrice: item.product.costPrice,
              discount: Number.isFinite(item.discount) ? item.discount : 0
            }
          : {
              productId: item.product.id,
              quantity: item.quantity,
              sellingPrice: item.product.sellingPrice,
              discount: Number.isFinite(item.discount) ? item.discount : 0
            }),
        performedBy: user?.username,
        role: user?.role
      };

      res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    } catch (networkErr: any) {
      alert(`Network error while contacting the POS server: ${networkErr?.message || networkErr}. Verify the server is running.`);
      setCheckoutLoading(false);
      return;
    }

    let result: any = {};
    try {
      result = await res.json();
    } catch {
      const text = await res.text().catch(() => "");
      alert(`Checkout failed (HTTP ${res.status}). Server response was not JSON:\n${text.slice(0, 300)}`);
      setCheckoutLoading(false);
      return;
    }

    if (!res.ok || !result.success) {
      // Stale session: bounce to login so the user can re-authenticate cleanly
      if (res.status === 401 || res.status === 403) {
        alert("Your session has expired or is invalid. Please sign in again.");
        setUser(null);
        setCheckoutLoading(false);
        return;
      }
      alert(result.error || `Checkout failed (HTTP ${res.status}).`);
      setCheckoutLoading(false);
      return;
    }

    // ---- Success path ----
    setCheckoutSuccess({ receiptNum: result.receiptNumber, saleId: result.saleId });

    // Reset POS state immediately so the cashier can start the next sale
    setPosCart([]);
    setPosCustomer(null);
    setPosDiscount(0);
    setSplitCash(""); setSplitMtn(""); setSplitOrange("");
    setPosPaymentMethod("Cash");
    setPosSearch("");

    // Fire-and-forget refreshes — a failure here must NOT look like a checkout failure
    fetchReceiptDetails(result.receiptNumber).catch(() => {});
    fetchAllData().catch(() => {});

    setCheckoutLoading(false);
  };

  // Fetch receipt details for modal viewing
  const fetchReceiptDetails = async (receiptNum: string) => {
    try {
      const res = await fetch(`/api/sales?receiptNumber=${receiptNum}`);
      if (res.ok) {
        const details = await res.json();
        setViewReceipt(details);
      }
    } catch (err) {
      console.error("Error loading receipt:", err);
    }
  };

  // Void transaction (Owner approval simulated)
  const handleVoidTransaction = async (receiptNum: string) => {
    if (user?.role !== "owner") {
      alert("Permission Denied: Voiding sales requires Owner privileges!");
      return;
    }

    if (!confirm(`Are you sure you want to void receipt #${receiptNum}? This will restore all quantities back to stock.`)) {
      return;
    }

    try {
      const res = await fetch("/api/sales", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receiptNumber: receiptNum,
          performedBy: user.username,
          role: user.role
        })
      });

      const data = await res.json();
      if (res.ok) {
        alert(`Receipt #${receiptNum} successfully voided.`);
        // Close modal if voiding the currently viewed receipt
        if (viewingReceipt?.sale.receiptNumber === receiptNum) {
          setViewReceipt(null);
        }
        fetchAllData();
      } else {
        alert(data.error || "Void failed");
      }
    } catch (e) {
      alert("Error contacting local database.");
    }
  };

  // Permanent Delete Transaction History (Owner Only)
  const handleDeleteInvoice = async (id: number, receiptNum: string) => {
    if (user?.role !== "owner") {
      alert("Permission Denied: Permanent deletion of invoice logs is restricted to Owner role.");
      return;
    }

    if (!confirm(`⚠️ WARNING: Delete the voided invoice #${receiptNum}? Its stock was already restored when it was voided. This cannot be undone.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/sales?id=${id}&performedBy=${user.username}&role=${user.role}`, {
        method: "DELETE"
      });

      const data = await res.json();
      if (res.ok) {
        alert(`Invoice #${receiptNum} deleted.`);
        // Close modal if deleting currently viewed receipt
        if (viewingReceipt?.sale.id === id) {
          setViewReceipt(null);
        }
        fetchAllData();
      } else {
        alert(data.error || "Delete failed");
      }
    } catch (e) {
      alert("Error contacting local server.");
    }
  };

  // Handle direct stock adjustment
  const handleStockAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRestockProduct) return;

    setRestockLoading(true);
    try {
      const multiplier = (restockType === "Damaged" || restockType === "Stock Out") ? -1 : 1;
      const adjustedQty = restockQty * multiplier;

      const res = await fetch("/api/products", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedRestockProduct.id,
          stockAdjustQty: adjustedQty,
          stockAdjustType: restockType,
          stockAdjustReason: restockReason,
          performedBy: user?.username || "owner",
          role: user?.role || "owner"
        })
      });

      if (res.ok) {
        alert("Stock successfully adjusted!");
        setSelectedRestockProduct(null);
        setRestockQty(10);
        setRestockReason("Regular supplier restocking");
        fetchAllData();
      } else {
        const data = await res.json();
        alert(data.error || "Failed to adjust stock");
      }
    } catch (err) {
      alert("Error contacting local server.");
    } finally {
      setRestockLoading(false);
    }
  };

  // Handle creation of single Product
  const handleCreateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProductFormError(null);

    if (!productForm.name || !productForm.sku || !productForm.barcode || !productForm.costPrice || !productForm.sellingPrice) {
      setProductFormError("All starred fields are required.");
      return;
    }

    if (parseFloat(productForm.sellingPrice) < parseFloat(productForm.costPrice)) {
      setProductFormError("Selling price cannot be lower than cost price (no profit margins possible).");
      return;
    }

    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...productForm,
          performedBy: user?.username || "owner",
          role: user?.role || "owner"
        })
      });

      const data = await res.json();
      if (res.ok) {
        alert(`Product "${productForm.name}" created successfully!`);
        setShowProductModal(false);
        // Reset form
        setProductForm({
          name: "", sku: "", barcode: "", categoryId: "", brand: "", supplierId: "", unit: "Piece",
          costPrice: "", sellingPrice: "", quantity: "0", minStockLevel: "5", description: ""
        });
        fetchAllData();
      } else {
        setProductFormError(data.error || "Failed to save product.");
      }
    } catch (err) {
      setProductFormError("Failed to reach local server.");
    }
  };

  // Delete product (Owner only)
  const handleDeleteProduct = async (id: number, name: string) => {
    if (user?.role !== "owner") {
      alert("Access Denied: Product deletion is restricted to system Owners!");
      return;
    }

    if (!confirm(`Are you sure you want to permanently delete "${name}"? This action CANNOT be undone and will void references.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/products?id=${id}&performedBy=${user.username}&role=${user.role}`, {
        method: "DELETE"
      });

      const data = await res.json();
      if (res.ok) {
        alert(data.message || "Product deleted.");
        fetchAllData();
      } else {
        alert(data.error || "Failed to delete.");
      }
    } catch (e) {
      alert("Error contacting local server.");
    }
  };

  // Create Category Form submit
  const handleCreateCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.name) return;

    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...catForm,
          performedBy: user?.username,
          role: user?.role
        })
      });

      if (res.ok) {
        alert(`Category "${catForm.name}" added successfully.`);
        setShowCatModal(false);
        setCatForm({ name: "", description: "" });
        fetchAllData();
      } else {
        const d = await res.json();
        alert(d.error || "Failed to create category");
      }
    } catch (e) {
      alert("Network error.");
    }
  };

  // Delete Category (Owner only)
  const handleDeleteCategory = async (id: number) => {
    if (user?.role !== "owner") {
      alert("Owner role required.");
      return;
    }
    if (!confirm("Are you sure you want to delete this category?")) return;

    try {
      const res = await fetch(`/api/categories?id=${id}&performedBy=${user.username}&role=${user.role}`, {
        method: "DELETE"
      });
      if (res.ok) {
        alert("Category deleted.");
        fetchAllData();
      } else {
        const d = await res.json();
        alert(d.error || "Failed.");
      }
    } catch (e) {
      alert("Network error.");
    }
  };

  // Create Customer Form submit
  const handleCreateCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custForm.name) return;

    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...custForm,
          outstandingBalance: custForm.outstandingBalance || "0.00",
          performedBy: user?.username,
          role: user?.role
        })
      });

      if (res.ok) {
        alert(`Customer "${custForm.name}" saved!`);
        setShowCustModal(false);
        setCustForm({ name: "", phone: "", address: "", outstandingBalance: "0" });
        fetchAllData();
      } else {
        const d = await res.json();
        alert(d.error || "Failed");
      }
    } catch (e) {
      alert("Network error.");
    }
  };

  // Create Supplier Form submit
  const handleCreateSupplierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supForm.name) return;

    try {
      const res = await fetch("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...supForm,
          performedBy: user?.username,
          role: user?.role
        })
      });

      if (res.ok) {
        alert(`Supplier "${supForm.name}" registered!`);
        setShowSupModal(false);
        setSupForm({ name: "", phone: "", email: "", address: "", productsSupplied: "" });
        fetchAllData();
      } else {
        const d = await res.json();
        alert(d.error || "Failed");
      }
    } catch (e) {
      alert("Network error.");
    }
  };

  // Resolve a column header to a known field using alias dictionary
  const resolveField = (header: string): string | null => {
    const normalized = header.toLowerCase().trim();
    for (const [field, aliases] of Object.entries(EXCEL_FIELD_ALIASES)) {
      if (aliases.includes(normalized)) return field;
    }
    // Fuzzy contains match as fallback
    for (const [field, aliases] of Object.entries(EXCEL_FIELD_ALIASES)) {
      if (aliases.some(a => normalized.includes(a) || a.includes(normalized))) return field;
    }
    return null;
  };

  // Shared mapper: takes an array of row objects (keyed by original header names) and returns mapped preview + validation errors
  const mapRowsToPreview = (rows: Record<string, any>[], originalHeaders: string[]) => {
    const itemsList: any[] = [];
    const errorsList: string[] = [];
    const mapped: Array<{ field: string; matched: string | null }> = [];

    // Compute which original header mapped to which known field
    const fieldToHeader: Record<string, string> = {};
    originalHeaders.forEach(h => {
      const field = resolveField(h);
      if (field && !fieldToHeader[field]) fieldToHeader[field] = h;
    });

    Object.keys(EXCEL_FIELD_ALIASES).forEach(field => {
      mapped.push({ field, matched: fieldToHeader[field] || null });
    });

    if (!fieldToHeader.name) {
      errorsList.push("Could not detect a 'Product Name' / 'Name' / 'Item' column. Please include one of these header names in your spreadsheet.");
      return { items: [], errors: errorsList, mapped };
    }

    rows.forEach((obj, idx) => {
      const rowNum = idx + 2; // 1-based + header row
      // Skip completely empty rows
      const hasAnyValue = Object.values(obj).some(v => v !== null && v !== undefined && String(v).trim() !== "");
      if (!hasAnyValue) return;

      // Resolve fields via alias-aware lookup
      const getValue = (field: string): string => {
        const h = fieldToHeader[field];
        if (!h) return "";
        const v = obj[h];
        return v === null || v === undefined ? "" : String(v).trim();
      };

      const name = getValue("name");
      const category = getValue("category") || "General Merchandise";
      const costPriceRaw = getValue("costPrice");
      const sellingPriceRaw = getValue("sellingPrice");
      const quantityRaw = getValue("quantity");
      const barcode = getValue("barcode");
      const sku = getValue("sku");
      const supplier = getValue("supplier");
      const brand = getValue("brand");
      const unit = getValue("unit") || "Piece";
      const minStockRaw = getValue("minStockLevel");

      const costPrice = parseFloat(costPriceRaw.replace(/,/g, "")) || 0;
      const sellingPrice = parseFloat(sellingPriceRaw.replace(/,/g, "")) || 0;
      const quantity = parseInt(quantityRaw.replace(/,/g, ""), 10);
      const minStockLevel = parseInt(minStockRaw.replace(/,/g, ""), 10);

      if (!name) {
        errorsList.push(`Row ${rowNum}: 'Product Name' field could not be resolved.`);
        return;
      }
      if (isNaN(costPrice) || costPrice <= 0) {
        errorsList.push(`Row ${rowNum} (${name}): Cost Price is missing or invalid.`);
      }
      if (isNaN(sellingPrice) || sellingPrice <= 0) {
        errorsList.push(`Row ${rowNum} (${name}): Selling Price is missing or invalid.`);
      }
      if (sellingPrice > 0 && costPrice > 0 && sellingPrice < costPrice) {
        errorsList.push(`Row ${rowNum} (${name}): Warning - Selling Price (${sellingPrice}) is below Cost Price (${costPrice}).`);
      }

      itemsList.push({
        name,
        category,
        costPrice,
        sellingPrice,
        quantity: isNaN(quantity) ? 0 : quantity,
        minStockLevel: isNaN(minStockLevel) ? 5 : minStockLevel,
        brand: brand || "",
        barcode: barcode || `BCODE-${Math.floor(100000 + Math.random() * 900000)}`,
        sku: sku || `SKU-${name.substring(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
        supplier,
        unit
      });
    });

    return { items: itemsList, errors: errorsList, mapped };
  };

  // Excel Paste Parser (legacy clipboard flow, now shares mapper)
  const handleExcelPasteParse = () => {
    setExcelErrors([]);
    setExcelPreview([]);
    setExcelFileName("");
    setExcelDetectedHeaders([]);
    setExcelMappedHeaders([]);

    if (!excelPasteText.trim()) {
      setExcelErrors(["Clipboard content is empty. Paste data first."]);
      return;
    }

    const rows = excelPasteText.trim().split("\n");
    if (rows.length < 2) {
      setExcelErrors(["Insufficient data. Ensure you copy the header row and at least one item."]);
      return;
    }

    const headers = rows[0].split(/[\t,]/).map(h => h.trim().replace(/^["']|["']$/g, ""));
    const objects: Record<string, any>[] = [];
    for (let i = 1; i < rows.length; i++) {
      const cells = rows[i].split(/[\t,]/).map(v => v.trim().replace(/^["']|["']$/g, ""));
      if (cells.length === 1 && cells[0] === "") continue;
      const obj: Record<string, any> = {};
      headers.forEach((h, idx) => { obj[h] = cells[idx] || ""; });
      objects.push(obj);
    }

    const { items, errors, mapped } = mapRowsToPreview(objects, headers);
    setExcelDetectedHeaders(headers);
    setExcelMappedHeaders(mapped);
    setExcelErrors(errors);
    setExcelPreview(items);
  };

  // Excel File Upload Parser (primary flow)
  const handleExcelFile = (file: File) => {
    setExcelErrors([]);
    setExcelPreview([]);
    setExcelParsing(true);
    setExcelFileName(file.name);
    setExcelPasteText("");

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array", cellDates: true });
        const firstSheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[firstSheetName];
        // Read as JSON so we get an object per row, keyed by header names
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "", raw: false });

        if (!rows || rows.length === 0) {
          setExcelErrors(["The uploaded file appears to be empty. Check that your spreadsheet has a header row and data rows."]);
          setExcelParsing(false);
          return;
        }

        const originalHeaders = Object.keys(rows[0]);
        setExcelDetectedHeaders(originalHeaders);

        const { items, errors, mapped } = mapRowsToPreview(rows, originalHeaders);
        setExcelMappedHeaders(mapped);
        setExcelErrors(errors);
        setExcelPreview(items);
      } catch (err: any) {
        setExcelErrors([`Failed to parse file: ${err.message || "Unknown error"}`]);
      } finally {
        setExcelParsing(false);
      }
    };
    reader.onerror = () => {
      setExcelErrors(["Could not read file from disk. Try again with a valid .xlsx / .xls / .csv file."]);
      setExcelParsing(false);
    };
    reader.readAsArrayBuffer(file);
  };

  const handleExcelDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setExcelDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleExcelFile(file);
  };

  const handleExcelDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setExcelDragOver(true);
  };

  const handleExcelDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setExcelDragOver(false);
  };

  const handleExcelFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleExcelFile(file);
    // Reset input so same file can be re-selected
    if (excelFileInputRef.current) excelFileInputRef.current.value = "";
  };

  const resetExcelState = () => {
    setExcelPasteText("");
    setExcelPreview([]);
    setExcelErrors([]);
    setExcelFileName("");
    setExcelDetectedHeaders([]);
    setExcelMappedHeaders([]);
  };

  const handleExcelImportSubmit = async () => {
    if (excelPreview.length === 0) return;
    setExcelImporting(true);

    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bulkImport: true,
          items: excelPreview,
          performedBy: user?.username || "owner",
          role: user?.role || "owner"
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        alert(`Successfully imported/updated ${data.importedCount} products in database!`);
        resetExcelState();
        setActiveTab("products");
        fetchAllData();
      } else {
        alert(`Import encountered errors or failed: ${data.errors?.join(", ") || "Unknown issue"}`);
      }
    } catch (e) {
      alert("Error uploading bulk catalog data.");
    } finally {
      setExcelImporting(false);
    }
  };

  const loadSampleExcelTemplate = () => {
    const template = `Product Name\tCategory\tCost Price\tSelling Price\tQuantity\tBarcode\tSKU\tSupplier\tBrand\tUnit
Dangote 42.5 Cement\tBuilding Materials\t5000\t5800\t250\t5012345678901\tCEM-D42\tDangote Cement Distributors\tDangote\tBag
Louis Champion Moto 150cc\tMotorcycles & Parts\t580000\t710000\t5\t5012345678955\tMOT-HJ150\tLouis Moto Assembly Hub\tHaojin\tSet
Samsung Curved QLED 65"\tElectronics & Solar\t320000\t410000\t8\t5012345678906\tELC-SM65\tGlobal Tech Electronics\tSamsung\tPiece
Deformed Steel Iron Bar 10mm\tBuilding Materials\t3100\t3950\t180\t5012345678913\tROD-10M\tSino Steel & Rods Import Ltd\tSino Steel\tPiece
General Purpose Multimeter\tGeneral Merchandise\t4500\t7500\t30\t5012345678999\tGEN-MUL\tGlobal Tech Electronics\tRoyal\tPiece`;
    setExcelPasteText(template);
    setExcelFileName("");
    setExcelParsing(true);
    setTimeout(() => {
      const headers = template.trim().split("\n")[0].split("\t");
      const rows = template.trim().split("\n").slice(1).map(r => {
        const cells = r.split("\t");
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => { obj[h] = cells[i] || ""; });
        return obj;
      });
      const { items, errors, mapped } = mapRowsToPreview(rows, headers);
      setExcelDetectedHeaders(headers);
      setExcelMappedHeaders(mapped);
      setExcelPreview(items);
      setExcelErrors(errors);
      setExcelParsing(false);
    }, 80);
  };

  // Filter lists based on Search input
  const filteredProductsList = useMemo(() => {
    return products.filter(p => {
      const query = globalFilter.toLowerCase();
      return (
        p.name.toLowerCase().includes(query) ||
        p.sku.toLowerCase().includes(query) ||
        p.barcode.includes(query) ||
        (p.brand && p.brand.toLowerCase().includes(query))
      );
    });
  }, [products, globalFilter]);

  const filteredSalesList = useMemo(() => {
    return sales.filter(s => {
      const query = globalFilter.toLowerCase();
      return (
        s.receiptNumber.toLowerCase().includes(query) ||
        s.cashierName.toLowerCase().includes(query) ||
        s.customerName.toLowerCase().includes(query) ||
        s.paymentMethod.toLowerCase().includes(query)
      );
    });
  }, [sales, globalFilter]);

  const filteredCustomersList = useMemo(() => {
    return customers.filter(c => {
      const query = globalFilter.toLowerCase();
      return (
        c.name.toLowerCase().includes(query) ||
        (c.phone && c.phone.includes(query)) ||
        (c.address && c.address.toLowerCase().includes(query))
      );
    });
  }, [customers, globalFilter]);

  const filteredSuppliersList = useMemo(() => {
    return suppliers.filter(s => {
      const query = globalFilter.toLowerCase();
      return (
        s.name.toLowerCase().includes(query) ||
        (s.phone && s.phone.includes(query)) ||
        (s.productsSupplied && s.productsSupplied.toLowerCase().includes(query))
      );
    });
  }, [suppliers, globalFilter]);

  // Real backup: the server exports EVERY table (users, products, sales with line items, logs...)
  const handleBackupDatabase = async () => {
    try {
      const res = await fetch("/api/backup");
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        alert(e.error || "Backup failed.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `louis-electronics-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const when = new Date().toLocaleString();
      setLastBackupDate(when);
      setBackupNotice(false);
      try { localStorage.setItem("louis_last_backup", when); } catch {}
    } catch {
      alert("Could not reach the server to create the backup.");
    }
  };

  // Real restore: replaces ALL data with the contents of the file (all-or-nothing on the server)
  const handleRestoreDatabase = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed.format !== "louis-electronics-backup") {
          alert("This is not a backup file from this system. (Files from the old version cannot be restored.)");
          return;
        }
        const n = parsed.data || {};
        const summary = `${(n.products || []).length} products, ${(n.sales || []).length} sales, ${(n.customers || []).length} customers`;
        if (!confirm(`Restore the backup from ${new Date(parsed.createdAt).toLocaleString()}?\n\nIt contains ${summary}.\n\nThis REPLACES everything currently in the system and cannot be undone. Download a fresh backup first if you are unsure.`)) return;
        const res = await fetch("/api/backup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed),
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || "Restore failed.");
          return;
        }
        alert("Backup restored successfully. The page will now reload.");
        window.location.reload();
      } catch {
        alert("That file could not be read. Make sure it is a backup JSON exported from this system.");
      } finally {
        input.value = "";
      }
    };
    reader.readAsText(file, "UTF-8");
  };

  // Start fresh: erase products, sales, customers, suppliers, categories and logs (keeps staff accounts)
  const handleEraseBusinessData = async () => {
    const typed = window.prompt(
      "This permanently erases ALL products, sales, customers, suppliers, categories and logs. Staff accounts are kept.\n\nDownload a backup first!\n\nType ERASE to confirm:"
    );
    if (typed !== "ERASE") return;
    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "erase", confirm: "ERASE" }),
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message || "All business data erased.");
        fetchAllData();
      } else {
        alert(data.error || "Erase failed.");
      }
    } catch {
      alert("Could not reach the server.");
    }
  };

  // CSS Color constants based on branding logo guidelines: Deep Blue, Silver, White, Light Gray
  const brandDarkBlue = "bg-[color:var(--brand-dark)]"; // Deep Blue
  const brandLightBlue = "bg-[color:var(--brand)]"; // Indigo-Navy
  const brandAccent = "text-[color:var(--accent)]"; // Silver gray
  const darkThemeBg = "bg-[#0b132b]"; // Midnight

  return (
    <div className={`min-h-screen font-sans transition-colors duration-200 ${darkMode ? "bg-[color:var(--page-dark)] text-[color:var(--ink-dark)]" : "bg-[color:var(--page)] text-[color:var(--ink)]"}`}>
      
      {/* Simulation Toaster Alert */}
      <div id="barcode-alert-toast" className="fixed top-4 right-4 z-50 bg-green-600 text-white px-4 py-3 rounded-lg shadow-xl flex items-center space-x-2 transition-all hidden animate-bounce">
        <CheckCircle className="w-5 h-5" />
        <span className="font-medium text-sm">Product Scanned & Added to POS Cart!</span>
      </div>

      {/* LOGIN PORTAL */}
      {!user ? (
        <div className="relative min-h-screen w-full overflow-hidden le-ambient">
          {/* Ambient layers */}
          <div className="absolute inset-0 le-ambient-grid opacity-60 pointer-events-none" aria-hidden="true" />
          <div className="le-glow-a" style={{ left: "-120px", bottom: "-140px" }} aria-hidden="true" />
          <div className="le-glow-b" style={{ right: "-160px", top: "-180px" }} aria-hidden="true" />
          {/* Ghosted monogram */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute -right-10 -bottom-16 text-white/[0.04] font-display italic font-black leading-none"
            style={{ fontSize: "34rem" }}
          >
            LE
          </div>

          {/* Top status strip */}
          <div className="relative z-10 flex items-center justify-between px-5 sm:px-8 py-3 text-[10px] text-white/80">
            <div className="flex items-center gap-2 font-mono tracking-widest uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse-ring" />
              <span>System Online</span>
              <span className="text-white/30">·</span>
              <span className="hidden sm:inline">Offline-First · Local Postgres</span>
            </div>
            <div className="flex items-center gap-2 font-mono tracking-widest uppercase">
              <MapPin className="w-3 h-3 text-[#FFC107]" />
              <span className="hidden sm:inline">{biz.locationLabel}</span>
              <span className="text-white/30">·</span>
              <LiveClock className="tabular-nums text-white" />
              <span className="text-white/50">WAT</span>
            </div>
          </div>

          {/* Centered card */}
          <div className="relative z-10 flex items-center justify-center px-4 sm:px-6 py-6 sm:py-10 min-h-[calc(100vh-52px)]">
            <div className="w-full max-w-5xl grid lg:grid-cols-5 rounded-3xl overflow-hidden shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)] ring-1 ring-white/10 bg-white/5 backdrop-blur-sm animate-fade-rise">

              {/* ============ SHOWCASE (left / top on mobile) ============ */}
              <div className="order-2 lg:order-1 lg:col-span-3 relative p-6 sm:p-10 flex flex-col justify-between text-white overflow-hidden">
                {/* inner soft vignette */}
                <div className="absolute inset-0 bg-gradient-to-br from-white/5 via-transparent to-[#FFC107]/10 pointer-events-none" aria-hidden="true" />

                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-[color:var(--surface)] p-1 shadow-lg ring-1 ring-[#FFC107]/40">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={bizLogo} alt="" className="w-full h-full object-contain" draggable={false} />
                    </div>
                    <div className="leading-tight">
                      <p className="font-display font-black italic text-lg tracking-tight">{bizName.first.toUpperCase()}</p>
                      {bizName.rest && <p className="text-[10px] font-black uppercase tracking-[0.28em] text-[#FFC107]">{bizName.rest}</p>}
                    </div>
                  </div>
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest bg-white/10 px-2.5 py-1 rounded-full border border-white/15">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> v1.2
                  </span>
                </div>

                <div className="relative mt-8 sm:mt-10 flex flex-col items-center text-center">
                  <div className="w-44 h-44 sm:w-52 sm:h-52 animate-breathe">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={bizLogo}
                      alt={`${biz.businessName} — ${biz.tagline}`}
                      className="w-full h-full object-contain select-none pointer-events-none"
                      draggable={false}
                    />
                  </div>

                  <div className="mt-4 flex items-center gap-3">
                    <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#FFC107]" />
                    <p className="font-display font-black uppercase tracking-[0.28em] text-[#FFC107] text-[11px] sm:text-xs">
                      {biz.tagline}
                    </p>
                    <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#FFC107]" />
                  </div>

                  <p className="mt-3 text-sm sm:text-base text-white/80 max-w-md">
                    Smart Point of Sale, Inventory & Business Management{bizProducts.length ? ` — engineered for ${naturalJoin(bizProducts.map((p) => p.toLowerCase()))}.` : "."}
                  </p>
                </div>

                {/* Feature trio */}
                <div className="relative mt-8 grid grid-cols-3 gap-3">
                  {[
                    { icon: WifiOff,     label: "Offline First",  note: "Zero internet required" },
                    { icon: Boxes,       label: "Live Stock",     note: "Real-time inventory"    },
                    { icon: ShieldCheck, label: "Role Secured",   note: "Owner · Cashier roles"  },
                  ].map((f, i) => (
                    <div key={i} className="group p-3 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-[#FFC107]/40 transition-all duration-200">
                      <f.icon className="w-4 h-4 text-[#FFC107] group-hover:scale-110 transition-transform" />
                      <p className="mt-2 text-[11px] font-black uppercase tracking-wider text-white">{f.label}</p>
                      <p className="text-[10px] text-white/55 leading-tight mt-0.5">{f.note}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* ============ FORM PANEL (right / bottom on mobile) ============ */}
              <div className="order-1 lg:order-2 lg:col-span-2 bg-[color:var(--surface)] text-slate-900 p-6 sm:p-9 flex flex-col">

                {/* Phones/tablets: the sign-in form comes first, so show who we are in one compact line */}
                <div className="lg:hidden flex items-center gap-3 mb-5">
                  <div className="w-12 h-12 rounded-xl bg-white ring-1 ring-[color:var(--line-3)] p-1 flex items-center justify-center flex-shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bizLogo} alt="" className="w-full h-full object-contain" draggable={false} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display font-black italic text-base leading-tight text-[color:var(--brand-dark)] truncate">{biz.businessName}</p>
                    {biz.tagline && <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">{biz.tagline}</p>}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[color:var(--brand)]">{needsSetup ? "First-time setup" : "Sign In"}</p>
                  <h2 className="mt-2 font-display font-black text-3xl sm:text-4xl tracking-tight text-[color:var(--brand-dark)] leading-[1.05]">
                    {needsSetup ? "Create the owner account." : "Welcome back."}
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-500">
                    {needsSetup ? "This is the first run. Choose a username and a strong password for the shop owner." : "Enter your credentials to access the POS terminal."}
                  </p>
                </div>

                {loginError && (
                  <div className="mt-5 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-start gap-2 animate-fade-in">
                    <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{loginError}</span>
                  </div>
                )}

                {(loading || !authChecked) && (
                  <div className="mt-5 p-3 bg-blue-50 border border-blue-200 text-blue-800 text-xs rounded-xl flex items-start gap-2">
                    <Loader2 className="w-4 h-4 flex-shrink-0 mt-0.5 animate-spin" />
                    <div className="flex-1">
                      <p className="font-bold">Preparing POS…</p>
                      <p className="text-[11px] text-blue-700/80">Loading your shop data…</p>
                      <div className="mt-2 h-1 rounded-full bg-blue-100 overflow-hidden">
                        <div className="h-full w-1/2 le-shimmer rounded-full bg-blue-400" />
                      </div>
                    </div>
                  </div>
                )}

                <form onSubmit={handleLogin} className="mt-6 space-y-4 flex-1 flex flex-col">
                  {/* Username */}
                  <div>
                    <label htmlFor="le-username" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Username
                    </label>
                    <div className="relative group">
                      <UserRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[color:var(--brand)] transition-colors" />
                      <input
                        id="le-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoFocus
                        required
                        disabled={authLoading || loading || !authChecked}
                        placeholder={needsSetup ? "choose a username" : "your username"}
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[color:var(--line-3)] bg-slate-50/60 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:bg-white focus:border-[color:var(--brand)] focus:ring-4 focus:ring-[color:color-mix(in_srgb,var(--brand)_15%,transparent)] transition-all disabled:opacity-60"
                      />
                    </div>
                  </div>

                  {/* Password */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="le-password" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Password
                      </label>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowPassword(v => !v)}
                        className="text-[10px] font-bold text-[color:var(--brand)] hover:text-[color:var(--brand-dark)] uppercase tracking-wider transition-colors"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                    <div className="relative group">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[color:var(--brand)] transition-colors" />
                      <input
                        id="le-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={needsSetup ? "new-password" : "current-password"}
                        required
                        disabled={authLoading || loading || !authChecked}
                        placeholder="••••••••"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-[color:var(--line-3)] bg-slate-50/60 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:bg-white focus:border-[color:var(--brand)] focus:ring-4 focus:ring-[color:color-mix(in_srgb,var(--brand)_15%,transparent)] transition-all disabled:opacity-60"
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowPassword(v => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-[color:var(--brand)] hover:bg-slate-100 transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {needsSetup && (
                    <div>
                      <label htmlFor="le-password2" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Repeat password
                      </label>
                      <input
                        id="le-password2"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        placeholder="••••••••"
                        value={setupConfirm}
                        onChange={(e) => setSetupConfirm(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-[color:var(--line-3)] bg-slate-50/60 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:bg-white focus:border-[color:var(--brand)] focus:ring-4 focus:ring-[color:color-mix(in_srgb,var(--brand)_15%,transparent)] transition-all"
                      />
                    </div>
                  )}

                  {/* Submit */}
                  <button
                    type="submit"
                    disabled={authLoading || loading || !authChecked}
                    className="mt-1 w-full py-3 rounded-xl bg-[color:var(--brand-dark)] hover:bg-[color:var(--brand)] active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-[color:color-mix(in_srgb,var(--brand-dark)_25%,transparent)] hover:shadow-xl hover:shadow-[color:color-mix(in_srgb,var(--brand)_30%,transparent)] transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed group"
                  >
                    {authLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{needsSetup ? "Creating…" : "Signing in…"}</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-4 h-4" />
                        <span>{needsSetup ? "Create owner account" : "Secure Sign In"}</span>
                        <ArrowRight className="w-4 h-4 -mr-1 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                      </>
                    )}
                  </button>

                </form>

                <div className="mt-6 pt-4 border-t border-[color:var(--line-1)] flex items-center justify-between text-[10px] text-slate-500">
                  <span className="flex items-center gap-1.5 font-mono uppercase tracking-wider">
                    <DatabaseIcon className="w-3 h-3" /> Encrypted · Local DB
                  </span>
                  <span className="flex items-center gap-1.5 font-mono uppercase tracking-wider">
                    <Zap className="w-3 h-3 text-[#FFC107]" /> {loading || !authChecked ? "Booting…" : "Ready"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom category ticker */}
          <div className="relative z-10 border-t border-white/10 bg-black/20 backdrop-blur-sm overflow-hidden">
            <div className="le-ticker-track py-2.5 text-[11px] font-display font-black uppercase tracking-[0.3em] text-white/70">
              {Array.from({ length: 2 }).map((_, k) => (
                <span key={k} className="flex items-center">
                  {(bizProducts.length ? bizProducts : [biz.businessName]).map((c, i) => (
                    <span key={`${k}-${i}`} className="flex items-center">
                      <span className="px-6">{c}</span>
                      <span className="text-[#FFC107]">◆</span>
                    </span>
                  ))}
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : (
        
        // SYSTEM WORKSPACE PANEL
        <div className="flex flex-col min-h-screen">
          
          {/* TOP MASTER BAR */}
          <header className="bg-[color:var(--brand-dark)] text-white shadow-md border-b border-[color:var(--brand)]">
            <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              
              {/* Logo / Branch */}
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 md:flex-none">
                <button
                  type="button"
                  onClick={() => setNavOpen(true)}
                  aria-label="Open menu"
                  aria-expanded={navOpen}
                  className="lg:hidden flex-shrink-0 p-2 -ml-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <MenuIcon className="w-5 h-5" />
                </button>
                <div className="w-10 h-10 sm:w-11 sm:h-11 flex-shrink-0 bg-[color:var(--surface)] rounded-lg flex items-center justify-center shadow-md p-0.5 overflow-hidden ring-1 ring-[#FFC107]/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={bizLogo}
                    alt={biz.businessName}
                    className="w-full h-full object-contain select-none pointer-events-none"
                    draggable={false}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <h1 className="text-sm sm:text-base font-extrabold tracking-tight truncate">{biz.businessName}</h1>
                    <span className="hidden sm:inline text-[10px] bg-[#FFC107]/20 text-[#FFC107] font-mono uppercase px-1.5 py-0.5 rounded border border-[#FFC107]/40">
                      V1.2
                    </span>
                  </div>
                  <p className="hidden sm:flex text-[11px] text-slate-300 items-center truncate">
                    <span className="w-2 h-2 rounded-full bg-green-500 inline-block mr-1 flex-shrink-0"></span>
                    <span className="truncate">{bizAddr[0] || biz.locationLabel} • Offline First Terminal</span>
                  </p>
                </div>
              </div>

              {/* Middle Global Search / Action Bar */}
              <div className="order-last basis-full md:order-none md:basis-auto md:flex-1 md:max-w-md md:mx-4">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-300" />
                  <input
                    type="text"
                    placeholder={`Global search products, categories, suppliers, transactions...`}
                    value={globalFilter}
                    onChange={(e) => setGlobalFilter(e.target.value)}
                    className="w-full bg-slate-800/60 hover:bg-slate-800/80 focus:bg-slate-900 focus:outline-none border border-slate-700 focus:border-[color:var(--accent)] text-xs text-white rounded-lg pl-9 pr-8 py-2 transition-all placeholder:text-slate-400"
                  />
                  {globalFilter && (
                    <button
                      onClick={() => setGlobalFilter("")}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* User Identity widget */}
              <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
                
                {/* Colour theme switcher */}
                <select
                  value={theme}
                  onChange={(e) => changeTheme(e.target.value)}
                  title="Colour theme"
                  className="hidden lg:block bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold rounded-lg px-2 py-1.5 border border-white/10 outline-none cursor-pointer"
                >
                  <option value="uba" className="text-slate-900">UBA Navy &amp; Amber</option>
                  <option value="pro" className="text-slate-900">Pro Blue (navy sidebar)</option>
                  <option value="ledger" className="text-slate-900">Ledger (cream and green)</option>
                  <option value="classic" className="text-slate-900">Classic Navy</option>
                  <option value="ocean" className="text-slate-900">Ocean Teal</option>
                  <option value="sunset" className="text-slate-900">Sunset Amber</option>
                  <option value="royal" className="text-slate-900">Royal Purple</option>
                  <option value="graphite" className="text-slate-900">Graphite</option>
                </select>

                {/* Dark mode switcher */}
                <button
                  onClick={() => setDarkMode(!darkMode)}
                  className="p-1.5 hover:bg-white/10 rounded-lg text-slate-300 hover:text-white transition"
                  title="Toggle Light/Dark Theme"
                >
                  {darkMode ? <Sun className="w-4 h-4 text-yellow-300" /> : <Moon className="w-4 h-4 text-slate-300" />}
                </button>

                <div className="hidden sm:block text-right">
                  <div className="text-xs font-bold flex items-center justify-end space-x-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    <span className="capitalize">{user.username}</span>
                  </div>
                  <div className="text-[10px] text-slate-300 flex items-center justify-end space-x-1 font-semibold uppercase">
                    <span className={`px-1.5 rounded ${user.role === "owner" ? "bg-rose-600/60" : "bg-teal-600/60"}`}>
                      {user.role}
                    </span>
                  </div>
                </div>

                <div className="w-9 h-9 rounded-full bg-[color:var(--brand)] border border-[color:var(--accent)] text-white font-extrabold flex items-center justify-center uppercase text-sm">
                  {user.username.slice(0, 2)}
                </div>

                <button
                  onClick={() => setShowPwModal(true)}
                  className="hidden lg:inline-flex px-2.5 py-2 bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white rounded-lg transition text-[11px] font-bold cursor-pointer"
                  title="Change my password"
                >
                  Password
                </button>

                <button
                  onClick={handleLogout}
                  className="p-2 bg-white/10 hover:bg-rose-600 text-slate-300 hover:text-white rounded-lg transition"
                  title="Sign Out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

            </div>
          </header>

          {/* SYSTEM CHASSIS WRAPPER */}
          <div className="flex-1 flex flex-col lg:flex-row">
            
            {/* LEFT SIDEBAR NAVIGATION */}
            {/* Dark backdrop behind the menu on phones and tablets */}
            {navOpen && <div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[1px] lg:hidden" onClick={() => setNavOpen(false)} aria-hidden="true" />}

            <aside className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] overflow-y-auto overscroll-contain transition-[transform,visibility] duration-200 ease-out ${navOpen ? "translate-x-0 visible" : "-translate-x-full invisible"} lg:static lg:z-auto lg:w-64 lg:max-w-none lg:translate-x-0 lg:visible lg:overflow-visible flex-shrink-0 border-r ${darkMode ? "bg-slate-900 border-slate-800" : "bg-[color:var(--sidebar)] text-[color:var(--sidebar-ink)] border-[color:var(--line-2)]"}`}>
              <div className="p-4 space-y-4 relative">
                <button
                  type="button"
                  onClick={() => setNavOpen(false)}
                  aria-label="Close menu"
                  className="lg:hidden absolute top-1 right-1 z-10 p-1.5 rounded-lg bg-black/30 hover:bg-black/50 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>

                {/* Sidebar brand badge */}
                <div className="flex items-center gap-2.5 p-2 pr-10 lg:pr-2 rounded-xl bg-[color:var(--surface-2)] dark:bg-slate-800/40 border border-[color:var(--line-2)] dark:border-slate-800">
                  <div className="w-10 h-10 bg-[color:var(--surface)] rounded-lg ring-1 ring-[#FFC107]/30 p-0.5 flex items-center justify-center flex-shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bizLogo} alt={biz.businessName} className="w-full h-full object-contain" draggable={false} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[color:var(--brand-dark)] dark:text-white leading-tight truncate">{biz.businessName}</p>
                    <p className="text-[9px] text-[#FFC107] font-bold uppercase tracking-wider leading-tight truncate">{biz.tagline}</p>
                  </div>
                </div>
                
                {/* Role indicator banner */}
                <div className={`p-3 rounded-lg border text-xs ${user.role === "owner" ? "bg-rose-50/10 border-rose-200/20 text-rose-500" : "bg-emerald-50/10 border-emerald-200/20 text-emerald-500"}`}>
                  <p className="font-bold flex items-center space-x-1">
                    <span>👑</span>
                    <span className="uppercase">Role: {user.role} Mode</span>
                  </p>
                  <p className="text-[10px] text-slate-400 mt-1">
                    {user.role === "owner" 
                      ? "Full access to inventory, pricing, reports, backups & system controls."
                      : "Checkout & customer registration only. Inventory, pricing and admin modules locked."}
                  </p>
                </div>

                <nav className="space-y-1">
                  
                  {/* Dashboard - Owner Only */}
                  {user?.role === "owner" && (
                    <button
                      onClick={() => selectTab("dashboard")}
                      className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                        activeTab === "dashboard"
                          ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                          : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                      }`}
                    >
                      <BarChart3 className="w-4 h-4" />
                      <span>📊 Dashboard & Analytics</span>
                    </button>
                  )}

                  {/* POS Fast Sell Terminal - Both Owner & Cashier */}
                  <button
                    onClick={() => selectTab("pos")}
                    className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                      activeTab === "pos"
                        ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                        : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                    }`}
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>🛒 Fast Sell POS Terminal</span>
                  </button>

                  {/* Product Catalog - Owner Only */}
                  {user?.role === "owner" && (
                    <button
                      onClick={() => selectTab("products")}
                      className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                        activeTab === "products"
                          ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                          : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                      }`}
                    >
                      <Package className="w-4 h-4" />
                      <span>📦 Product Inventory</span>
                    </button>
                  )}

                  {/* Categories - Owner Only */}
                  {user?.role === "owner" && (
                    <button
                      onClick={() => selectTab("categories")}
                      className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                        activeTab === "categories"
                          ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                          : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                      }`}
                    >
                      <FolderTree className="w-4 h-4" />
                      <span>📂 Categories</span>
                    </button>
                  )}

                  {/* Customer Registry - Both Owner & Cashier */}
                  <button
                    onClick={() => selectTab("customers")}
                    className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                      activeTab === "customers"
                        ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                        : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span>👥 Customer Register</span>
                  </button>

                  {/* Supplier Management - Owner Only */}
                  {user?.role === "owner" && (
                    <button
                      onClick={() => selectTab("suppliers")}
                      className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                        activeTab === "suppliers"
                          ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                          : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                      }`}
                    >
                      <Truck className="w-4 h-4" />
                      <span>🚚 Supplier Management</span>
                    </button>
                  )}

                  {/* Sales Invoices Chronology - Owner Only */}
                  {user?.role === "owner" && (
                    <button
                      onClick={() => selectTab("history")}
                      className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                        activeTab === "history"
                          ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                          : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                      }`}
                    >
                      <History className="w-4 h-4" />
                      <span>📋 Sales & Audit Chronology</span>
                    </button>
                  )}

                  {/* Excel Import - Owner Only */}
                  {user?.role === "owner" && (
                    <button
                      onClick={() => selectTab("excel")}
                      className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                        activeTab === "excel"
                          ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                          : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                      }`}
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>📥 Paste Excel Import</span>
                    </button>
                  )}

                  {/* Backup and Settings - Owner Only */}
                  {user?.role === "owner" && (
                    <button
                      onClick={() => selectTab("backup")}
                      className={`w-full flex items-center space-x-3 px-3 py-2 text-xs font-semibold rounded-lg transition ${
                        activeTab === "backup"
                          ? "bg-[color:var(--nav-active,var(--brand))] text-[color:var(--nav-active-ink,#ffffff)] shadow-md nav-active"
                          : "hover:bg-[color:var(--nav-hover)] hover:text-[color:var(--nav-hover-ink)]"
                      }`}
                    >
                      <Database className="w-4 h-4" />
                      <span>💾 Backup & System Controls</span>
                    </button>
                  )}

                </nav>

                {/* Account tools (the top bar hides these on small screens) */}
                <div className="lg:hidden pt-3 border-t border-white/10 space-y-2.5">
                  <p className="text-[10px] uppercase tracking-wider font-bold text-slate-300">
                    Signed in as <span className="capitalize">{user.username}</span> · {user.role}
                  </p>
                  <select
                    value={theme}
                    onChange={(e) => changeTheme(e.target.value)}
                    aria-label="Colour theme"
                    className="w-full bg-white/10 text-white text-xs font-bold rounded-lg px-2 py-2 border border-white/10 outline-none"
                  >
                    <option value="uba" className="text-slate-900">UBA Navy &amp; Amber</option>
                    <option value="pro" className="text-slate-900">Pro Blue (navy sidebar)</option>
                    <option value="ledger" className="text-slate-900">Ledger (cream and green)</option>
                    <option value="classic" className="text-slate-900">Classic Navy</option>
                    <option value="ocean" className="text-slate-900">Ocean Teal</option>
                    <option value="sunset" className="text-slate-900">Sunset Amber</option>
                    <option value="royal" className="text-slate-900">Royal Purple</option>
                    <option value="graphite" className="text-slate-900">Graphite</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => { setNavOpen(false); setShowPwModal(true); }}
                      className="py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Change password
                    </button>
                    <button
                      onClick={() => { setNavOpen(false); handleLogout(); }}
                      className="py-2 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Sign out
                    </button>
                  </div>
                </div>

                {/* Backups alerts banner */}
                {backupNotice && (
                  <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-lg text-xs space-y-2 mt-4 text-slate-400">
                    <p className="font-semibold text-blue-400 flex items-center space-x-1">
                      <Database className="w-3.5 h-3.5" />
                      <span>Backup Recommended</span>
                    </p>
                    <p className="text-[10px]">No local storage backup files have been generated yet today.</p>
                    <button
                      onClick={handleBackupDatabase}
                      className="w-full text-center py-1 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-[10px] font-bold rounded transition"
                    >
                      Backup Database Now
                    </button>
                  </div>
                )}

              </div>
            </aside>

            {/* MAIN CONTENT DISPLAY AREA */}
            <main className={`flex-1 min-w-0 p-3 sm:p-4 md:p-6 overflow-x-clip max-w-7xl mx-auto w-full space-y-4 sm:space-y-6 ${activeTab === "pos" && posCart.length > 0 ? "pb-24 md:pb-6" : ""}`}>
              <ChangePasswordModal open={showPwModal} onClose={() => { setShowPwModal(false); setMustChangePassword(false); }} />
              {dataError && (
                <div className="mb-4 p-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-800 text-xs flex items-center justify-between gap-3">
                  <span className="font-semibold">⚠️ {dataError} Check that PostgreSQL is running, then retry.</span>
                  <button onClick={() => fetchAllData()} disabled={loading} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-60">
                    {loading ? "Retrying…" : "Retry"}
                  </button>
                </div>
              )}
              {mustChangePassword && (
                <div className="mb-4 p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs flex items-center justify-between gap-3">
                  <span className="font-semibold">⚠️ Your account still uses a password from the old demo version. Please choose a new one now.</span>
                  <button onClick={() => setShowPwModal(true)} className="px-3 py-1.5 rounded-lg bg-[color:var(--brand)] text-white font-bold cursor-pointer">Change password</button>
                </div>
              )}

              
              {/* LOW STOCK ALERT - Owner only (cashiers do not manage inventory) */}
              {user?.role === "owner" && reports?.counts.lowStock && reports.counts.lowStock > 0 ? (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs rounded-xl flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-500 animate-pulse" />
                    <span>
                      <strong className="font-extrabold uppercase">LOW STOCK WARN: </strong>
                      You have <strong>{reports.counts.lowStock} products</strong> approaching minimum trigger level, and <strong>{reports.counts.outOfStock} items</strong> completely sold out!
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      setActiveTab("products");
                      setGlobalFilter("");
                    }}
                    className="px-2.5 py-1 bg-amber-500 text-slate-900 font-extrabold rounded-lg text-[10px] uppercase hover:bg-amber-600 transition"
                  >
                    Restock Products
                  </button>
                </div>
              ) : null}

              {/* TAB 1: DASHBOARD & REPORTING */}
              {activeTab === "dashboard" && (
                <div className="space-y-6 animate-fade-in">
                  
                  {/* Dashboard filters row */}
                  <div className="flex flex-wrap items-center justify-between gap-4 bg-[color:var(--brand-dark)] text-white p-4 rounded-2xl shadow-lg border border-[color:var(--brand)]">
                    <div>
                      <h2 className="text-lg font-bold">Business Intelligence Control</h2>
                      <p className="text-xs text-slate-300">Live operational financial aggregations</p>
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto min-w-0 max-w-full">
                      <div className="flex max-w-full min-w-0 overflow-x-auto bg-slate-900/80 p-1 rounded-lg border border-slate-700">
                        {["today", "yesterday", "this-week", "this-month", "this-year", "custom"].map((rg) => (
                          <button
                            key={rg}
                            onClick={() => setReportRange(rg)}
                            className={`flex-shrink-0 whitespace-nowrap px-3 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition ${
                              reportRange === rg
                                ? "bg-[color:var(--brand)] text-white"
                                : "text-slate-400 hover:text-white"
                            }`}
                          >
                            {rg.replace("-", " ")}
                          </button>
                        ))}
                      </div>

                      {reportRange === "custom" && (
                        <div className="flex items-center space-x-2 bg-slate-900 p-1 rounded-lg border border-slate-700">
                          <input
                            type="date"
                            value={customStartDate}
                            onChange={(e) => setCustomStartDate(e.target.value)}
                            className="bg-transparent text-white text-[10px] outline-none"
                          />
                          <span className="text-slate-500 text-[10px]">to</span>
                          <input
                            type="date"
                            value={customEndDate}
                            onChange={(e) => setCustomEndDate(e.target.value)}
                            className="bg-transparent text-white text-[10px] outline-none"
                          />
                        </div>
                      )}

                      <button
                        onClick={fetchAllData}
                        title="Reload metrics"
                        className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-white transition"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* REARRANGED METRICS DASHBOARD - DETAILED COST, SELLING PRICE, AND NET PROFITS */}
                  <div className="space-y-4">
                    
                    {/* SECTION 1: FILTERED POS SALES CHASSIS (TODAY / THIS WEEK / CUSTOM RANGE) */}
                    <div className="space-y-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center space-x-1">
                        <span className="w-2 h-2 rounded bg-indigo-500"></span>
                        <span>Active Sales Summary ({reportRange.replace("-", " ")})</span>
                      </h4>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        
                        {/* 1. SELLING PRICE TOTAL FOR PRODUCTS */}
                        <div className={`p-5 rounded-2xl border shadow-sm ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Total Product Selling Price</span>
                            <div className="p-2 bg-blue-500/10 rounded-lg text-[color:var(--brand)]">
                              <DollarSign className="w-4 h-4" />
                            </div>
                          </div>
                          <div className="mt-4">
                            <h3 className="text-2xl font-black text-[color:var(--brand)] dark:text-blue-400">
                              {reports ? reports.totalProductSellingPrice.toLocaleString() : 0} <span className="text-xs">CFA</span>
                            </h3>
                            <p className="text-[11px] text-slate-500 mt-1">
                              Total product-specific catalog sales value
                            </p>
                          </div>
                        </div>

                        {/* 2. COST PRICE TOTAL FOR PRODUCTS */}
                        <div className={`p-5 rounded-2xl border shadow-sm ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Total Product Cost Price</span>
                            <div className="p-2 bg-amber-500/10 rounded-lg text-amber-500">
                              <Tag className="w-4 h-4" />
                            </div>
                          </div>
                          <div className="mt-4">
                            {user?.role === "owner" ? (
                              <>
                                <h3 className="text-2xl font-black text-amber-600 dark:text-amber-400">
                                  {reports ? reports.totalProductCostPrice.toLocaleString() : 0} <span className="text-xs">CFA</span>
                                </h3>
                                <p className="text-[11px] text-slate-500 mt-1">
                                  Original acquisition value of sold items
                                </p>
                              </>
                            ) : (
                              <>
                                <div className="h-7 bg-[color:var(--surface-4)] dark:bg-slate-800 rounded animate-pulse w-3/4 mb-1"></div>
                                <span className="text-[10px] text-rose-500 font-semibold uppercase flex items-center">
                                  <ShieldAlert className="w-3 h-3 mr-1" /> Owner Restricted
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* 3. NET PROFIT TOTAL */}
                        <div className={`p-5 rounded-2xl border shadow-sm ${darkMode ? "bg-slate-900/60 border-slate-800 animate-pulse" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Total Net Profit</span>
                            <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-500">
                              <CheckCircle className="w-4 h-4" />
                            </div>
                          </div>
                          <div className="mt-4">
                            {user?.role === "owner" ? (
                              <>
                                <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                                  {reports ? reports.totalNetProfit.toLocaleString() : 0} <span className="text-xs">CFA</span>
                                </h3>
                                <p className="text-[11px] text-slate-500 mt-1">
                                  Calculated surplus (Selling Price - Cost Price)
                                </p>
                              </>
                            ) : (
                              <>
                                <div className="h-7 bg-[color:var(--surface-4)] dark:bg-slate-800 rounded animate-pulse w-3/4 mb-1"></div>
                                <span className="text-[10px] text-rose-500 font-semibold uppercase flex items-center">
                                  <ShieldAlert className="w-3 h-3 mr-1" /> Owner Restricted
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                      </div>
                    </div>

                    {/* SECTION 2: OVERALL WAREHOUSE INVENTORY ASSETS VALUATION */}
                    <div className="space-y-2 pt-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center space-x-1">
                        <span className="w-2 h-2 rounded bg-emerald-500"></span>
                        <span>Warehouse Overall Stock Valuation</span>
                      </h4>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        
                        {/* 1. OVERALL SELLING PRICE VALUE */}
                        <div className={`p-5 rounded-2xl border shadow-sm ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Total Stock Retail Value</span>
                            <div className="p-2 bg-blue-500/10 rounded-lg text-[color:var(--brand)]">
                              <Plus className="w-4 h-4" />
                            </div>
                          </div>
                          <div className="mt-4">
                            <h3 className="text-xl font-black text-slate-800 dark:text-white">
                              {reports ? reports.stockValue.retail.toLocaleString() : 0} <span className="text-xs">CFA</span>
                            </h3>
                            <p className="text-[11px] text-slate-500 mt-1">
                              Expected sales revenue of all shelves combined
                            </p>
                          </div>
                        </div>

                        {/* 2. OVERALL COST PRICE VALUE */}
                        <div className={`p-5 rounded-2xl border shadow-sm ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Total Stock Acquisition Cost</span>
                            <div className="p-2 bg-amber-500/10 rounded-lg text-amber-500">
                              <Tag className="w-4 h-4" />
                            </div>
                          </div>
                          <div className="mt-4">
                            {user?.role === "owner" ? (
                              <>
                                <h3 className="text-xl font-black text-slate-800 dark:text-white">
                                  {reports ? reports.stockValue.cost.toLocaleString() : 0} <span className="text-xs">CFA</span>
                                </h3>
                                <p className="text-[11px] text-slate-500 mt-1">
                                  Total capital tied up in replacement values
                                </p>
                              </>
                            ) : (
                              <>
                                <div className="h-6 bg-[color:var(--surface-4)] dark:bg-slate-800 rounded animate-pulse w-3/4 mb-1"></div>
                                <span className="text-[10px] text-rose-500 font-semibold uppercase flex items-center">
                                  <ShieldAlert className="w-3 h-3 mr-1" /> Owner Restricted
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* 3. POTENTIAL NET PROFIT OF STOCK */}
                        <div className={`p-5 rounded-2xl border shadow-sm ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Potential Stock Net Profit</span>
                            <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-500">
                              <CheckCircle className="w-4 h-4" />
                            </div>
                          </div>
                          <div className="mt-4">
                            {user?.role === "owner" ? (
                              <>
                                <h3 className="text-xl font-black text-emerald-600">
                                  {reports ? reports.stockValue.potentialProfit.toLocaleString() : 0} <span className="text-xs">CFA</span>
                                </h3>
                                <p className="text-[11px] text-emerald-600 font-bold mt-1">
                                  Expected profit once inventory is fully sold
                                </p>
                              </>
                            ) : (
                              <>
                                <div className="h-6 bg-[color:var(--surface-4)] dark:bg-slate-800 rounded animate-pulse w-3/4 mb-1"></div>
                                <span className="text-[10px] text-rose-500 font-semibold uppercase flex items-center">
                                  <ShieldAlert className="w-3 h-3 mr-1" /> Owner Restricted
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                      </div>
                    </div>

                    {/* ITEMIZED LIST OF SOLD ITEMS TO VERIFY TOTALS */}
                    <div className={`p-5 rounded-2xl border shadow-sm space-y-3 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-black uppercase text-[color:var(--brand)] dark:text-blue-400">🔍 Period Transactions Audit List</h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">Verification sheet showing exact item subtotals comprising the active sums above</p>
                        </div>
                        <span className="text-[10px] bg-[color:var(--surface-3)] dark:bg-slate-800 font-bold px-2 py-0.5 rounded text-slate-600 dark:text-slate-400">
                          {reports?.periodSoldLines.length || 0} items sold
                        </span>
                      </div>

                      <div className="border rounded-xl overflow-x-auto bg-[color:var(--surface-2)] dark:bg-slate-900 max-h-48 overflow-y-auto">
                        <table className="w-full min-w-[520px] text-left text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-[color:var(--surface-3)] dark:bg-slate-800 text-slate-500 uppercase text-[9px] font-black border-b border-[color:var(--line-2)] dark:border-slate-800">
                              <th className="p-2">Receipt</th>
                              <th className="p-2">Product Name</th>
                              <th className="p-2 text-center">Qty Sold</th>
                              <th className="p-2 text-right">Unit Price</th>
                              <th className="p-2 text-right font-black text-slate-900 dark:text-white">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[color:var(--line-2)] dark:divide-slate-800 font-mono">
                            {reports && reports.periodSoldLines.length > 0 ? (
                              reports.periodSoldLines.map((item, idx) => (
                                <tr key={idx} className="hover:bg-[color:color-mix(in_srgb,var(--brand-dark)_5%,transparent)] dark:hover:bg-slate-800/40">
                                  <td className="p-2 font-bold text-[color:var(--brand)] dark:text-blue-400">{item.receiptNumber}</td>
                                  <td className="p-2 font-bold font-sans">{item.productName}</td>
                                  <td className="p-2 text-center font-bold text-slate-700 dark:text-slate-300">× {item.quantity}</td>
                                  <td className="p-2 text-right text-slate-500">{parseFloat(item.sellingPrice).toLocaleString()} CFA</td>
                                  <td className="p-2 text-right font-bold text-slate-900 dark:text-emerald-400">{parseFloat(item.subtotal).toLocaleString()} CFA</td>
                                </tr>
                              ))
                            ) : (
                              <tr>
                                <td colSpan={5} className="p-6 text-center text-slate-400 italic">
                                  No transaction items registered in this timeframe.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      
                      {reports && reports.periodSoldLines.length > 0 && (
                        <div className="pt-2 border-t border-[color:var(--line-1)] dark:border-slate-800 flex justify-between items-center text-xs">
                          <span className="text-slate-500 font-bold uppercase text-[9px]">Sum of All Subtotals above:</span>
                          <span className="font-mono font-black text-[color:var(--brand)] dark:text-emerald-400 text-md">
                            {reports.periodSoldLines.reduce((sum, item) => sum + parseFloat(item.subtotal), 0).toLocaleString()} CFA
                          </span>
                        </div>
                      )}
                    </div>

                  </div>

                  {/* SIMPLIFIED CHART & EXPLANATORY FORMULAS */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    
                    {/* CHART 1: SIMPLIFIED REVENUE BAR CHART */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-4 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <div>
                        <h4 className="text-xs font-black uppercase text-[color:var(--brand)] dark:text-blue-400">📊 Sales Trend (Bar Chart)</h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">Total retail revenue over date points</p>
                      </div>

                      {reports && reports.salesTimeline.length > 0 ? (
                        <div className="space-y-4">
                          <div className="relative h-44 w-full flex items-end justify-between pt-2 border-b border-[color:var(--line-2)] pb-1">
                            {reports.salesTimeline.map((item, i) => {
                              const maxAmount = Math.max(...reports.salesTimeline.map(t => t.amount), 1000);
                              const pct = Math.min(100, Math.max(8, (item.amount / maxAmount) * 100));
                              return (
                                <div key={i} className="flex-1 flex flex-col items-center group relative px-1">
                                  {/* Tooltip */}
                                  <div className="absolute bottom-full mb-1 opacity-0 group-hover:opacity-100 bg-slate-900 text-white text-[9px] font-bold py-1 px-2 rounded shadow-md pointer-events-none transition-all z-10 whitespace-nowrap">
                                    {item.amount.toLocaleString()} CFA
                                  </div>

                                  <div 
                                    style={{ height: `${pct}%` }} 
                                    className="w-full bg-[color:var(--brand)] hover:bg-emerald-600 rounded-t transition-all duration-150"
                                  ></div>
                                  <span className="text-[8px] text-slate-400 mt-2 truncate w-full text-center">
                                    {item.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="h-44 bg-[color:var(--surface-2)] dark:bg-slate-800/20 flex items-center justify-center rounded-xl text-slate-400 italic text-[11px]">
                          No timeline entries registered.
                        </div>
                      )}
                    </div>

                    {/* CHART 2: SIMPLIFIED PAYMENT CHANNEL PIE CHART (SVG DONUT) */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-4 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <div>
                        <h4 className="text-xs font-black uppercase text-[color:var(--brand)] dark:text-blue-400">🍩 Channel Breakdown (Pie Chart)</h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">Mobile money vs cash receipts</p>
                      </div>

                      {reports && reports.paymentMethodChart.some(p => p.value > 0) ? (
                        <div className="flex flex-col items-center justify-center space-y-3">
                          
                          {/* Beautiful customized Donut Pie chart */}
                          <div className="relative w-24 h-24">
                            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#f1f5f9" strokeWidth="3"></circle>
                              {(() => {
                                let accumulatedPercent = 0;
                                const total = reports.paymentMethodChart.reduce((sum, item) => sum + item.value, 0) || 1;
                                
                                return reports.paymentMethodChart.map((p, idx) => {
                                  const pct = (p.value / total) * 100;
                                  const strokeDash = `${pct} ${100 - pct}`;
                                  const offset = 100 - accumulatedPercent;
                                  accumulatedPercent += pct;

                                  const color = idx === 0 ? "#2f6b58" : idx === 1 ? "#10b981" : idx === 2 ? "#f59e0b" : "#8b5cf6";
                                  return (
                                    <circle
                                      key={idx}
                                      cx="18"
                                      cy="18"
                                      r="15.915"
                                      fill="none"
                                      stroke={color}
                                      strokeWidth="3"
                                      strokeDasharray={strokeDash}
                                      strokeDashoffset={offset}
                                    ></circle>
                                  );
                                });
                              })()}
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center flex-col">
                              <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Share</span>
                              <span className="text-[11px] font-black text-slate-800 dark:text-slate-200">100%</span>
                            </div>
                          </div>

                          {/* Legend list */}
                          <div className="grid grid-cols-2 gap-2 w-full text-[10px]">
                            {reports.paymentMethodChart.map((p, idx) => {
                              const total = reports.paymentMethodChart.reduce((sum, item) => sum + item.value, 0) || 1;
                              const pct = Math.round((p.value / total) * 100);
                              const colorBg = idx === 0 ? "bg-[color:var(--brand)]" : idx === 1 ? "bg-emerald-500" : idx === 2 ? "bg-amber-500" : "bg-purple-500";
                              return (
                                <div key={idx} className="flex items-center space-x-1.5 p-1 rounded bg-[color:var(--surface-2)] dark:bg-slate-800/30">
                                  <span className={`w-2 h-2 rounded-full ${colorBg}`}></span>
                                  <span className="truncate text-slate-600 dark:text-slate-300 font-bold">{p.name}: {pct}%</span>
                                </div>
                              );
                            })}
                          </div>

                        </div>
                      ) : (
                        <div className="h-44 bg-[color:var(--surface-2)] dark:bg-slate-800/20 flex items-center justify-center rounded-xl text-slate-400 italic text-[11px]">
                          Pending transaction streams.
                        </div>
                      )}
                    </div>

                    {/* FORMULA EXPLANATORY CHEATSHEET CARD */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-3 bg-indigo-50/25 border-indigo-100 ${darkMode ? "dark:bg-slate-900/40 dark:border-slate-800" : ""}`}>
                      <div>
                        <h4 className="text-xs font-black uppercase text-indigo-700 dark:text-indigo-400 flex items-center">
                          <Info className="w-4 h-4 mr-1" />
                          <span>Product Totals Formula Ledger</span>
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">Simple product-based verification models</p>
                      </div>

                      <div className="space-y-2 text-[11px]">
                        <div className="p-2 bg-[color:var(--surface)] dark:bg-slate-950/60 rounded border border-[color:var(--line-1)] dark:border-slate-800">
                          <p className="font-bold text-slate-800 dark:text-slate-200">💰 Product Selling Price:</p>
                          <p className="text-slate-500 text-[10px]">Sum of (individual product selling prices × quantity sold).</p>
                        </div>

                        <div className="p-2 bg-[color:var(--surface)] dark:bg-slate-950/60 rounded border border-[color:var(--line-1)] dark:border-slate-800">
                          <p className="font-bold text-slate-800 dark:text-slate-200">🏷️ Product Cost Price:</p>
                          <p className="text-slate-500 text-[10px]">Sum of wholesale supplier costs paid to acquire the products × quantity sold.</p>
                        </div>

                        <div className="p-2 bg-[color:var(--surface)] dark:bg-slate-950/60 rounded border border-[color:var(--line-1)] dark:border-slate-800">
                          <p className="font-bold text-slate-800 dark:text-slate-200">📈 Net Profit:</p>
                          <p className="text-slate-500 text-[10px]">Formula: Product Selling Price Total - Product Cost Price Total.</p>
                        </div>
                      </div>
                    </div>

                  </div>

                  {/* BOTTOM WATCHLIST ROW: LOW STOCK, BEST SELLERS & RANKINGS */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    
                    {/* Low Stock Watch */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-4 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <h4 className="text-xs font-black uppercase text-amber-500 flex items-center space-x-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Low Stock Alerts ({reports ? reports.counts.lowStock : 0})</span>
                      </h4>
                      
                      <div className="divide-y divide-[color:var(--line-1)] dark:divide-slate-800 max-h-52 overflow-y-auto">
                        {reports && reports.lowStockItems.length > 0 ? (
                          reports.lowStockItems.map((item, i) => (
                            <div key={i} className="py-2 flex items-center justify-between text-xs">
                              <div>
                                <p className="font-bold">{item.name}</p>
                                <p className="text-[10px] text-slate-500">SKU: {item.sku} • Min Level: {item.minStockLevel}</p>
                              </div>
                              <span className="px-2 py-0.5 bg-amber-100 text-amber-800 font-extrabold rounded text-[10px]">
                                {item.quantity} {item.unit}s
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-center py-6 text-xs text-slate-400 italic">
                            All products are above critical levels.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Best Selling Products */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-4 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <h4 className="text-xs font-black uppercase text-[color:var(--brand)] dark:text-[color:var(--accent)]">🏆 Best Sellers</h4>
                      
                      <div className="divide-y divide-[color:var(--line-1)] dark:divide-slate-800 max-h-52 overflow-y-auto">
                        {reports && reports.bestSellers.length > 0 ? (
                          reports.bestSellers.map((item, i) => (
                            <div key={i} className="py-2 flex items-center justify-between text-xs">
                              <div>
                                <p className="font-bold">{item.name}</p>
                                <p className="text-[10px] text-slate-500">Revenue: {item.revenue.toLocaleString()} CFA</p>
                              </div>
                              <span className="font-extrabold text-[color:var(--brand)] dark:text-emerald-400 bg-[color:var(--surface-3)] dark:bg-slate-800 px-2 py-0.5 rounded text-[10px]">
                                {item.qty} units
                              </span>
                            </div>
                          ))
                        ) : (
                          <div className="text-center py-6 text-xs text-slate-400">
                            No sales records computed yet.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Cashier rankings leaderboard */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-4 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-300">👥 Cashier Performance</h4>
                      
                      <div className="space-y-2 max-h-52 overflow-y-auto">
                        {reports && reports.cashierPerformance.length > 0 ? (
                          reports.cashierPerformance.map((c, idx) => (
                            <div key={idx} className="p-2 bg-[color:var(--surface-2)] dark:bg-slate-800/40 rounded-xl flex items-center justify-between text-xs">
                              <div className="flex items-center space-x-2">
                                <span className="w-5 h-5 rounded-full bg-[color:var(--brand)] text-white font-bold flex items-center justify-center text-[10px]">
                                  {idx + 1}
                                </span>
                                <span className="font-bold capitalize">{c.name}</span>
                              </div>
                              <div className="text-right font-mono">
                                <p className="font-black text-[color:var(--brand)] dark:text-[color:var(--accent)]">{c.sales.toLocaleString()} CFA</p>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="text-center py-6 text-xs text-slate-400">
                            Pending transactions.
                          </div>
                        )}
                      </div>
                    </div>

                  </div>

                </div>
              )}

              {/* TAB 2: SALES POINT OF SALE (POS) */}
              {activeTab === "pos" && (
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_21rem] gap-4 md:gap-6 animate-fade-in">
                  
                  {/* LEFT: CATALOG PICKER */}
                  <div className="min-w-0 space-y-4">
                    
                    {/* Search & Barcode scan simulation header */}
                    <div className={`p-4 rounded-2xl border shadow-sm flex flex-col xl:flex-row gap-3 xl:gap-4 items-stretch xl:items-center justify-between ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      
                      {/* Barcode scanner text input */}
                      <form onSubmit={triggerBarcodeScan} className="w-full xl:w-auto xl:flex-shrink-0 flex items-center gap-2">
                        <div className="relative flex-1 min-w-0 xl:flex-none">
                          <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400" />
                          <input
                            type="text"
                            placeholder="Type Barcode or SKU & hit Enter..."
                            value={barcodeInput}
                            onChange={(e) => setBarcode(e.target.value)}
                            className="bg-[color:var(--surface-3)] dark:bg-slate-800 border border-[color:var(--line-3)] dark:border-slate-700 px-3 pl-8 py-1.5 text-xs text-slate-800 dark:text-white rounded-lg placeholder-slate-400 w-full xl:w-64 outline-none focus:ring-2 focus:ring-[color:var(--brand)]"
                          />
                        </div>
                        <button
                          type="submit"
                          className="flex-shrink-0 bg-[color:var(--brand-dark)] hover:bg-[color:var(--brand)] text-white text-[11px] font-bold px-3 py-2 rounded-lg uppercase tracking-wider transition cursor-pointer"
                        >
                          Simulate Laser Scan
                        </button>
                      </form>

                      {/* Manual Search filter */}
                      <div className="w-full xl:w-auto xl:flex-1 xl:min-w-0">
                        <input
                          type="text"
                          placeholder="Quick filter products catalog below..."
                          value={posSearch}
                          onChange={(e) => setPosSearch(e.target.value)}
                          className="w-full bg-[color:var(--surface-3)] dark:bg-slate-800 border border-[color:var(--line-3)] dark:border-slate-700 text-xs px-3 py-1.5 rounded-lg text-slate-800 dark:text-white outline-none placeholder-slate-400 focus:ring-2 focus:ring-[color:var(--brand)]"
                        />
                      </div>
                    </div>

                    {/* Custom item: sell something that is not registered yet */}
                    <div className="mb-3">
                      {!showCustomItem ? (
                        <button
                          type="button"
                          onClick={() => setShowCustomItem(true)}
                          className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100 transition cursor-pointer"
                        >
                          <Plus className="w-4 h-4" /> Add an item that is not in the system
                        </button>
                      ) : (
                        <form onSubmit={addCustomItemToCart} className="p-4 rounded-xl border border-amber-300 bg-amber-50/70 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-black uppercase tracking-wider text-amber-900">Custom item</p>
                              <p className="text-[11px] text-amber-800/80">Not saved in your product list. It prints on the receipt and appears in sales history.</p>
                            </div>
                            <button type="button" onClick={() => { setShowCustomItem(false); setCustomError(null); }} className="text-amber-700 hover:text-rose-600 cursor-pointer" aria-label="Close">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          {customError && (
                            <div className="text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">{customError}</div>
                          )}
                          <div className={`grid grid-cols-2 ${user?.role === "owner" ? "md:grid-cols-5" : "md:grid-cols-4"} gap-3 items-end`}>
                            <div className="col-span-2">
                              <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">Item name</label>
                              <input
                                autoFocus
                                type="text"
                                maxLength={120}
                                value={customName}
                                onChange={(e) => setCustomName(e.target.value)}
                                placeholder="e.g. Phone charger cable"
                                className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[color:var(--brand)]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">Price (CFA each)</label>
                              <input
                                type="number"
                                min="1"
                                value={customPrice}
                                onChange={(e) => setCustomPrice(e.target.value)}
                                placeholder="0"
                                className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[color:var(--brand)]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">Quantity</label>
                              <input
                                type="number"
                                min="1"
                                value={customQty}
                                onChange={(e) => setCustomQty(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[color:var(--brand)]"
                              />
                            </div>
                            {user?.role === "owner" && (
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-amber-900 mb-1">Cost each (optional)</label>
                                <input
                                  type="number"
                                  min="0"
                                  value={customCost}
                                  onChange={(e) => setCustomCost(e.target.value)}
                                  placeholder="for profit"
                                  className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[color:var(--brand)]"
                                />
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button type="button" onClick={() => { setShowCustomItem(false); setCustomError(null); }} className="px-4 py-2 rounded-lg text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer">
                              Cancel
                            </button>
                            <button type="submit" className="px-5 py-2 rounded-lg bg-[color:var(--brand-dark)] hover:bg-[color:var(--brand)] text-white text-xs font-bold uppercase tracking-wider cursor-pointer">
                              Add to cart
                            </button>
                          </div>
                        </form>
                      )}
                    </div>

                    {/* Interactive Catalog Grid */}
                    <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                      {products.filter(p => {
                        const s = posSearch.toLowerCase();
                        return p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || p.barcode.includes(s);
                      }).map((prod) => {
                        const isLow = prod.quantity > 0 && prod.quantity <= prod.minStockLevel;
                        const isOut = prod.quantity <= 0;
                        const categoryName = categories.find(c => c.id === prod.categoryId)?.name || "General";
                        return (
                          <div
                            key={prod.id}
                            onClick={() => addProductToCart(prod)}
                            className={`p-3 rounded-xl border flex flex-col justify-between text-left transition duration-150 cursor-pointer ${
                              isOut 
                                ? "bg-slate-200/50 dark:bg-slate-800/30 opacity-60 border-[color:var(--line-3)]"
                                : "hover:border-[color:var(--brand)] dark:hover:border-[color:var(--accent)] hover:shadow bg-[color:var(--surface)] dark:bg-slate-900 border-[color:var(--line-2)] dark:border-slate-800"
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between text-[10px] text-slate-500 font-bold mb-1">
                                <span>{categoryName}</span>
                                <span>{prod.unit}</span>
                              </div>
                              <h5 className="text-xs font-bold line-clamp-2 text-[color:var(--brand-dark)] dark:text-white leading-tight">
                                {prod.name}
                              </h5>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">SKU: {prod.sku}</p>
                            </div>

                            <div className="mt-4 pt-2 border-t border-[color:var(--line-1)] dark:border-slate-800 flex items-end justify-between">
                              <span className="text-xs font-extrabold text-slate-800 dark:text-emerald-400">
                                {parseFloat(prod.sellingPrice).toLocaleString()} CFA
                              </span>
                              
                              {isOut ? (
                                <span className="bg-rose-100 text-rose-800 text-[9px] font-black px-1.5 py-0.5 rounded uppercase">
                                  SOLD OUT
                                </span>
                              ) : isLow ? (
                                <span className="bg-amber-100 text-amber-800 text-[9px] font-black px-1.5 py-0.5 rounded uppercase">
                                  LOW STOCK ({prod.quantity})
                                </span>
                              ) : (
                                <span className="bg-emerald-100 text-emerald-800 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">
                                  {prod.quantity} units
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                  </div>

                  {/* RIGHT COLUMN: ACTIVE CART & CHECKOUT DRAWER */}
                  <div ref={cartPanelRef} id="pos-cart" className="space-y-4 min-w-0 md:sticky md:top-4 md:self-start scroll-mt-4">
                    
                    <div className={`p-4 sm:p-5 rounded-2xl border shadow-lg flex flex-col justify-between h-[min(600px,82vh)] ${darkMode ? "bg-slate-900/80 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-3)]"}`}>
                      
                      <div>
                        {/* Header info */}
                        <div className="pb-3 border-b border-[color:var(--line-1)] dark:border-slate-800 flex items-center justify-between">
                          <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center">
                            <ShoppingCart className="w-4 h-4 mr-1 text-[color:var(--brand)]" />
                            <span>Active Checkout Cart ({posCart.reduce((s,i) => s + i.quantity, 0)})</span>
                          </h4>
                          <button
                            onClick={() => {
                              if (confirm("Empty active cart?")) setPosCart([]);
                            }}
                            className="text-[10px] text-rose-500 hover:text-rose-700 font-bold uppercase transition"
                          >
                            Clear Cart
                          </button>
                        </div>

                        {/* Assign Customer Row */}
                        <div className="py-3 border-b border-[color:var(--line-1)] dark:border-slate-800 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase text-slate-500">Customer:</span>
                          <select
                            value={posCustomer || ""}
                            onChange={(e) => setPosCustomer(e.target.value ? parseInt(e.target.value, 10) : null)}
                            className="bg-[color:var(--surface-3)] dark:bg-slate-800 text-xs px-2 py-1 rounded border border-[color:var(--line-3)] dark:border-slate-700 max-w-[180px] outline-none"
                          >
                            <option value="">Walk-In Customer</option>
                            {customers.map(c => (
                              <option key={c.id} value={c.id}>
                                {c.name} {parseFloat(c.outstandingBalance) > 0 ? `(Bal: ${parseFloat(c.outstandingBalance).toLocaleString()} CFA)` : ""}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Cart items list */}
                        <div className="overflow-y-auto h-[260px] divide-y divide-[color:var(--line-1)] dark:divide-slate-800 mt-2">
                          {posCart.length === 0 ? (
                            <div className="text-center py-16 text-slate-400 text-xs space-y-2">
                              <Package className="w-8 h-8 mx-auto text-slate-300" />
                              <p>No products in checkout cart yet.</p>
                              <p className="text-[10px] text-slate-500 italic">Click on inventory cards or scan barcodes to begin.</p>
                            </div>
                          ) : (
                            posCart.map((item, index) => {
                              const itemPrice = parseFloat(item.product.sellingPrice);
                              const totalItemPrice = (itemPrice - item.discount) * item.quantity;
                              return (
                                <div key={index} className="py-2 space-y-1 text-xs">
                                  <div className="flex items-start justify-between">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-bold leading-tight truncate max-w-[160px]" title={item.product.name}>{item.product.name}</span>
                                      {item.product.isCustom && (
                                        <span className="flex-shrink-0 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black uppercase tracking-wider">Custom</span>
                                      )}
                                    </div>
                                    <button
                                      onClick={() => removeCartItem(item.product.id)}
                                      className="text-slate-400 hover:text-rose-600 transition"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  <div className="flex items-center justify-between text-[11px]">
                                    {/* Qty edit input */}
                                    <div className="flex items-center space-x-1">
                                      <span className="text-slate-500">Qty:</span>
                                      <input
                                        type="number"
                                        min="1"
                                        max={item.product.isCustom ? undefined : item.product.quantity}
                                        value={item.quantity}
                                        onChange={(e) => updateCartQty(item.product.id, e.target.value)}
                                        className="w-12 text-center border border-[color:var(--line-3)] rounded text-xs bg-[color:var(--surface-2)] py-0.5 text-slate-800"
                                      />
                                      {item.product.isCustom ? (
                                        <>
                                          <span className="text-slate-400">@</span>
                                          <input
                                            type="number"
                                            min="1"
                                            defaultValue={item.product.sellingPrice}
                                            onBlur={(e) => { if (!updateCustomPrice(item.product.id, e.target.value)) e.target.value = item.product.sellingPrice; }}
                                            aria-label="Unit price"
                                            className="w-20 text-right border border-[color:var(--line-3)] rounded text-xs bg-[color:var(--surface-2)] py-0.5 text-slate-800"
                                          />
                                        </>
                                      ) : (
                                        <span className="text-slate-400">/ {item.product.quantity}</span>
                                      )}
                                    </div>

                                    {/* Cost details */}
                                    <span className="font-black text-[color:var(--brand-dark)] dark:text-emerald-400">
                                      {totalItemPrice.toLocaleString()} CFA
                                    </span>
                                  </div>

                                  {/* Cashier discount row (Owner manual discount authorized) */}
                                  <div className="flex items-center justify-between text-[10px] bg-[color:var(--surface-2)] dark:bg-slate-800/40 p-1 rounded">
                                    <span className="text-slate-400 font-semibold">Unit disc:</span>
                                    <input
                                      type="number"
                                      value={item.discount}
                                      onChange={(e) => updateCartDiscount(item.product.id, e.target.value)}
                                      className="w-16 text-right border border-[color:var(--line-3)] rounded text-[10px] bg-[color:var(--surface)] text-slate-800"
                                    />
                                    <span className="text-[9px] text-slate-400">CFA</span>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>

                      {/* Checkout totals block */}
                      <div className="border-t border-[color:var(--line-2)] dark:border-slate-800 pt-3 space-y-3">
                        
                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Cart Subtotal:</span>
                            <span className="font-bold">{cartSubtotal.toLocaleString()} CFA</span>
                          </div>

                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 flex items-center">
                              <span>Over-bill Discount:</span>
                            </span>
                            <div className="flex items-center space-x-1">
                              <input
                                type="number"
                                value={posDiscount}
                                onChange={(e) => setPosDiscount(parseFloat(e.target.value) || 0)}
                                className="w-20 text-right border border-[color:var(--line-3)] rounded text-xs bg-[color:var(--surface-2)] py-0.5 text-slate-800"
                              />
                              <span className="text-[10px] text-slate-400 font-bold">CFA</span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <span className="text-slate-500 font-bold">Payment Channel:</span>
                            <select
                              value={posPaymentMethod}
                              onChange={(e) => setPosPaymentMethod(e.target.value)}
                              className="bg-[color:var(--surface-2)] border border-[color:var(--line-3)] text-[11px] px-2 py-0.5 rounded text-slate-800 font-bold"
                            >
                              <option value="Cash">💵 Cash</option>
                              <option value="MTN Mobile Money">📲 MTN Mobile Money</option>
                              <option value="Orange Money">📲 Orange Money</option>
                              <option value="Split Payments">⚖️ Split Payments</option>
                              <option value="Credit (Pay Later)">🧾 Credit (Pay Later)</option>
                            </select>
                          </div>
                        </div>

                        {posPaymentMethod === "Split Payments" && (() => {
                          const paid = (parseFloat(splitCash) || 0) + (parseFloat(splitMtn) || 0) + (parseFloat(splitOrange) || 0);
                          const left = cartTotal - paid;
                          return (
                            <div className="p-3 rounded-xl border border-[color:var(--line-3)] bg-[color:var(--surface-2)] space-y-2 text-xs">
                              <p className="font-bold text-slate-600 uppercase text-[10px] tracking-wider">Split the bill</p>
                              {[
                                { label: "Cash", value: splitCash, set: setSplitCash },
                                { label: "MTN MoMo", value: splitMtn, set: setSplitMtn },
                                { label: "Orange Money", value: splitOrange, set: setSplitOrange },
                              ].map((f) => (
                                <div key={f.label} className="flex items-center justify-between gap-2">
                                  <span className="text-slate-500 font-semibold">{f.label}</span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={f.value}
                                    onChange={(e) => f.set(e.target.value)}
                                    placeholder="0"
                                    className="w-28 text-right border border-[color:var(--line-3)] rounded text-xs bg-[color:var(--surface)] py-1 px-2 text-slate-800"
                                  />
                                </div>
                              ))}
                              <div className={`flex justify-between font-bold pt-1 border-t border-[color:var(--line-2)] ${Math.abs(left) < 0.5 ? "text-emerald-600" : "text-rose-600"}`}>
                                <span>{Math.abs(left) < 0.5 ? "Fully covered" : left > 0 ? "Still to collect" : "Over by"}</span>
                                <span>{Math.abs(left) < 0.5 ? "✓" : `${Math.abs(left).toLocaleString()} CFA`}</span>
                              </div>
                            </div>
                          );
                        })()}

                        {posPaymentMethod === "Credit (Pay Later)" && (
                          <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold">
                            {posCustomer
                              ? `${cartTotal.toLocaleString()} CFA will be added to ${customers.find((c) => c.id === posCustomer)?.name || "the customer"}'s balance.`
                              : "Select a registered customer above. Credit sales need one."}
                          </div>
                        )}

                        {/* Absolute Grand Total */}
                        <div className="p-3 bg-[color:var(--brand-dark)] text-white rounded-xl flex items-center justify-between">
                          <div>
                            <span className="text-[9px] text-slate-300 uppercase tracking-widest block font-bold">Net Total Bill</span>
                            <span className="text-lg font-black">{cartTotal.toLocaleString()} CFA</span>
                          </div>
                          
                          <button
                            onClick={handlePOSCheckout}
                            disabled={checkoutProcessing || posCart.length === 0}
                            className="bg-[color:var(--brand)] hover:bg-emerald-600 text-white font-extrabold text-xs px-4 py-2 rounded-lg uppercase tracking-wider transition cursor-pointer"
                          >
                            {checkoutProcessing ? "Processing..." : "PAY & PRINT"}
                          </button>
                        </div>

                      </div>

                    </div>

                  </div>

                </div>
              )}

              {/* TAB 3: PRODUCTS INVENTORY CATALOG */}
              {activeTab === "products" && (
                <div className="space-y-4 animate-fade-in">
                  
                  {/* Actions Header Row */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="text-md font-extrabold">Warehouse Product Inventory</h3>
                      <p className="text-xs text-slate-500">Verify quantities, base costs, selling margins, and triggers</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {user?.role === "owner" && (
                        <button
                          onClick={() => setShowProductModal(true)}
                          className="px-3.5 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded-xl flex items-center space-x-1.5 transition cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Add Product</span>
                        </button>
                      )}

                      <button
                        onClick={() => {
                          setGlobalFilter("");
                          fetchAllData();
                        }}
                        className="p-2 border border-[color:var(--line-3)] rounded-xl hover:bg-[color:color-mix(in_srgb,var(--brand-dark)_10%,transparent)] transition"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Inventory Products Table */}
                  <div className={`border rounded-2xl shadow-sm overflow-hidden ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[color:var(--surface-3)] dark:bg-slate-800 text-slate-500 uppercase text-[10px] font-bold border-b border-[color:var(--line-2)] dark:border-slate-800">
                            <th className="p-4">SKU / Item Details</th>
                            <th className="p-4">Category</th>
                            <th className="p-4">Stock Level</th>
                            <th className="p-4">Cost Price</th>
                            <th className="p-4">Selling Price</th>
                            <th className="p-4">Expected Profit</th>
                            <th className="p-4">Barcode / Unit</th>
                            <th className="p-4 text-right">Quick Stock / Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[color:var(--line-1)] dark:divide-slate-800">
                          {filteredProductsList.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="p-8 text-center text-slate-400 italic">
                                No products found matching your search. Try adding a new product!
                              </td>
                            </tr>
                          ) : (
                            filteredProductsList.map((prod) => {
                              const costNum = parseFloat(prod.costPrice);
                              const sellNum = parseFloat(prod.sellingPrice);
                              const profit = sellNum - costNum;
                              const isLow = prod.quantity > 0 && prod.quantity <= prod.minStockLevel;
                              const isOut = prod.quantity <= 0;
                              const catName = categories.find(c => c.id === prod.categoryId)?.name || "General";

                              return (
                                <tr key={prod.id} className="hover:bg-[color:color-mix(in_srgb,var(--brand-dark)_5%,transparent)] dark:hover:bg-slate-800/40">
                                  
                                  {/* Item Details */}
                                  <td className="p-4">
                                    <p className="font-bold text-slate-900 dark:text-white">{prod.name}</p>
                                    <p className="text-[10px] text-slate-500 font-mono">SKU: {prod.sku} {prod.brand ? `• Brand: ${prod.brand}` : ""}</p>
                                  </td>

                                  {/* Category */}
                                  <td className="p-4">
                                    <span className="px-2 py-1 bg-[color:var(--surface-3)] dark:bg-slate-800 rounded font-semibold text-[11px]">
                                      {catName}
                                    </span>
                                  </td>

                                  {/* Stock Level */}
                                  <td className="p-4">
                                    {isOut ? (
                                      <span className="bg-rose-100 text-rose-800 text-[10px] px-2 py-0.5 rounded font-bold uppercase">
                                        SOLD OUT
                                      </span>
                                    ) : isLow ? (
                                      <span className="bg-amber-100 text-amber-800 text-[10px] px-2 py-0.5 rounded font-bold uppercase">
                                        LOW: {prod.quantity}
                                      </span>
                                    ) : (
                                      <span className="bg-emerald-100 text-emerald-800 text-[10px] px-2 py-0.5 rounded font-bold">
                                        {prod.quantity} {prod.unit}s
                                      </span>
                                    )}
                                  </td>

                                  {/* Cost Price (Owner only) */}
                                  <td className="p-4">
                                    {user.role === "owner" ? (
                                      <span className="font-mono text-slate-600 dark:text-slate-400 font-semibold">{costNum.toLocaleString()} CFA</span>
                                    ) : (
                                      <span className="text-[10px] text-slate-400 flex items-center">
                                        <ShieldAlert className="w-3.5 h-3.5 mr-1 text-red-400" />
                                        <span>Locked</span>
                                      </span>
                                    )}
                                  </td>

                                  {/* Selling Price */}
                                  <td className="p-4 font-extrabold text-[color:var(--brand)] dark:text-emerald-400">
                                    {sellNum.toLocaleString()} CFA
                                  </td>

                                  {/* Profit Margin (Owner only) */}
                                  <td className="p-4">
                                    {user.role === "owner" ? (
                                      <span className="text-emerald-600 font-bold font-mono">+{profit.toLocaleString()} CFA</span>
                                    ) : (
                                      <span className="text-[10px] text-slate-400">Locked</span>
                                    )}
                                  </td>

                                  {/* Barcode & Unit */}
                                  <td className="p-4">
                                    <p className="font-mono">{prod.barcode}</p>
                                    <p className="text-[10px] text-slate-500 font-bold uppercase">1 {prod.unit}</p>
                                  </td>

                                  {/* Quick Stock restock & edit button */}
                                  <td className="p-4 text-right space-x-1.5 whitespace-nowrap">
                                    {user?.role === "owner" ? (
                                      <>
                                        <button
                                          onClick={() => {
                                            setSelectedRestockProduct(prod);
                                            setRestockQty(10);
                                          }}
                                          className="px-2 py-1 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-[11px] font-bold rounded-lg transition cursor-pointer"
                                          title="Quick Stock Adjustment"
                                        >
                                          Restock +/-
                                        </button>

                                        <button
                                          onClick={() => {
                                            // Edit is simulated or can change form
                                            setProductForm({
                                              name: prod.name, sku: prod.sku, barcode: prod.barcode,
                                              categoryId: prod.categoryId ? prod.categoryId.toString() : "",
                                              brand: prod.brand || "", supplierId: prod.supplierId ? prod.supplierId.toString() : "",
                                              unit: prod.unit, costPrice: prod.costPrice, sellingPrice: prod.sellingPrice,
                                              quantity: prod.quantity.toString(), minStockLevel: prod.minStockLevel.toString(),
                                              description: prod.description || ""
                                            });
                                            setShowProductModal(true);
                                          }}
                                          className="p-1 text-slate-600 dark:text-slate-400 hover:text-[color:var(--brand)] transition"
                                          title="Edit details"
                                        >
                                          <Edit className="w-4 h-4 inline" />
                                        </button>

                                        <button
                                          onClick={() => handleDeleteProduct(prod.id, prod.name)}
                                          className="p-1 text-rose-500 hover:text-rose-700 transition"
                                          title="Delete Product (Owner approval required)"
                                        >
                                          <Trash2 className="w-4 h-4 inline" />
                                        </button>
                                      </>
                                    ) : (
                                      <span className="text-[11px] text-slate-400 italic">No modifications permitted</span>
                                    )}
                                  </td>

                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                </div>
              )}

              {/* TAB 4: CATEGORY MANAGEMENT */}
              {activeTab === "categories" && (
                <div className="space-y-4 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-md font-extrabold">Departmental Categories</h3>
                      <p className="text-xs text-slate-500">Group electronics, motor vehicles, or cement items</p>
                    </div>

                    {user?.role === "owner" && (
                      <button
                        onClick={() => setShowCatModal(true)}
                        className="px-4 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded-xl flex items-center space-x-1.5 transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Create Category</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categories.map(c => {
                      const count = products.filter(p => p.categoryId === c.id).length;
                      return (
                        <div key={c.id} className={`p-5 rounded-2xl border flex flex-col justify-between ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                          <div>
                            <h4 className="font-bold text-slate-900 dark:text-white flex items-center justify-between">
                              <span>{c.name}</span>
                              <span className="text-[10px] bg-[color:var(--surface-3)] dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded font-bold">
                                {count} products
                              </span>
                            </h4>
                            <p className="text-xs text-slate-500 mt-2">{c.description || "No description provided."}</p>
                          </div>

                          {user?.role === "owner" && (
                            <div className="mt-6 pt-3 border-t border-[color:var(--line-1)] dark:border-slate-800 flex justify-end space-x-2">
                              <button
                                onClick={() => {
                                  setCatForm({ name: c.name, description: c.description || "" });
                                  setShowCatModal(true);
                                }}
                                className="text-xs text-[color:var(--brand)] font-bold"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteCategory(c.id)}
                                className="text-xs text-rose-500 font-bold"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 5: CUSTOMER REGISTER */}
              {activeTab === "customers" && (
                <div className="space-y-4 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-md font-extrabold">Active Customer Registry</h3>
                      <p className="text-xs text-slate-500">Store phone numbers, local addresses, and credit balances</p>
                    </div>

                    <button
                      onClick={() => setShowCustModal(true)}
                      className="px-4 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded-xl flex items-center space-x-1.5 transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Register Customer</span>
                    </button>
                  </div>

                  <div className={`border rounded-2xl overflow-x-auto ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                    <table className="w-full min-w-[720px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-[color:var(--surface-3)] dark:bg-slate-800 text-slate-500 uppercase text-[10px] font-bold border-b border-[color:var(--line-2)] dark:border-slate-800">
                          <th className="p-4">Customer Name</th>
                          <th className="p-4">Phone Number</th>
                          <th className="p-4">Physical Address</th>
                          <th className="p-4">Total Purchases</th>
                          <th className="p-4">Outstanding Balances</th>
                          <th className="p-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[color:var(--line-1)] dark:divide-slate-800">
                        {filteredCustomersList.map(c => (
                          <tr key={c.id} className="hover:bg-[color:color-mix(in_srgb,var(--brand-dark)_5%,transparent)] dark:hover:bg-slate-800/40">
                            <td className="p-4 font-bold">{c.name}</td>
                            <td className="p-4 font-mono">{c.phone || "N/A"}</td>
                            <td className="p-4">{c.address || "Local Delivery / Walk-In"}</td>
                            <td className="p-4 font-bold">{c.purchaseCount} transactions</td>
                            <td className="p-4 font-extrabold">
                              {parseFloat(c.outstandingBalance) > 0 ? (
                                <span className="text-rose-600 font-bold">{parseFloat(c.outstandingBalance).toLocaleString()} CFA</span>
                              ) : (
                                <span className="text-green-600 font-bold">0 CFA</span>
                              )}
                            </td>
                            <td className="p-4 text-right space-x-2">
                              {user?.role === "owner" ? (
                                <button
                                  onClick={() => {
                                    setCustForm({
                                      name: c.name, phone: c.phone || "", address: c.address || "", outstandingBalance: c.outstandingBalance
                                    });
                                    setShowCustModal(true);
                                  }}
                                  className="text-xs text-[color:var(--brand)] font-bold"
                                >
                                  Edit
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">View Only</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 6: SUPPLIER REGISTRY */}
              {activeTab === "suppliers" && (
                <div className="space-y-4 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-md font-extrabold">Supplier Management Hub</h3>
                      <p className="text-xs text-slate-500">Dangote Distributors, Steel Assemblies, and Solar Import Warehouses</p>
                    </div>

                    {user?.role === "owner" && (
                      <button
                        onClick={() => setShowSupModal(true)}
                        className="px-4 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded-xl flex items-center space-x-1.5 transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Register Supplier</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredSuppliersList.map(s => (
                      <div key={s.id} className={`p-5 rounded-2xl border flex flex-col justify-between ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                        <div className="space-y-2">
                          <h4 className="font-extrabold text-[color:var(--brand-dark)] dark:text-white text-sm">{s.name}</h4>
                          <p className="text-xs text-slate-500">🏢 Address: {s.address || "No record"}</p>
                          <p className="text-xs font-mono">📞 Phone: {s.phone || "N/A"}</p>
                          <p className="text-xs">✉️ Email: {s.email || "N/A"}</p>
                          <p className="text-xs bg-[color:var(--surface-3)] dark:bg-slate-800 p-2.5 rounded-lg text-slate-600 dark:text-slate-300">
                            <strong>Supplied Lines:</strong> {s.productsSupplied || "Unclassified merchandise"}
                          </p>
                        </div>

                        {user?.role === "owner" && (
                          <div className="mt-4 pt-3 border-t border-[color:var(--line-1)] dark:border-slate-800 flex justify-end space-x-3">
                            <button
                              onClick={() => {
                                setSupForm({
                                  name: s.name, phone: s.phone || "", email: s.email || "", address: s.address || "", productsSupplied: s.productsSupplied || ""
                                });
                                setShowSupModal(true);
                              }}
                              className="text-xs text-[color:var(--brand)] font-bold"
                            >
                              Edit Supplier Details
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 7: SALES HISTORY & AUDIT LOG CHRONOLOGY */}
              {activeTab === "history" && (
                <div className="space-y-6 animate-fade-in">
                  
                  {/* TAB SWITCHER */}
                  <div className="flex border-b border-[color:var(--line-2)] dark:border-slate-800">
                    <button className="px-4 py-2 border-b-2 border-[color:var(--brand)] text-xs font-extrabold uppercase">
                      🧾 Invoices / Sales History
                    </button>
                  </div>

                  {/* Sales History list */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h4 className="text-xs font-extrabold uppercase text-slate-500">Complete POS Invoices List</h4>
                        <p className="text-[10px] text-slate-400">Transactions are stored permanently in audit records</p>
                      </div>

                    </div>

                    <div className={`border rounded-2xl overflow-x-auto ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-[color:var(--surface-3)] dark:bg-slate-800 text-slate-500 uppercase text-[10px] font-bold border-b border-[color:var(--line-2)] dark:border-slate-800">
                            <th className="p-4">Receipt Num</th>
                            <th className="p-4">Date & Time</th>
                            <th className="p-4">Terminal Cashier</th>
                            <th className="p-4">Customer</th>
                            <th className="p-4">Bill Total</th>
                            <th className="p-4">Net Profit</th>
                            <th className="p-4">Channel</th>
                            <th className="p-4 text-center">Status</th>
                            <th className="p-4 text-right">Reprints / Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[color:var(--line-1)] dark:divide-slate-800">
                          {filteredSalesList.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="p-8 text-center text-slate-400 italic">
                                No sales transactions matched your criteria.
                              </td>
                            </tr>
                          ) : (
                            filteredSalesList.map((sale) => {
                              const isVoid = sale.status === "Voided";
                              return (
                                <tr key={sale.id} className={`hover:bg-[color:color-mix(in_srgb,var(--brand-dark)_5%,transparent)] dark:hover:bg-slate-800/40 ${isVoid ? "opacity-60 bg-red-500/5" : ""}`}>
                                  <td className="p-4 font-bold font-mono text-[color:var(--brand)] dark:text-[color:var(--accent)]">
                                    {sale.receiptNumber}
                                  </td>
                                  <td className="p-4">
                                    {new Date(sale.saleDate).toLocaleString()}
                                  </td>
                                  <td className="p-4 capitalize font-semibold">{sale.cashierName}</td>
                                  <td className="p-4">{sale.customerName || "Walk-In Customer"}</td>
                                  <td className="p-4 font-black">{parseFloat(sale.totalAmount).toLocaleString()} CFA</td>
                                  
                                  {/* Net profit (Owner restricted) */}
                                  <td className="p-4 font-bold">
                                    {user.role === "owner" ? (
                                      <span className={parseFloat(sale.totalProfit) >= 0 ? "text-green-600" : "text-rose-600"}>
                                        {parseFloat(sale.totalProfit).toLocaleString()} CFA
                                      </span>
                                    ) : (
                                      <span className="text-[10px] text-slate-400 flex items-center">
                                        <ShieldAlert className="w-3.5 h-3.5 text-red-500 mr-0.5" /> Locked
                                      </span>
                                    )}
                                  </td>

                                  <td className="p-4">
                                    <span className="text-[10px] bg-[color:var(--surface-3)] dark:bg-slate-800 px-2 py-0.5 rounded font-bold">
                                      {sale.paymentMethod}
                                    </span>
                                  </td>

                                  <td className="p-4 text-center">
                                    <span className={`px-2 py-0.5 text-[10px] rounded font-black ${
                                      isVoid ? "bg-rose-100 text-rose-800" : "bg-green-100 text-green-800"
                                    }`}>
                                      {sale.status}
                                    </span>
                                  </td>

                                  <td className="p-4 text-right space-x-1.5 whitespace-nowrap">
                                    <button
                                      onClick={() => fetchReceiptDetails(sale.receiptNumber)}
                                      className="px-2 py-1 bg-[color:var(--surface-3)] hover:bg-[color:var(--surface-4)] text-[color:var(--brand-dark)] font-bold rounded text-[11px] transition"
                                    >
                                      Reprint 🖨️
                                    </button>

                                    {!isVoid && (
                                      <button
                                        onClick={() => handleVoidTransaction(sale.receiptNumber)}
                                        className="px-2 py-1 bg-rose-500 hover:bg-rose-700 text-white font-bold rounded text-[11px] transition"
                                        title="Void Transaction (Owner approval required)"
                                      >
                                        Void Sale
                                      </button>
                                    )}

                                    {user?.role === "owner" && sale.status === "Voided" && (
                                      <button
                                        onClick={() => handleDeleteInvoice(sale.id, sale.receiptNumber)}
                                        className="px-2 py-1 bg-red-600 hover:bg-red-800 text-white font-bold rounded text-[11px] transition"
                                        title="Permanently Destroy Invoice (Owner Action)"
                                      >
                                        Delete 🗑️
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* AUDIT LOG CHRONOLOGY SUB-GRID */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-6">
                    
                    {/* System Audit Trail */}
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <h4 className="text-xs font-black uppercase text-slate-500">System Security Audit trail</h4>
                        <span className="text-[10px] bg-red-100 text-red-800 px-2 py-0.5 rounded font-bold">Encrypted Logs</span>
                      </div>
                      
                      <div className={`border rounded-2xl p-4 max-h-[300px] overflow-y-auto space-y-2.5 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                        {auditLogs.map((log) => (
                          <div key={log.id} className="text-xs border-b border-[color:var(--line-1)] dark:border-slate-800 pb-2 space-y-1">
                            <div className="flex items-center justify-between font-bold">
                              <span className="text-[color:var(--brand)] dark:text-[color:var(--accent)]">{log.action}</span>
                              <span className="text-[10px] text-slate-400">{new Date(log.timestamp).toLocaleTimeString()}</span>
                            </div>
                            <p className="text-slate-600 dark:text-slate-300">{log.details}</p>
                            <p className="text-[10px] text-slate-500 uppercase font-semibold">
                              By: <span className="capitalize">{log.performedBy}</span> ({log.role}) • {new Date(log.timestamp).toLocaleDateString()}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Stock Movements Ledger */}
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <h4 className="text-xs font-black uppercase text-slate-500">Warehouse Stock Movement history</h4>
                        <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-bold">Traceability Logs</span>
                      </div>

                      <div className={`border rounded-2xl p-4 max-h-[300px] overflow-y-auto space-y-2.5 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                        {inventoryLogs.map((log) => {
                          const isNegative = log.quantity < 0;
                          return (
                            <div key={log.id} className="text-xs border-b border-[color:var(--line-1)] dark:border-slate-800 pb-2 flex justify-between items-start">
                              <div className="space-y-1">
                                <p className="font-bold text-slate-900 dark:text-white">{log.productName}</p>
                                <p className="text-[10px] text-slate-500">SKU: {log.productSku} • Reason: {log.reason}</p>
                                <p className="text-[10px] text-slate-400">By: {log.performedBy} • {new Date(log.createdAt).toLocaleString()}</p>
                              </div>
                              <span className={`px-2 py-1 rounded font-black font-mono text-[11px] flex-shrink-0 ${
                                isNegative ? "bg-rose-100 text-rose-800" : "bg-green-100 text-green-800"
                              }`}>
                                {isNegative ? "" : "+"}{log.quantity} {log.productUnit}s
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                  </div>

                </div>
              )}

              {/* TAB 8: EXCEL FILE IMPORT */}
              {activeTab === "excel" && (
                <div className="space-y-6 animate-fade-in">

                  {/* Header */}
                  <div className="relative overflow-hidden bg-gradient-to-br from-[color:var(--brand-dark)] via-[color:var(--brand)] to-[color:var(--brand-dark)] text-white p-6 rounded-2xl shadow-lg border border-[color:var(--brand)]">
                    <div className="absolute -top-8 -right-8 w-40 h-40 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none"></div>
                    <div className="absolute -bottom-10 -left-10 w-44 h-44 bg-blue-500/10 rounded-full blur-2xl pointer-events-none"></div>
                    <div className="relative flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1">
                        <h3 className="text-lg font-black tracking-tight">Excel Catalog Importer</h3>
                        <p className="text-xs text-slate-300 max-w-xl">
                          Upload a spreadsheet straight from your desktop. The importer auto-detects <strong className="text-white">.xlsx, .xls and .csv</strong> formats and matches your columns to product fields — no manual entry required.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[".xlsx", ".xls", ".csv"].map(ext => (
                          <span key={ext} className="text-[10px] font-black bg-white/10 text-white border border-white/20 px-2 py-1 rounded-md tracking-wider">
                            {ext}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                    {/* Left Column: File Drop Zone + Paste Fallback */}
                    <div className="lg:col-span-1 space-y-4">

                      {/* Drag & Drop File Zone */}
                      <div
                        onDrop={handleExcelDrop}
                        onDragOver={handleExcelDragOver}
                        onDragLeave={handleExcelDragLeave}
                        onClick={() => excelFileInputRef.current?.click()}
                        className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-6 transition-all duration-200 text-center select-none ${
                          excelDragOver
                            ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 scale-[1.02]"
                            : excelFileName
                              ? "border-[color:var(--brand)] bg-blue-50/60 dark:bg-[color:color-mix(in_srgb,var(--brand)_20%,transparent)]"
                              : "border-[color:var(--line-3)] dark:border-slate-700 bg-[color:var(--surface)] dark:bg-slate-900 hover:border-[color:var(--brand)] hover:bg-slate-50 dark:hover:bg-slate-900/60"
                        }`}
                      >
                        <input
                          ref={excelFileInputRef}
                          type="file"
                          accept=".xlsx,.xls,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/tab-separated-values"
                          onChange={handleExcelFileInput}
                          className="hidden"
                        />

                        {excelParsing ? (
                          <div className="space-y-3 py-4">
                            <Loader2 className="w-10 h-10 mx-auto text-[color:var(--brand)] animate-spin" />
                            <p className="text-xs font-bold text-[color:var(--brand)] dark:text-blue-400">Parsing spreadsheet…</p>
                            <p className="text-[10px] text-slate-500">Detecting columns & mapping fields</p>
                          </div>
                        ) : excelFileName ? (
                          <div className="space-y-3 py-2">
                            <div className="w-12 h-12 mx-auto bg-emerald-100 dark:bg-emerald-500/20 rounded-xl flex items-center justify-center">
                              <CheckCircle className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                            </div>
                            <div>
                              <p className="text-xs font-black text-slate-900 dark:text-white truncate max-w-full">{excelFileName}</p>
                              <p className="text-[10px] text-slate-500 mt-0.5">
                                {excelPreview.length} products ready • {excelDetectedHeaders.length} columns detected
                              </p>
                            </div>
                            <div className="pt-2 space-x-2 flex justify-center">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  excelFileInputRef.current?.click();
                                }}
                                className="text-[10px] font-bold text-[color:var(--brand)] dark:text-blue-400 underline"
                              >
                                Replace file
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  resetExcelState();
                                }}
                                className="text-[10px] font-bold text-rose-500 underline"
                              >
                                Clear
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3 py-4">
                            <div className="w-14 h-14 mx-auto bg-[color:color-mix(in_srgb,var(--brand)_10%,transparent)] dark:bg-[color:color-mix(in_srgb,var(--brand)_30%,transparent)] rounded-2xl flex items-center justify-center">
                              <FileUp className="w-7 h-7 text-[color:var(--brand)] dark:text-blue-400" />
                            </div>
                            <div>
                              <p className="text-sm font-black text-slate-900 dark:text-white">
                                {excelDragOver ? "Release to upload" : "Drop your Excel file here"}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-1">
                                or <span className="text-[color:var(--brand)] dark:text-blue-400 font-bold underline">click to browse</span>
                              </p>
                            </div>
                            <div className="flex items-center justify-center gap-2 text-[10px] text-slate-400">
                              <Files className="w-3 h-3" />
                              <span>Supports Microsoft Excel & CSV exports</span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Secondary actions */}
                      <div className="flex items-center gap-2">
                        <button
                          onClick={loadSampleExcelTemplate}
                          className="flex-1 text-[10px] bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-extrabold px-2 py-2 rounded-lg border border-emerald-500/30 transition uppercase tracking-wider"
                        >
                          Load Sample
                        </button>
                        <button
                          onClick={() => setShowPasteToggle(v => !v)}
                          className="flex-1 text-[10px] bg-[color:var(--surface-3)] hover:bg-[color:var(--surface-4)] dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-extrabold px-2 py-2 rounded-lg border border-[color:var(--line-3)] dark:border-slate-700 transition uppercase tracking-wider"
                        >
                          Or Paste CSV
                        </button>
                      </div>

                      {/* Collapsible Paste fallback */}
                      {showPasteToggle && (
                        <div className="space-y-2 p-3 bg-[color:var(--surface-2)] dark:bg-slate-900/60 rounded-xl border border-[color:var(--line-2)] dark:border-slate-800">
                          <label className="text-[10px] font-black uppercase text-slate-500">Paste CSV / TSV rows:</label>
                          <textarea
                            rows={6}
                            value={excelPasteText}
                            onChange={(e) => setExcelPasteText(e.target.value)}
                            placeholder={`Product Name\tCategory\tCost Price\tSelling Price\tQuantity\tBarcode\tSKU\tSupplier\tUnit\nDangote Cement\tBuilding Materials\t5000\t5800\t150\t5012345678901\tCEM-D42\tDangote\tBag`}
                            className="w-full bg-[color:var(--surface)] dark:bg-slate-900 border border-[color:var(--line-3)] dark:border-slate-700 text-[11px] p-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-[color:var(--brand)] font-mono whitespace-pre overflow-x-auto"
                          ></textarea>
                          <button
                            onClick={handleExcelPasteParse}
                            className="w-full text-center py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white font-bold text-[10px] rounded-lg uppercase tracking-wider transition cursor-pointer"
                          >
                            Analyze Pasted Rows
                          </button>
                        </div>
                      )}

                      {/* Column Mapping Legend */}
                      {excelMappedHeaders.length > 0 && (
                        <div className="p-3 bg-[color:var(--surface)] dark:bg-slate-900/60 rounded-xl border border-[color:var(--line-2)] dark:border-slate-800 space-y-2">
                          <p className="text-[10px] font-black uppercase text-slate-500">Auto-Mapped Fields</p>
                          <div className="flex flex-wrap gap-1">
                            {excelMappedHeaders.map((m) => (
                              <span
                                key={m.field}
                                title={m.matched ? `Matched to column "${m.matched}"` : "Column not found in spreadsheet"}
                                className={`inline-flex items-center gap-1 text-[9px] font-bold px-2 py-1 rounded-md border ${
                                  m.matched
                                    ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                                    : "bg-[color:var(--surface-3)] dark:bg-slate-800 border-[color:var(--line-3)] dark:border-slate-700 text-slate-400"
                                }`}
                              >
                                {m.matched ? <Check className="w-2.5 h-2.5" /> : <XCircle className="w-2.5 h-2.5" />}
                                <span className="capitalize">{m.field.replace(/([A-Z])/g, " $1")}</span>
                              </span>
                            ))}
                          </div>
                          <p className="text-[10px] text-slate-500 pt-1">
                            {excelMappedHeaders.filter(m => m.matched).length} of {excelMappedHeaders.length} fields auto-detected. Missing fields will be auto-generated (SKU, barcode) or defaulted (category, unit).
                          </p>
                        </div>
                      )}

                    </div>

                    {/* Right Column: Preview + Validation + Commit */}
                    <div className="lg:col-span-2 space-y-4">

                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <h4 className="text-xs font-black uppercase text-slate-500">
                          Spreadsheet Preview <span className="text-[color:var(--brand)] dark:text-blue-400">({excelPreview.length} rows)</span>
                        </h4>
                        <div className="flex items-center gap-2">
                          {excelErrors.length > 0 && (
                            <span className="text-[10px] bg-rose-100 text-rose-800 font-extrabold px-2 py-1 rounded border border-rose-300 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              {excelErrors.length} warnings
                            </span>
                          )}
                          {excelPreview.length > 0 && excelErrors.filter(e => !e.toLowerCase().includes("warning")).length === 0 && (
                            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2 py-1 rounded border border-emerald-300 flex items-center gap-1">
                              <CheckCircle className="w-3 h-3" />
                              Ready to import
                            </span>
                          )}
                        </div>
                      </div>

                      {excelErrors.length > 0 && (
                        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl space-y-1 max-h-32 overflow-y-auto">
                          {excelErrors.map((err, errIdx) => (
                            <p key={errIdx} className="flex items-start gap-1">
                              <span className="text-red-500 font-black">•</span>
                              <span>{err}</span>
                            </p>
                          ))}
                        </div>
                      )}

                      <div className={`border rounded-2xl overflow-x-auto max-h-96 overflow-y-auto ${darkMode ? "bg-slate-900 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                        <table className="w-full min-w-[720px] text-left text-xs border-collapse">
                          <thead className="sticky top-0 z-10">
                            <tr className="bg-[color:var(--surface-2)] dark:bg-slate-800 text-slate-500 uppercase text-[9px] font-black border-b border-[color:var(--line-2)] dark:border-slate-700">
                              <th className="p-2.5">Product Name</th>
                              <th className="p-2.5">Category</th>
                              <th className="p-2.5">Brand</th>
                              <th className="p-2.5 text-right">Cost</th>
                              <th className="p-2.5 text-right">Sell</th>
                              <th className="p-2.5 text-center">Qty</th>
                              <th className="p-2.5">SKU / Barcode</th>
                              <th className="p-2.5">Supplier</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[color:var(--line-1)] dark:divide-slate-800 text-[11px]">
                            {excelPreview.length === 0 ? (
                              <tr>
                                <td colSpan={8} className="p-12 text-center text-slate-400 italic">
                                  <FileSpreadsheet className="w-10 h-10 mx-auto mb-3 text-slate-300" />
                                  <p className="font-bold text-slate-500 dark:text-slate-400">No data loaded yet</p>
                                  <p className="text-[10px] mt-1">Upload an Excel file on the left, or paste CSV rows.</p>
                                </td>
                              </tr>
                            ) : (
                              excelPreview.map((item, idx) => (
                                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                                  <td className="p-2.5 font-bold truncate max-w-[180px]">{item.name}</td>
                                  <td className="p-2.5 text-slate-600 dark:text-slate-400">{item.category}</td>
                                  <td className="p-2.5 text-slate-600 dark:text-slate-400">{item.brand || "—"}</td>
                                  <td className="p-2.5 text-right font-mono text-amber-700 dark:text-amber-400">{Number(item.costPrice).toLocaleString()}</td>
                                  <td className="p-2.5 text-right font-mono font-bold text-[color:var(--brand)] dark:text-blue-400">{Number(item.sellingPrice).toLocaleString()}</td>
                                  <td className="p-2.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{item.quantity}</td>
                                  <td className="p-2.5 font-mono text-[9px]">
                                    <p>{item.sku}</p>
                                    <p className="text-slate-400">{item.barcode}</p>
                                  </td>
                                  <td className="p-2.5 truncate max-w-[120px] text-slate-600 dark:text-slate-400">{item.supplier || "—"}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      {excelPreview.length > 0 && (
                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[color:var(--line-2)] dark:border-slate-800">
                          <div className="text-xs text-slate-500">
                            <span className="font-bold text-slate-800 dark:text-slate-200">{excelPreview.length}</span> products ready to commit
                            {excelPreview.length > 0 && (
                              <span> • Est. value: <strong className="text-[color:var(--brand)] dark:text-blue-400">{excelPreview.reduce((s, i) => s + Number(i.sellingPrice) * Number(i.quantity), 0).toLocaleString()} CFA</strong></span>
                            )}
                          </div>
                          <button
                            onClick={handleExcelImportSubmit}
                            disabled={excelImporting}
                            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow transition cursor-pointer flex items-center gap-2"
                          >
                            {excelImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            {excelImporting ? "Saving…" : `Import ${excelPreview.length} Products`}
                          </button>
                        </div>
                      )}

                    </div>

                  </div>

                </div>
              )}

              {/* TAB 9: BACKUP & DATABASE SYSTEM SETTINGS */}
              {activeTab === "backup" && (
                <div className="space-y-6 animate-fade-in">
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    
                    {/* Database parameters block */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-4 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <h4 className="text-sm font-bold text-[color:var(--brand-dark)] dark:text-white uppercase tracking-wider">Database Security Backup</h4>
                      <p className="text-xs text-slate-500">
                        Download a complete copy of your shop's data: products, stock, customers, suppliers, every sale with its items, staff accounts (passwords stay scrambled) and logs. Do this at the end of every day and keep the file on a USB drive or your email. It can be restored here at any time.
                      </p>

                      <div className="p-4 bg-[color:var(--surface-2)] dark:bg-slate-800/40 rounded-xl space-y-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Last Local Export:</span>
                          <span className="font-bold">{lastBackupDate}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Backup State:</span>
                          <span className={`font-bold px-1.5 py-0.5 rounded text-[10px] ${backupNotice ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"}`}>
                            {backupNotice ? "PENDING" : "SECURED TODAY"}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 flex flex-col sm:flex-row gap-3">
                        <button
                          onClick={handleBackupDatabase}
                          className="flex-1 text-center py-2.5 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold rounded-xl transition flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          <span>Download JSON Backup</span>
                        </button>

                        <label className="flex-1 text-center py-2.5 bg-[color:var(--surface-3)] hover:bg-[color:var(--surface-4)] text-[color:var(--brand-dark)] text-xs font-bold rounded-xl border border-[color:var(--line-3)] transition flex items-center justify-center space-x-2 cursor-pointer">
                          <Upload className="w-4 h-4" />
                          <span>Upload / Restore</span>
                          <input
                            type="file"
                            accept=".json"
                            onChange={handleRestoreDatabase}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Start fresh block */}
                    <div className={`p-6 rounded-2xl border shadow-sm space-y-4 ${darkMode ? "bg-slate-900/60 border-slate-800" : "bg-[color:var(--surface)] border-[color:var(--line-2)]"}`}>
                      <h4 className="text-sm font-bold text-rose-600 uppercase tracking-wider">Start Fresh</h4>
                      <p className="text-xs text-slate-500">
                        Finished testing? Remove all practice products, sales, customers and logs before you open for real business. Your staff accounts are kept.
                      </p>

                      <div className="bg-rose-50 border border-rose-100 p-4 rounded-xl text-rose-800 text-xs">
                        <p className="font-bold">⚠️ This cannot be undone</p>
                        <p className="mt-1">Download a backup first. You will be asked to type ERASE to confirm.</p>
                      </div>

                      <div className="pt-2">
                        <button
                          onClick={handleEraseBusinessData}
                          className="w-full text-center py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Database className="w-4 h-4" />
                          <span>Erase All Business Data</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {user && <UsersPanel currentUserId={user.id} />}

                  {/* Business profile: owner edits name, logo, address, phone... and everything updates */}
                  <BusinessSettingsPanel biz={biz} onSaved={handleBizSaved} />

                </div>
              )}

              {/* Phone only: always-visible cart summary on the POS screen */}
              {activeTab === "pos" && posCart.length > 0 && !cartInView && (
                <div className="md:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-gradient-to-t from-black/30 to-transparent pointer-events-none">
                  <button
                    type="button"
                    onClick={() => document.getElementById("pos-cart")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    className="pointer-events-auto w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[color:var(--brand-dark)] text-white shadow-2xl ring-1 ring-white/20 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-sm font-bold">
                      <ShoppingCart className="w-5 h-5" />
                      {posCart.reduce((sum, i) => sum + i.quantity, 0)} item(s)
                    </span>
                    <span className="flex items-center gap-2 text-sm font-extrabold">
                      {cartTotal.toLocaleString()} CFA
                      <span className="px-3 py-1 rounded-lg bg-[#FFC107] text-[#08387F] text-xs font-black uppercase tracking-wide">View cart</span>
                    </span>
                  </button>
                </div>
              )}

            </main>

          </div>

          {/* SYSTEM FOOTER STICKY STATUS BAR */}
          <footer className="bg-slate-900 text-slate-400 text-xs py-2 border-t border-slate-800 px-4">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between text-[11px] gap-2">
              <div className="flex items-center space-x-3">
                <span className="flex items-center text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 mr-1.5 animate-pulse"></span>
                  <span>Database Connected</span>
                </span>
                <span className="text-slate-600">|</span>
                <span>Active Terminal: <strong>{biz.terminalName}</strong></span>
              </div>
              <div className="hidden md:block font-mono text-slate-500 truncate">
                Designed for {biz.businessName} • Offline First Priority
              </div>
            </div>
          </footer>

        </div>
      )}

      {/* ================= MODALS & POPUPS ================= */}

      {/* MODAL 1: VIEWING RECEIPT (58mm, 80mm, A4 format) — portaled to body so @media print can isolate it */}
      {viewingReceipt && mounted && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/80 backdrop-blur-sm receipt-modal-overlay">
          <div className="bg-[color:var(--surface)] text-slate-900 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col justify-between max-h-[90vh] receipt-modal-card">
            
            {/* Header selection of format */}
            <div className="p-3 sm:p-4 bg-[color:var(--brand-dark)] text-white flex flex-wrap items-center justify-between gap-2 receipt-modal-header">
              <div className="min-w-0 basis-full sm:basis-auto">
                <h3 className="text-sm font-bold uppercase tracking-wider">POS Receipt Terminal Reprinter</h3>
                <p className="text-[11px] text-slate-300">Invoice: #{viewingReceipt.sale.receiptNumber}</p>
              </div>

              <div className="flex items-center space-x-2">
                {/* Print trigger */}
                <button
                  onClick={() => {
                    window.print();
                  }}
                  className="px-2.5 py-1 bg-[color:var(--brand)] hover:bg-emerald-600 text-white font-bold text-xs rounded transition flex items-center space-x-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>

                <div className="flex bg-slate-900 p-0.5 rounded border border-slate-700">
                  {["58", "80", "A4"].map((type) => (
                    <button
                      key={type}
                      onClick={() => setReceiptType(type as any)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        receiptType === type ? "bg-[color:var(--brand)] text-white" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {type}mm
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => setViewReceipt(null)}
                  className="p-1 hover:bg-white/15 rounded text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scoped CSS to isolate print spool to exactly 1 copy of the active receipt layout */}
            <style jsx global>{`
              @media print {
                /* Modal is portaled to <body>; hide every other body child so only the receipt prints */
                body > *:not(.receipt-modal-overlay) {
                  display: none !important;
                }

                html, body {
                  background: #fff !important;
                  height: auto !important;
                  overflow: visible !important;
                }

                /* Overlay becomes the full printed page — white, no backdrop */
                .receipt-modal-overlay {
                  position: fixed !important;
                  inset: 0 !important;
                  display: flex !important;
                  align-items: flex-start !important;
                  justify-content: center !important;
                  background: #fff !important;
                  backdrop-filter: none !important;
                  padding: 0 !important;
                  margin: 0 !important;
                  overflow: visible !important;
                }

                /* Hide the modal's interactive chrome */
                .receipt-modal-header,
                .receipt-modal-footer {
                  display: none !important;
                }

                /* Card: no chrome, natural height */
                .receipt-modal-card {
                  border: none !important;
                  box-shadow: none !important;
                  max-width: 100% !important;
                  width: 100% !important;
                  max-height: none !important;
                  height: auto !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  background: #fff !important;
                  display: block !important;
                }

                /* The receipt paper itself */
                #printable-receipt-region {
                  background: #fff !important;
                  padding: 6mm !important;
                  margin: 0 !important;
                  display: flex !important;
                  justify-content: center !important;
                  overflow: visible !important;
                  height: auto !important;
                }

                @page {
                  size: auto;
                  margin: 6mm;
                }
              }
            `}</style>

            {/* Simulated Receipt content drawer */}
            <div id="printable-receipt-region" className="p-6 overflow-y-auto bg-[color:var(--surface-3)] flex justify-center text-left">
              
              {/* 58mm printer emulation */}
              {receiptType === "58" && (
                <div className="bg-[color:var(--surface)] p-4 shadow border border-[color:var(--line-3)] w-[240px] font-mono text-[10px] space-y-4 text-slate-800">
                  <div className="text-center space-y-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bizLogo} alt={biz.businessName} className="w-14 h-14 mx-auto object-contain" draggable={false} />
                    <h5 className="font-extrabold text-xs uppercase">{biz.businessName}</h5>
                    {bizAddr.map((line, i) => <p key={i} className="text-[8px]">{line}</p>)}
                    {biz.phone && <p className="text-[8px]">Tel: {biz.phone}</p>}
                  </div>

                  <div className="border-t border-b border-dashed border-slate-400 py-1.5 space-y-1 text-[9px]">
                    <p>Receipt: #{viewingReceipt.sale.receiptNumber}</p>
                    <p>Date: {new Date(viewingReceipt.sale.saleDate).toLocaleDateString()}</p>
                    <p>Cashier: {viewingReceipt.sale.cashierName}</p>
                    <p>Client: {viewingReceipt.sale.customerName || "Walk-In"}</p>
                  </div>

                  <div className="space-y-1 text-[9px]">
                    <div className="flex justify-between font-bold border-b border-[color:var(--line-2)] pb-1">
                      <span>Item</span>
                      <span>Qty x Price</span>
                    </div>
                    {viewingReceipt.items.map((item, idx) => (
                      <div key={idx} className="space-y-0.5">
                        <p className="truncate font-bold">{item.productName}</p>
                        <div className="flex justify-between pl-2 text-slate-600">
                          <span>{item.quantity} x {parseFloat(item.sellingPrice).toLocaleString()}</span>
                          <span>{parseFloat(item.subtotal).toLocaleString()} CFA</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-dashed border-slate-400 pt-1.5 space-y-1 text-right text-[9px]">
                    {parseFloat(viewingReceipt.sale.discountAmount) > 0 && (
                      <p>Discount: -{parseFloat(viewingReceipt.sale.discountAmount).toLocaleString()} CFA</p>
                    )}
                    <p className="font-extrabold text-xs">Total: {parseFloat(viewingReceipt.sale.totalAmount).toLocaleString()} CFA</p>
                    <p className="text-[8px] text-slate-500">Method: {viewingReceipt.sale.paymentMethod}</p>
                  </div>

                  <div className="text-center pt-3 border-t border-dashed border-[color:var(--line-3)] text-[8px] space-y-1 text-slate-500">
                    <p>{biz.receiptFooter.trim() || "Thank You For Your Patronage!"}</p>
                    <p>*** Offline First System ***</p>
                  </div>
                </div>
              )}

              {/* 80mm printer emulation */}
              {receiptType === "80" && (
                <div className="bg-[color:var(--surface)] p-6 shadow border border-[color:var(--line-3)] w-[320px] font-mono text-xs space-y-4 text-slate-800">
                  <div className="text-center space-y-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bizLogo} alt={biz.businessName} className="w-20 h-20 mx-auto object-contain" draggable={false} />
                    <h5 className="font-black text-sm uppercase tracking-wide text-slate-950">{biz.businessName}</h5>
                    {bizAddr.map((line, i) => <p key={i} className="text-[10px]">{line}</p>)}
                    {biz.phone && <p className="text-[10px]">Phone: {biz.phone}</p>}
                    {biz.email && <p className="text-[10px]">{biz.email}</p>}
                    <p className="text-[10px] text-slate-400">--- ORIGINAL RECEIPT ---</p>
                  </div>

                  <div className="border-t border-b border-dashed border-slate-400 py-2 space-y-1 text-[11px]">
                    <p><strong>Receipt No:</strong> {viewingReceipt.sale.receiptNumber}</p>
                    <p><strong>Date/Time:</strong> {new Date(viewingReceipt.sale.saleDate).toLocaleString()}</p>
                    <p><strong>Cashier:</strong> <span className="capitalize">{viewingReceipt.sale.cashierName}</span></p>
                    <p><strong>Customer:</strong> {viewingReceipt.sale.customerName || "Walk-In Customer"}</p>
                    <p><strong>Status:</strong> <span className="font-bold">{viewingReceipt.sale.status.toUpperCase()}</span></p>
                  </div>

                  <div className="space-y-2 text-[11px]">
                    <div className="flex justify-between font-bold border-b border-[color:var(--line-3)] pb-1.5 text-slate-900">
                      <span>Purchased Line Item</span>
                      <span>Total CFA</span>
                    </div>
                    {viewingReceipt.items.map((item, idx) => (
                      <div key={idx} className="space-y-0.5">
                        <p className="font-bold text-slate-900">{item.productName}</p>
                        <div className="flex justify-between pl-2 text-slate-500 text-[10px]">
                          <span>{item.quantity} units x {parseFloat(item.sellingPrice).toLocaleString()} CFA</span>
                          <span>{parseFloat(item.subtotal).toLocaleString()} CFA</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-dashed border-slate-400 pt-2 space-y-1 text-right text-[11px]">
                    {parseFloat(viewingReceipt.sale.discountAmount) > 0 && (
                      <p>Over-bill Discount: -{parseFloat(viewingReceipt.sale.discountAmount).toLocaleString()} CFA</p>
                    )}
                    <p className="font-extrabold text-sm text-slate-950">Grand Total: {parseFloat(viewingReceipt.sale.totalAmount).toLocaleString()} CFA</p>
                    <p className="text-[10px] text-slate-500">Payment method: <strong>{viewingReceipt.sale.paymentMethod}</strong></p>
                  </div>

                  {/* QR Code placeholder */}
                  <div className="pt-4 flex flex-col items-center justify-center space-y-1 text-center">
                    <div className="w-20 h-20 bg-[color:var(--surface-3)] border border-[color:var(--line-2)] flex items-center justify-center text-[10px] text-slate-400 font-bold p-1">
                      [ QR BARCODE ]
                    </div>
                    <p className="text-[8px] text-slate-400 mt-1 font-mono">Scan for warranty verification</p>
                  </div>

                  <div className="text-center pt-3 border-t border-dashed border-[color:var(--line-3)] text-[10px] text-slate-500">
                    <p className="font-bold">{biz.receiptFooter.trim() || "Thank You For Your Trust!"}</p>
                    {bizProducts.length > 0 && <p>{bizProducts.slice(0, 4).join(" • ")}</p>}
                    <p className="text-[8px]">Powered by Offline-First POS</p>
                  </div>
                </div>
              )}

              {/* A4 Invoice format */}
              {receiptType === "A4" && (
                <div className="bg-[color:var(--surface)] p-8 shadow border border-[color:var(--line-3)] w-full max-w-xl text-slate-800 space-y-6">
                  
                  {/* Header Row logo */}
                  <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-3 sm:gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={bizLogo} alt={biz.businessName} className="w-16 h-16 sm:w-20 sm:h-20 object-contain flex-shrink-0" draggable={false} />
                      <div className="border-l-2 border-[#08387F] pl-3">
                        <h4 className="text-lg font-black uppercase text-[color:var(--brand-dark)] leading-tight">{biz.businessName}</h4>
                        {bizAddr.map((line, i) => <p key={i} className={`text-xs text-slate-500 ${i === 0 ? "mt-0.5" : ""}`}>{line}</p>)}
                        {biz.phone && <p className="text-xs text-slate-500">Tel: {biz.phone}</p>}
                        {biz.email && <p className="text-xs text-slate-500">{biz.email}</p>}
                        {biz.tagline && <p className="text-[10px] text-[#08387F] font-bold uppercase tracking-wider mt-1">{biz.tagline}</p>}
                      </div>
                    </div>
                    <div className="sm:text-right">
                      <span className="text-xl font-extrabold uppercase text-[color:var(--brand)]">TAX INVOICE</span>
                      <p className="text-xs font-mono mt-1"># {viewingReceipt.sale.receiptNumber}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 border-t border-[color:var(--line-2)] pt-4 text-xs">
                    <div>
                      <span className="text-slate-400 font-bold uppercase text-[9px] block">Invoice To:</span>
                      <strong>{viewingReceipt.sale.customerName || "Walk-In Customer"}</strong>
                      <p className="text-slate-500 mt-1">Address: Local Delivery / General Merchandise</p>
                    </div>
                    <div>
                      <span className="text-slate-400 font-bold uppercase text-[9px] block">Invoice Details:</span>
                      <p>Date: {new Date(viewingReceipt.sale.saleDate).toLocaleDateString()}</p>
                      <p>Time: {new Date(viewingReceipt.sale.saleDate).toLocaleTimeString()}</p>
                      <p>Cashier Name: <span className="capitalize">{viewingReceipt.sale.cashierName}</span></p>
                    </div>
                  </div>

                  {/* Items list */}
                  <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[color:var(--brand-dark)] text-white uppercase text-[10px] font-bold">
                        <th className="p-2">Item Description</th>
                        <th className="p-2 text-center">Unit Price</th>
                        <th className="p-2 text-center">Quantity</th>
                        <th className="p-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[color:var(--line-2)]">
                      {viewingReceipt.items.map((item, idx) => (
                        <tr key={idx}>
                          <td className="p-2">
                            <span className="font-bold">{item.productName}</span>
                          </td>
                          <td className="p-2 text-center font-mono">{parseFloat(item.sellingPrice).toLocaleString()} CFA</td>
                          <td className="p-2 text-center">{item.quantity}</td>
                          <td className="p-2 text-right font-mono font-bold">{parseFloat(item.subtotal).toLocaleString()} CFA</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>

                  {/* Totals */}
                  <div className="border-t border-[color:var(--line-2)] pt-4 flex justify-end text-xs">
                    <div className="w-64 space-y-1.5 text-right font-mono">
                      {parseFloat(viewingReceipt.sale.discountAmount) > 0 && (
                        <div className="flex justify-between text-slate-500">
                          <span>Discount given:</span>
                          <span>-{parseFloat(viewingReceipt.sale.discountAmount).toLocaleString()} CFA</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm font-extrabold border-t border-[color:var(--line-3)] pt-1 text-slate-900">
                        <span>Invoice Total:</span>
                        <span>{parseFloat(viewingReceipt.sale.totalAmount).toLocaleString()} CFA</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-2">Payment Method: <strong>{viewingReceipt.sale.paymentMethod}</strong></p>
                    </div>
                  </div>

                  <div className="text-center pt-6 border-t border-[color:var(--line-2)] text-[10px] text-slate-400 font-mono space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bizLogo} alt={biz.businessName} className="w-12 h-12 mx-auto object-contain opacity-90" draggable={false} />
                    <p>This invoice is electronically certified. No signature is required.</p>
                    <p className="font-bold text-slate-600">{footerMessage(biz)}</p>
                  </div>

                </div>
              )}

            </div>

            {/* Footer with void buttons and dismiss */}
            <div className="p-4 bg-[color:var(--surface-2)] border-t border-[color:var(--line-2)] flex justify-between items-center receipt-modal-footer">
              <div className="flex space-x-2">
                {viewingReceipt.sale.status !== "Voided" && user?.role === "owner" && (
                  <button
                    onClick={() => handleVoidTransaction(viewingReceipt.sale.receiptNumber)}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl transition"
                  >
                    Void Transaction 🚫
                  </button>
                )}

                {user?.role === "owner" && viewingReceipt.sale.status === "Voided" && (
                  <button
                    onClick={() => handleDeleteInvoice(viewingReceipt.sale.id, viewingReceipt.sale.receiptNumber)}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-800 text-white font-bold text-xs rounded-xl transition"
                    title="Permanently Destroy Sales Log"
                  >
                    Delete Permanently 🗑️
                  </button>
                )}
              </div>

              <button
                onClick={() => setViewReceipt(null)}
                className="px-4 py-2 bg-[color:var(--brand-dark)] hover:bg-[color:var(--brand)] text-white font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Dismiss Reprinter
              </button>
            </div>

          </div>
        </div>,
        document.body
      )}

      {/* MODAL 2: QUICK RESTOCK FORM +/- */}
      {selectedRestockProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-[color:var(--surface)] text-slate-950 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden my-auto">
            
            <div className="p-4 bg-[color:var(--brand-dark)] text-white flex justify-between items-center">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">Quick Stock Adjustment</h3>
                <h4 className="text-sm font-bold truncate max-w-[280px]">{selectedRestockProduct.name}</h4>
              </div>
              <button
                onClick={() => setSelectedRestockProduct(null)}
                className="p-1 hover:bg-white/10 rounded"
              >
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <form onSubmit={handleStockAdjustmentSubmit} className="p-6 space-y-4">
              
              <div className="p-3 bg-[color:var(--surface-2)] rounded-xl text-xs space-y-1.5 border border-[color:var(--line-2)] text-slate-800">
                <p><strong>Current In Stock:</strong> {selectedRestockProduct.quantity} {selectedRestockProduct.unit}s</p>
                <p><strong>SKU Barcode:</strong> {selectedRestockProduct.sku} ({selectedRestockProduct.barcode})</p>
                <p><strong>Safety Threshold:</strong> {selectedRestockProduct.minStockLevel} {selectedRestockProduct.unit}s</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Adjustment Type</label>
                  <select
                    value={restockType}
                    onChange={(e) => setRestockType(e.target.value)}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs font-bold text-slate-800"
                  >
                    <option value="Stock In">📥 Stock In (Suppliers Restock)</option>
                    <option value="Damaged">⚠️ Damaged Goods (Inventory Drop)</option>
                    <option value="Returned">Returned Goods (Restored)</option>
                    <option value="Manual Adjustment">Manual Adjustment</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Quantity ({selectedRestockProduct.unit}s)</label>
                  <input
                    type="number"
                    min="1"
                    value={restockQty}
                    onChange={(e) => setRestockQty(parseInt(e.target.value) || 1)}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs font-bold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Reason for Adjustment</label>
                <textarea
                  rows={2}
                  value={restockReason}
                  onChange={(e) => setRestockReason(e.target.value)}
                  placeholder="e.g. Received shipment container Dangote Cement Cargo"
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] text-xs p-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-[color:var(--brand)]"
                ></textarea>
              </div>

              <div className="pt-2 flex space-x-2">
                <button
                  type="button"
                  onClick={() => setSelectedRestockProduct(null)}
                  className="w-1/2 py-2.5 text-center text-slate-500 bg-[color:var(--surface-3)] hover:bg-[color:var(--surface-4)] font-bold text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={restockLoading}
                  className="w-1/2 py-2.5 text-center text-white bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  {restockLoading ? "Saving logs..." : "Apply Adjustment"}
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* MODAL 3: ADD/EDIT PRODUCT MODAL */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-[color:var(--surface)] text-slate-950 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden my-auto">
            
            <div className="p-4 bg-[color:var(--brand-dark)] text-white flex justify-between items-center">
              <h3 className="text-sm font-bold uppercase tracking-wider">Product Registration Panel</h3>
              <button
                onClick={() => setShowProductModal(false)}
                className="p-1 hover:bg-white/10 rounded"
              >
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <form onSubmit={handleCreateProductSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {productFormError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg">
                  {productFormError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Product Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Dangote Cement 42.5R (50kg Bag)"
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">SKU Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CEM-D42"
                    value={productForm.sku}
                    onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Barcode / UPC *</label>
                  <div className="flex space-x-1">
                    <input
                      type="text"
                      required
                      placeholder="e.g. 5012345678901"
                      value={productForm.barcode}
                      onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })}
                      className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setProductForm({ ...productForm, barcode: Math.floor(100000000000 + Math.random() * 900000000000).toString() })}
                      className="px-2 py-1 bg-[color:var(--surface-3)] border border-[color:var(--line-3)] text-[10px] font-bold text-slate-600 rounded"
                    >
                      Gen
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Category Group</label>
                  <select
                    value={productForm.categoryId}
                    onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  >
                    <option value="">General Merchandise</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Brand Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Dangote, Haojin, Samsung"
                    value={productForm.brand}
                    onChange={(e) => setProductForm({ ...productForm, brand: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Registered Supplier</label>
                  <select
                    value={productForm.supplierId}
                    onChange={(e) => setProductForm({ ...productForm, supplierId: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  >
                    <option value="">No Supplier Assigned</option>
                    {suppliers.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Measurement Unit</label>
                  <select
                    value={productForm.unit}
                    onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  >
                    <option value="Bag">Bag</option>
                    <option value="Piece">Piece</option>
                    <option value="Set">Set</option>
                    <option value="Kg">Kg</option>
                    <option value="Roll">Roll</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Cost Price (CFA) *</label>
                  <input
                    type="number"
                    required
                    placeholder="e.g. 5000"
                    value={productForm.costPrice}
                    onChange={(e) => setProductForm({ ...productForm, costPrice: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Selling Price (CFA) *</label>
                  <input
                    type="number"
                    required
                    placeholder="e.g. 5800"
                    value={productForm.sellingPrice}
                    onChange={(e) => setProductForm({ ...productForm, sellingPrice: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Initial warehouse Quantity</label>
                  <input
                    type="number"
                    placeholder="e.g. 100"
                    value={productForm.quantity}
                    onChange={(e) => setProductForm({ ...productForm, quantity: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Safety Threshold Level</label>
                  <input
                    type="number"
                    placeholder="e.g. 10"
                    value={productForm.minStockLevel}
                    onChange={(e) => setProductForm({ ...productForm, minStockLevel: e.target.value })}
                    className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Brief Description</label>
                <textarea
                  rows={2}
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  placeholder="Additional physical specifications..."
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] text-xs p-2 rounded-lg"
                ></textarea>
              </div>

              <div className="pt-3 flex space-x-2">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="w-1/2 py-2.5 text-center text-slate-500 bg-[color:var(--surface-3)] hover:bg-[color:var(--surface-4)] font-bold text-xs rounded-xl"
                >
                  Discard
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2.5 text-center text-white bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Save Product Record
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

      {/* MODAL 4: ADD CATEGORY */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-[color:var(--surface)] text-slate-950 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden my-auto animate-zoom-in">
            
            <div className="p-4 bg-[color:var(--brand-dark)] text-white flex justify-between items-center">
              <h3 className="text-xs font-black uppercase tracking-wider">New Category Group</h3>
              <button onClick={() => setShowCatModal(false)}>
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <form onSubmit={handleCreateCategorySubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Spare Parts"
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={catForm.description}
                  onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] text-xs p-2 rounded-lg"
                ></textarea>
              </div>

              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCatModal(false)}
                  className="w-1/2 py-2 text-xs font-bold bg-[color:var(--surface-3)] rounded-lg text-slate-500"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2 text-xs font-bold text-white bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] rounded-lg transition cursor-pointer"
                >
                  Save Group
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* MODAL 5: ADD CUSTOMER */}
      {showCustModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-[color:var(--surface)] text-slate-950 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden my-auto">
            
            <div className="p-4 bg-[color:var(--brand-dark)] text-white flex justify-between items-center">
              <h3 className="text-xs font-black uppercase tracking-wider">Customer Registration Form</h3>
              <button onClick={() => setShowCustModal(false)}>
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomerSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Customer Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Richard Johnson"
                  value={custForm.name}
                  onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Phone Number</label>
                <input
                  type="text"
                  placeholder="e.g. +237 670 111 222"
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Physical Address</label>
                <input
                  type="text"
                  placeholder="e.g. Fundong Commercial Avenue"
                  value={custForm.address}
                  onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Outstanding Balance (CFA)</label>
                <input
                  type="number"
                  placeholder="0"
                  value={custForm.outstandingBalance}
                  onChange={(e) => setCustForm({ ...custForm, outstandingBalance: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCustModal(false)}
                  className="w-1/2 py-2 text-xs font-bold bg-[color:var(--surface-3)] rounded-lg text-slate-500"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2 text-xs font-bold text-white bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] rounded-lg transition cursor-pointer"
                >
                  Save Record
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* MODAL 6: ADD SUPPLIER */}
      {showSupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-[color:var(--surface)] text-slate-950 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden my-auto">
            
            <div className="p-4 bg-[color:var(--brand-dark)] text-white flex justify-between items-center">
              <h3 className="text-xs font-black uppercase tracking-wider">Supplier Registration Form</h3>
              <button onClick={() => setShowSupModal(false)}>
                <X className="w-4 h-4 text-white" />
              </button>
            </div>

            <form onSubmit={handleCreateSupplierSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Supplier Corporation *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dangote Cement Cameroon"
                  value={supForm.name}
                  onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Contact Phone</label>
                <input
                  type="text"
                  placeholder="e.g. +237 670 123 456"
                  value={supForm.phone}
                  onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Business Email</label>
                <input
                  type="email"
                  placeholder="e.g. sales@dangotegroup.com"
                  value={supForm.email}
                  onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Physical Address</label>
                <input
                  type="text"
                  placeholder="e.g. Bonaberi Industrial Port Road"
                  value={supForm.address}
                  onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Classified Lines Supplied</label>
                <input
                  type="text"
                  placeholder="e.g. Dangote 32.5 Bags, 42.5 Bags"
                  value={supForm.productsSupplied}
                  onChange={(e) => setSupForm({ ...supForm, productsSupplied: e.target.value })}
                  className="w-full bg-[color:var(--surface-2)] border border-[color:var(--line-3)] px-3 py-2 rounded-lg text-xs"
                />
              </div>

              <div className="flex space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupModal(false)}
                  className="w-1/2 py-2 text-xs font-bold bg-[color:var(--surface-3)] rounded-lg text-slate-500"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 py-2 text-xs font-bold text-white bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] rounded-lg transition cursor-pointer"
                >
                  Register Partner
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

    </div>
  );
}

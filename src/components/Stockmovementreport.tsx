import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  Box,
  Building2,
  CalendarDays,
  ChevronRight,
  Download,
  FileClock,
  ListTree,
  RefreshCw,
  Search,
  ShoppingCart,
  Users,
  X,
} from "lucide-react";
import * as XLSX from "xlsx";
import MainLayout from "@/components/MainLayoutProps";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/context/AuthContext";
import { apiUrl } from "@/url";

type ReportView = "orders" | "stock" | "ledger";
type DueFilter = "all" | "overdue" | "today" | "upcoming";
type UnknownRecord = Record<string, unknown>;

interface ProductVariant {
  id: number;
  size: string;
  color: string;
  rate: number;
  mrp: number;
}

interface ProductRecord {
  id: string;
  name: string;
  variants: ProductVariant[];
}

interface OrderItemRecord {
  productId: string;
  variantId: string;
  size: string;
  color: string;
  quantity: number;
  price: number;
  attributesSnapshot: UnknownRecord;
  product: {
    name: string;
    price: number;
    rate: number;
  };
}

interface OrderRecord {
  id: string;
  retailerId: string;
  retailerName: string;
  ledgerName: string;
  storeName: string;
  status: string;
  createdAt: string;
  items: OrderItemRecord[];
}

interface OutstandingLine {
  key: string;
  stockKey: string;
  orderId: string;
  orderDate: Date;
  dueDate: Date;
  customerId: string;
  customerName: string;
  productId: string;
  variantId: string;
  productName: string;
  itemName: string;
  size: string;
  color: string;
  orderedQty: number;
  balanceQty: number;
  rate: number;
  value: number;
  status: string;
}

interface StockSummaryRow {
  key: string;
  itemName: string;
  productName: string;
  orderCount: number;
  customerCount: number;
  orderedQty: number;
  balanceQty: number;
  rate: number;
  value: number;
  dueRank: number;
}

interface LedgerSummaryRow {
  key: string;
  customerName: string;
  orderCount: number;
  itemCount: number;
  orderedQty: number;
  balanceQty: number;
  rate: number;
  value: number;
  dueRank: number;
}

type Drilldown =
  | { type: "stock"; stockKey: string; ledgerKey?: string }
  | { type: "ledger"; ledgerKey: string }
  | null;

const CLOSED_STATUSES = new Set(["cancelled", "dispatched", "delivered"]);
const DAY_MS = 24 * 60 * 60 * 1000;

const asRecord = (value: unknown): UnknownRecord =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};

const asString = (value: unknown, fallback = "") =>
  value === undefined || value === null ? fallback : String(value);

const asNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseRecord = (value: unknown): UnknownRecord => {
  if (typeof value !== "string") return asRecord(value);
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return {};
  }
};

const firstValue = (...values: unknown[]) => {
  for (const value of values) {
    const normalized = asString(value).trim();
    if (normalized) return normalized;
  }
  return "";
};

const startOfDay = (value: Date) => {
  const result = new Date(value);
  result.setHours(0, 0, 0, 0);
  return result;
};

const parseDate = (value: unknown, fallback: Date) => {
  const candidate = new Date(asString(value));
  return Number.isNaN(candidate.getTime()) ? fallback : candidate;
};

const formatDate = (value: Date) =>
  value.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatMoney = (value: number) =>
  value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatQty = (value: number) =>
  value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

const getDueRank = (dueDate: Date) =>
  Math.round((startOfDay(new Date()).getTime() - startOfDay(dueDate).getTime()) / DAY_MS);

const getDueLabel = (dueDate: Date) => {
  const rank = getDueRank(dueDate);
  if (rank > 0) return `${rank} day${rank === 1 ? "" : "s"} overdue`;
  if (rank === 0) return "Due today";
  const days = Math.abs(rank);
  return `Due in ${days} day${days === 1 ? "" : "s"}`;
};

const getDueClasses = (dueDate: Date) => {
  const rank = getDueRank(dueDate);
  if (rank > 0) return "border-red-200 bg-red-50 text-red-700";
  if (rank === 0) return "border-blue-200 bg-blue-50 text-blue-700";
  return "border-slate-200 bg-slate-50 text-slate-600";
};

const weightedRate = (value: number, quantity: number) =>
  quantity > 0 ? value / quantity : 0;

const normalizeProducts = (payload: unknown): ProductRecord[] => {
  const root = asRecord(payload);
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(root.products)
      ? root.products
      : [];

  return rows.map((raw) => {
    const row = asRecord(raw);
    const variants = Array.isArray(row.variants) ? row.variants : [];
    return {
      id: asString(row.id),
      name: asString(row.name, "Product"),
      variants: variants.map((variantRaw) => {
        const variant = asRecord(variantRaw);
        return {
          id: asNumber(variant.id),
          size: asString(variant.size),
          color: asString(variant.color),
          rate: asNumber(variant.rate),
          mrp: asNumber(variant.mrp),
        };
      }),
    };
  });
};

const normalizeOrders = (payload: unknown): OrderRecord[] => {
  if (!Array.isArray(payload)) return [];

  return payload.map((raw) => {
    const row = asRecord(raw);
    const items = Array.isArray(row.items) ? row.items : [];

    return {
      id: asString(row.id),
      retailerId: asString(row.retailerId ?? row.retailer_id),
      retailerName: asString(row.retailerName ?? row.retailer_name),
      ledgerName: asString(row.ledgerName ?? row.ledger_name),
      storeName: asString(row.storeName ?? row.store_name),
      status: asString(row.status, "pending").toLowerCase(),
      createdAt: asString(row.createdAt ?? row.created_at),
      items: items.map((itemRaw) => {
        const item = asRecord(itemRaw);
        const product = asRecord(item.product);
        return {
          productId: asString(item.productId ?? item.product_id),
          variantId: asString(item.variantId ?? item.variant_id),
          size: asString(item.size),
          color: asString(item.color),
          quantity: asNumber(item.quantity),
          price: asNumber(item.price),
          attributesSnapshot: parseRecord(
            item.attributes_snapshot ?? item.attributesSnapshot
          ),
          product: {
            name: asString(product.name, "Product"),
            price: asNumber(product.price),
            rate: asNumber(product.rate),
          },
        };
      }),
    };
  });
};

const ReportTotals = ({
  orderedQty,
  balanceQty,
  value,
  columnSpan,
}: {
  orderedQty: number;
  balanceQty: number;
  value: number;
  columnSpan: number;
}) => (
  <TableRow className="border-t-2 border-slate-300 bg-slate-50 font-semibold hover:bg-slate-50">
    <TableCell colSpan={columnSpan} className="text-slate-900">
      Grand Total
    </TableCell>
    <TableCell className="text-right tabular-nums">{formatQty(orderedQty)}</TableCell>
    <TableCell className="text-right tabular-nums text-blue-700">
      {formatQty(balanceQty)}
    </TableCell>
    <TableCell />
    <TableCell className="text-right tabular-nums text-blue-800">
      Rs. {formatMoney(value)}
    </TableCell>
    <TableCell />
  </TableRow>
);

const DueCell = ({ dueDate }: { dueDate: Date }) => (
  <div className="flex flex-col items-end gap-1">
    <span className="text-xs font-medium text-slate-700">{formatDate(dueDate)}</span>
    <span
      className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${getDueClasses(
        dueDate
      )}`}
    >
      {getDueLabel(dueDate)}
    </span>
  </div>
);

const StockMovementReport = () => {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [view, setView] = useState<ReportView>("orders");
  const [drilldown, setDrilldown] = useState<Drilldown>(null);
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [dueFilter, setDueFilter] = useState<DueFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/");
      return;
    }
    if (user?.role !== "dealer") navigate("/dealer");
  }, [isAuthenticated, navigate, user]);

  const fetchData = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError("");

    try {
      const token = localStorage.getItem("token");
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const [productsResponse, ordersResponse] = await Promise.all([
        fetch(`${apiUrl}/products?dealerid=${user.id}`, { headers }),
        fetch(`${apiUrl}/orders/fordealer?dealerId=${user.id}`, { headers }),
      ]);

      if (!productsResponse.ok || !ordersResponse.ok) {
        throw new Error("Unable to load sales order outstanding data.");
      }

      const [productsPayload, ordersPayload] = await Promise.all([
        productsResponse.json(),
        ordersResponse.json(),
      ]);

      setProducts(normalizeProducts(productsPayload));
      setOrders(normalizeOrders(ordersPayload));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to load sales order outstanding data."
      );
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const outstandingLines = useMemo(() => {
    const productMap = new Map(products.map((product) => [product.id, product]));
    const lines: OutstandingLine[] = [];

    orders.forEach((order) => {
      if (CLOSED_STATUSES.has(order.status)) return;

      const orderDate = parseDate(order.createdAt, new Date());
      const customerName =
        firstValue(order.storeName, order.ledgerName, order.retailerName) || "Unknown Ledger";

      order.items.forEach((item, index) => {
        const product = productMap.get(item.productId);
        const variant = product?.variants.find(
          (candidate) => String(candidate.id) === item.variantId
        );
        const snapshot = item.attributesSnapshot;
        const garmentMeta = asRecord(snapshot.garment_meta);
        const size = firstValue(item.size, variant?.size, snapshot.size);
        const color = firstValue(
          item.color,
          variant?.color,
          snapshot.color,
          garmentMeta.selectedColor,
          garmentMeta.selected_color
        );
        const productName = firstValue(item.product.name, product?.name) || "Product";
        const qualifiers = [size, color].filter(Boolean);
        const itemName =
          qualifiers.length > 0 ? `${productName} (${qualifiers.join(" / ")})` : productName;
        const orderedQty = Math.max(0, item.quantity);
        const balanceQty = orderedQty;
        const rate = firstValue(item.price, item.product.rate, variant?.rate, item.product.price)
          ? asNumber(item.price || item.product.rate || variant?.rate || item.product.price)
          : 0;
        const dueValue = firstValue(
          snapshot.due_date,
          snapshot.delivery_date,
          snapshot.expected_delivery_date,
          snapshot.expectedDeliveryDate,
          garmentMeta.dueDate,
          garmentMeta.due_date,
          garmentMeta.deliveryDate,
          garmentMeta.delivery_date
        );
        const dueDate = parseDate(dueValue, orderDate);
        const stockKey = [
          item.productId,
          item.variantId || "0",
          size.toLowerCase(),
          color.toLowerCase(),
        ].join("::");

        if (balanceQty <= 0) return;

        lines.push({
          key: `${order.id}-${stockKey}-${index}`,
          stockKey,
          orderId: order.id,
          orderDate,
          dueDate,
          customerId: order.retailerId || customerName,
          customerName,
          productId: item.productId,
          variantId: item.variantId,
          productName,
          itemName,
          size,
          color,
          orderedQty,
          balanceQty,
          rate,
          value: balanceQty * rate,
          status: order.status,
        });
      });
    });

    return lines.sort((left, right) => {
      const dueDifference = left.dueDate.getTime() - right.dueDate.getTime();
      if (dueDifference !== 0) return dueDifference;
      return right.orderDate.getTime() - left.orderDate.getTime();
    });
  }, [orders, products]);

  const filteredLines = useMemo(() => {
    const query = search.trim().toLowerCase();
    const from = fromDate ? startOfDay(new Date(fromDate)) : null;
    const to = toDate ? startOfDay(new Date(toDate)) : null;
    if (to) to.setHours(23, 59, 59, 999);

    return outstandingLines.filter((line) => {
      if (from && line.orderDate < from) return false;
      if (to && line.orderDate > to) return false;

      const dueRank = getDueRank(line.dueDate);
      if (dueFilter === "overdue" && dueRank <= 0) return false;
      if (dueFilter === "today" && dueRank !== 0) return false;
      if (dueFilter === "upcoming" && dueRank >= 0) return false;

      if (
        query &&
        ![
          line.itemName,
          line.productName,
          line.customerName,
          line.orderId,
          line.status,
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)
      ) {
        return false;
      }

      return true;
    });
  }, [dueFilter, fromDate, outstandingLines, search, toDate]);

  const stockSummary = useMemo(() => {
    const groups = new Map<
      string,
      StockSummaryRow & { orders: Set<string>; customers: Set<string> }
    >();

    filteredLines.forEach((line) => {
      const existing = groups.get(line.stockKey);
      if (existing) {
        existing.orders.add(line.orderId);
        existing.customers.add(line.customerId);
        existing.orderedQty += line.orderedQty;
        existing.balanceQty += line.balanceQty;
        existing.value += line.value;
        existing.rate = weightedRate(existing.value, existing.balanceQty);
        existing.dueRank = Math.max(existing.dueRank, getDueRank(line.dueDate));
        existing.orderCount = existing.orders.size;
        existing.customerCount = existing.customers.size;
        return;
      }

      groups.set(line.stockKey, {
        key: line.stockKey,
        itemName: line.itemName,
        productName: line.productName,
        orderCount: 1,
        customerCount: 1,
        orderedQty: line.orderedQty,
        balanceQty: line.balanceQty,
        rate: line.rate,
        value: line.value,
        dueRank: getDueRank(line.dueDate),
        orders: new Set([line.orderId]),
        customers: new Set([line.customerId]),
      });
    });

    return Array.from(groups.values())
      .map(({ orders: _orders, customers: _customers, ...row }) => row)
      .sort((left, right) => right.value - left.value);
  }, [filteredLines]);

  const ledgerSummary = useMemo(() => {
    const groups = new Map<
      string,
      LedgerSummaryRow & { orders: Set<string>; items: Set<string> }
    >();

    filteredLines.forEach((line) => {
      const existing = groups.get(line.customerId);
      if (existing) {
        existing.orders.add(line.orderId);
        existing.items.add(line.stockKey);
        existing.orderedQty += line.orderedQty;
        existing.balanceQty += line.balanceQty;
        existing.value += line.value;
        existing.rate = weightedRate(existing.value, existing.balanceQty);
        existing.dueRank = Math.max(existing.dueRank, getDueRank(line.dueDate));
        existing.orderCount = existing.orders.size;
        existing.itemCount = existing.items.size;
        return;
      }

      groups.set(line.customerId, {
        key: line.customerId,
        customerName: line.customerName,
        orderCount: 1,
        itemCount: 1,
        orderedQty: line.orderedQty,
        balanceQty: line.balanceQty,
        rate: line.rate,
        value: line.value,
        dueRank: getDueRank(line.dueDate),
        orders: new Set([line.orderId]),
        items: new Set([line.stockKey]),
      });
    });

    return Array.from(groups.values())
      .map(({ orders: _orders, items: _items, ...row }) => row)
      .sort((left, right) => right.value - left.value);
  }, [filteredLines]);

  const selectedLedgerLines = useMemo(() => {
    if (!drilldown || drilldown.type !== "ledger") return [];
    return filteredLines.filter((line) => line.customerId === drilldown.ledgerKey);
  }, [drilldown, filteredLines]);

  const selectedLedgerItems = useMemo(() => {
    const groups = new Map<string, StockSummaryRow & { orders: Set<string> }>();

    selectedLedgerLines.forEach((line) => {
      const existing = groups.get(line.stockKey);
      if (existing) {
        existing.orders.add(line.orderId);
        existing.orderedQty += line.orderedQty;
        existing.balanceQty += line.balanceQty;
        existing.value += line.value;
        existing.rate = weightedRate(existing.value, existing.balanceQty);
        existing.dueRank = Math.max(existing.dueRank, getDueRank(line.dueDate));
        existing.orderCount = existing.orders.size;
        return;
      }

      groups.set(line.stockKey, {
        key: line.stockKey,
        itemName: line.itemName,
        productName: line.productName,
        orderCount: 1,
        customerCount: 1,
        orderedQty: line.orderedQty,
        balanceQty: line.balanceQty,
        rate: line.rate,
        value: line.value,
        dueRank: getDueRank(line.dueDate),
        orders: new Set([line.orderId]),
      });
    });

    return Array.from(groups.values())
      .map(({ orders: _orders, ...row }) => row)
      .sort((left, right) => right.value - left.value);
  }, [selectedLedgerLines]);

  const selectedStockLines = useMemo(() => {
    if (!drilldown || drilldown.type !== "stock") return [];
    return filteredLines.filter(
      (line) =>
        line.stockKey === drilldown.stockKey &&
        (!drilldown.ledgerKey || line.customerId === drilldown.ledgerKey)
    );
  }, [drilldown, filteredLines]);

  const reportLines =
    drilldown?.type === "stock"
      ? selectedStockLines
      : drilldown?.type === "ledger"
        ? selectedLedgerLines
        : filteredLines;

  const totals = useMemo(
    () =>
      reportLines.reduce(
        (accumulator, line) => ({
          orderedQty: accumulator.orderedQty + line.orderedQty,
          balanceQty: accumulator.balanceQty + line.balanceQty,
          value: accumulator.value + line.value,
        }),
        { orderedQty: 0, balanceQty: 0, value: 0 }
      ),
    [reportLines]
  );

  const selectedStockLabel =
    drilldown?.type === "stock"
      ? filteredLines.find((line) => line.stockKey === drilldown.stockKey)?.itemName
      : "";
  const selectedLedgerLabel =
    drilldown && "ledgerKey" in drilldown
      ? filteredLines.find((line) => line.customerId === drilldown.ledgerKey)?.customerName
      : "";

  const changeView = (nextView: ReportView) => {
    setView(nextView);
    setDrilldown(null);
  };

  const goBack = () => {
    if (drilldown?.type === "stock" && drilldown.ledgerKey) {
      setDrilldown({ type: "ledger", ledgerKey: drilldown.ledgerKey });
      return;
    }
    setDrilldown(null);
  };

  const handleExport = () => {
    let rows: UnknownRecord[] = [];
    let sheetName = "All Orders";

    if (drilldown?.type === "stock" || view === "orders") {
      const source = drilldown?.type === "stock" ? selectedStockLines : filteredLines;
      rows = source.map((line) => ({
        Date: formatDate(line.orderDate),
        "Order Number": line.orderId,
        Ledger: line.customerName,
        "Stock Item": line.itemName,
        "Ordered Qty": line.orderedQty,
        "Balance Qty": line.balanceQty,
        Rate: line.rate,
        Value: line.value,
        "Due Date": formatDate(line.dueDate),
        Outstanding: getDueLabel(line.dueDate),
      }));
      sheetName = drilldown?.type === "stock" ? "Item Orders" : "All Orders";
    } else if (drilldown?.type === "ledger") {
      rows = selectedLedgerItems.map((row) => ({
        "Stock Item": row.itemName,
        Orders: row.orderCount,
        "Ordered Qty": row.orderedQty,
        "Balance Qty": row.balanceQty,
        "Average Rate": row.rate,
        Value: row.value,
      }));
      sheetName = "Ledger Items";
    } else if (view === "stock") {
      rows = stockSummary.map((row) => ({
        "Stock Item": row.itemName,
        Orders: row.orderCount,
        Customers: row.customerCount,
        "Ordered Qty": row.orderedQty,
        "Balance Qty": row.balanceQty,
        "Average Rate": row.rate,
        Value: row.value,
      }));
      sheetName = "Stock Items";
    } else {
      rows = ledgerSummary.map((row) => ({
        Ledger: row.customerName,
        Orders: row.orderCount,
        Items: row.itemCount,
        "Ordered Qty": row.orderedQty,
        "Balance Qty": row.balanceQty,
        "Average Rate": row.rate,
        Value: row.value,
      }));
      sheetName = "Ledger";
    }

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
    XLSX.writeFile(workbook, "sales-order-outstandings.xlsx");
  };

  const renderOrderLines = (lines: OutstandingLine[], showItem: boolean) => (
    <Table>
      <TableHeader className="bg-slate-50">
        <TableRow>
          <TableHead className="w-[110px]">Date</TableHead>
          <TableHead className="w-[110px]">Order No.</TableHead>
          <TableHead>{showItem ? "Stock Item" : "Ledger / Customer"}</TableHead>
          {showItem ? <TableHead>Ledger / Customer</TableHead> : null}
          <TableHead className="text-right">Ordered Qty</TableHead>
          <TableHead className="text-right">Balance Qty</TableHead>
          <TableHead className="text-right">Rate</TableHead>
          <TableHead className="text-right">Value</TableHead>
          <TableHead className="text-right">Due / Outstanding</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((line) => (
          <TableRow key={line.key} className="hover:bg-blue-50/50">
            <TableCell className="whitespace-nowrap text-xs text-slate-600">
              {formatDate(line.orderDate)}
            </TableCell>
            <TableCell className="font-semibold text-blue-700">#{line.orderId}</TableCell>
            <TableCell>
              <div className="font-semibold text-slate-900">
                {showItem ? line.itemName : line.customerName}
              </div>
              {!showItem && selectedStockLabel ? (
                <div className="mt-0.5 text-xs text-slate-500">{selectedStockLabel}</div>
              ) : null}
            </TableCell>
            {showItem ? (
              <TableCell className="text-slate-700">{line.customerName}</TableCell>
            ) : null}
            <TableCell className="text-right tabular-nums">
              {formatQty(line.orderedQty)}
            </TableCell>
            <TableCell className="text-right font-semibold tabular-nums text-blue-700">
              {formatQty(line.balanceQty)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMoney(line.rate)}
            </TableCell>
            <TableCell className="text-right font-semibold tabular-nums">
              Rs. {formatMoney(line.value)}
            </TableCell>
            <TableCell>
              <DueCell dueDate={line.dueDate} />
            </TableCell>
          </TableRow>
        ))}
        {lines.length > 0 ? (
          <ReportTotals
            orderedQty={totals.orderedQty}
            balanceQty={totals.balanceQty}
            value={totals.value}
            columnSpan={showItem ? 4 : 3}
          />
        ) : null}
      </TableBody>
    </Table>
  );

  const renderStockSummary = (rows: StockSummaryRow[], ledgerKey?: string) => {
    const summaryTotals = rows.reduce(
      (accumulator, row) => ({
        orderedQty: accumulator.orderedQty + row.orderedQty,
        balanceQty: accumulator.balanceQty + row.balanceQty,
        value: accumulator.value + row.value,
      }),
      { orderedQty: 0, balanceQty: 0, value: 0 }
    );

    return (
      <Table>
        <TableHeader className="bg-slate-50">
          <TableRow>
            <TableHead>Stock Item</TableHead>
            <TableHead className="text-right">Orders</TableHead>
            {!ledgerKey ? <TableHead className="text-right">Customers</TableHead> : null}
            <TableHead className="text-right">Ordered Qty</TableHead>
            <TableHead className="text-right">Balance Qty</TableHead>
            <TableHead className="text-right">Avg. Rate</TableHead>
            <TableHead className="text-right">Value</TableHead>
            <TableHead className="text-right">Outstanding</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.key}
              className="cursor-pointer hover:bg-blue-50"
              onClick={() =>
                setDrilldown({
                  type: "stock",
                  stockKey: row.key,
                  ledgerKey,
                })
              }
            >
              <TableCell>
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Box size={15} className="text-blue-600" />
                  {row.itemName}
                  <ChevronRight size={14} className="ml-auto text-slate-400" />
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{row.orderCount}</TableCell>
              {!ledgerKey ? (
                <TableCell className="text-right tabular-nums">{row.customerCount}</TableCell>
              ) : null}
              <TableCell className="text-right tabular-nums">
                {formatQty(row.orderedQty)}
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums text-blue-700">
                {formatQty(row.balanceQty)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(row.rate)}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                Rs. {formatMoney(row.value)}
              </TableCell>
              <TableCell className="text-right">
                <span
                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                    row.dueRank > 0
                      ? "border-red-200 bg-red-50 text-red-700"
                      : row.dueRank === 0
                        ? "border-blue-200 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  {row.dueRank > 0
                    ? `${row.dueRank}d overdue`
                    : row.dueRank === 0
                      ? "Due today"
                      : `Due in ${Math.abs(row.dueRank)}d`}
                </span>
              </TableCell>
            </TableRow>
          ))}
          {rows.length > 0 ? (
            <ReportTotals
              orderedQty={summaryTotals.orderedQty}
              balanceQty={summaryTotals.balanceQty}
              value={summaryTotals.value}
              columnSpan={ledgerKey ? 2 : 3}
            />
          ) : null}
        </TableBody>
      </Table>
    );
  };

  const renderLedgerSummary = () => {
    const summaryTotals = ledgerSummary.reduce(
      (accumulator, row) => ({
        orderedQty: accumulator.orderedQty + row.orderedQty,
        balanceQty: accumulator.balanceQty + row.balanceQty,
        value: accumulator.value + row.value,
      }),
      { orderedQty: 0, balanceQty: 0, value: 0 }
    );

    return (
      <Table>
        <TableHeader className="bg-slate-50">
          <TableRow>
            <TableHead>Ledger / Customer</TableHead>
            <TableHead className="text-right">Orders</TableHead>
            <TableHead className="text-right">Stock Items</TableHead>
            <TableHead className="text-right">Ordered Qty</TableHead>
            <TableHead className="text-right">Balance Qty</TableHead>
            <TableHead className="text-right">Avg. Rate</TableHead>
            <TableHead className="text-right">Value</TableHead>
            <TableHead className="text-right">Outstanding</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ledgerSummary.map((row) => (
            <TableRow
              key={row.key}
              className="cursor-pointer hover:bg-blue-50"
              onClick={() => setDrilldown({ type: "ledger", ledgerKey: row.key })}
            >
              <TableCell>
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Building2 size={15} className="text-blue-600" />
                  {row.customerName}
                  <ChevronRight size={14} className="ml-auto text-slate-400" />
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{row.orderCount}</TableCell>
              <TableCell className="text-right tabular-nums">{row.itemCount}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatQty(row.orderedQty)}
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums text-blue-700">
                {formatQty(row.balanceQty)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(row.rate)}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                Rs. {formatMoney(row.value)}
              </TableCell>
              <TableCell className="text-right">
                <span
                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                    row.dueRank > 0
                      ? "border-red-200 bg-red-50 text-red-700"
                      : row.dueRank === 0
                        ? "border-blue-200 bg-blue-50 text-blue-700"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  {row.dueRank > 0
                    ? `${row.dueRank}d overdue`
                    : row.dueRank === 0
                      ? "Due today"
                      : `Due in ${Math.abs(row.dueRank)}d`}
                </span>
              </TableCell>
            </TableRow>
          ))}
          {ledgerSummary.length > 0 ? (
            <ReportTotals
              orderedQty={summaryTotals.orderedQty}
              balanceQty={summaryTotals.balanceQty}
              value={summaryTotals.value}
              columnSpan={3}
            />
          ) : null}
        </TableBody>
      </Table>
    );
  };

  const empty = !loading && reportLines.length === 0;

  return (
    <MainLayout>
      <div className="min-h-screen bg-slate-50 px-4 pb-10 pt-2">
        <div className="mx-auto max-w-[1600px]">
          <div className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#566de2] text-white shadow-sm">
                  <BarChart3 size={19} />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">
                    Sales Order Outstandings
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Tally-style outstanding analysis by order, stock item, and ledger.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 rounded-lg"
                onClick={fetchData}
                disabled={loading}
              >
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                Refresh
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 rounded-lg"
                onClick={handleExport}
              >
                <Download size={14} />
                Export
              </Button>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              {
                label: "Outstanding Orders",
                value: new Set(filteredLines.map((line) => line.orderId)).size,
                icon: ShoppingCart,
              },
              {
                label: "Stock Items",
                value: new Set(filteredLines.map((line) => line.stockKey)).size,
                icon: Box,
              },
              {
                label: "Balance Quantity",
                value: formatQty(
                  filteredLines.reduce((sum, line) => sum + line.balanceQty, 0)
                ),
                icon: FileClock,
              },
              {
                label: "Outstanding Value",
                value: `Rs. ${formatMoney(
                  filteredLines.reduce((sum, line) => sum + line.value, 0)
                )}`,
                icon: BarChart3,
              },
            ].map(({ label, value, icon: Icon }) => (
              <Card key={label} className="border-slate-200 shadow-sm">
                <CardContent className="flex items-center gap-3 p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#566de2]">
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-lg font-bold text-slate-900">{value}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {label}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="mb-4 border-slate-200 shadow-sm">
            <CardContent className="p-3">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_170px_170px_180px]">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search order, item, customer, or status"
                    className="h-9 rounded-lg pl-9 pr-9"
                  />
                  {search ? (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
                <Input
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                  className="h-9 rounded-lg"
                  aria-label="From date"
                />
                <Input
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                  className="h-9 rounded-lg"
                  aria-label="To date"
                />
                <Select value={dueFilter} onValueChange={(value) => setDueFilter(value as DueFilter)}>
                  <SelectTrigger className="h-9 rounded-lg">
                    <SelectValue placeholder="All outstanding" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Outstanding</SelectItem>
                    <SelectItem value="overdue">Overdue</SelectItem>
                    <SelectItem value="today">Due Today</SelectItem>
                    <SelectItem value="upcoming">Upcoming</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-2 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex overflow-x-auto">
              {[
                { key: "orders" as const, label: "All Orders", icon: ListTree },
                { key: "stock" as const, label: "Stock Items", icon: Box },
                { key: "ledger" as const, label: "Ledger", icon: Users },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => changeView(key)}
                  className={`flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition ${
                    view === key && !drilldown
                      ? "bg-[#566de2] text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon size={15} />
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 px-2 text-xs text-slate-500">
              <CalendarDays size={14} />
              {fromDate || toDate
                ? `${fromDate || "Beginning"} to ${toDate || "Today"}`
                : "All available dates"}
            </div>
          </div>

          {drilldown ? (
            <div className="mb-3 flex items-center gap-2 text-sm">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 font-medium text-slate-600 hover:bg-slate-50"
              >
                <ArrowLeft size={14} />
                Back
              </button>
              <span className="text-slate-400">/</span>
              <span className="font-semibold text-slate-800">
                {drilldown.type === "ledger"
                  ? selectedLedgerLabel
                  : drilldown.ledgerKey
                    ? `${selectedLedgerLabel} / ${selectedStockLabel}`
                    : selectedStockLabel}
              </span>
            </div>
          ) : null}

          <Card className="overflow-hidden border-slate-200 shadow-sm">
            <div className="flex flex-col gap-1 border-b border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">
                  {drilldown?.type === "stock"
                    ? "Outstanding Orders For Stock Item"
                    : drilldown?.type === "ledger"
                      ? "Stock Item Wise Outstandings For Ledger"
                      : view === "orders"
                        ? "All Outstanding Sales Orders"
                        : view === "stock"
                          ? "Stock Item Wise Outstandings"
                          : "Ledger Wise Outstandings"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {drilldown?.type === "stock"
                    ? "Customer and order-level balance for the selected stock item."
                    : drilldown?.type === "ledger"
                      ? "Select a stock item to open its order-level outstanding entries."
                      : "Select a summary row to drill into the next Tally reporting level."}
                </p>
              </div>
              <div className="text-xs font-medium text-slate-500">
                {reportLines.length} outstanding line{reportLines.length === 1 ? "" : "s"}
              </div>
            </div>

            <div className="overflow-x-auto">
              {loading ? (
                <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500">
                  <RefreshCw size={16} className="animate-spin text-[#566de2]" />
                  Loading outstandings...
                </div>
              ) : error ? (
                <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {error}
                </div>
              ) : empty ? (
                <div className="flex min-h-64 flex-col items-center justify-center px-4 text-center">
                  <FileClock size={30} className="mb-3 text-slate-300" />
                  <div className="font-semibold text-slate-700">No outstanding orders found</div>
                  <div className="mt-1 text-xs text-slate-500">
                    Adjust the period, search, or due filter to broaden the report.
                  </div>
                </div>
              ) : drilldown?.type === "stock" ? (
                renderOrderLines(selectedStockLines, false)
              ) : drilldown?.type === "ledger" ? (
                renderStockSummary(selectedLedgerItems, drilldown.ledgerKey)
              ) : view === "orders" ? (
                renderOrderLines(filteredLines, true)
              ) : view === "stock" ? (
                renderStockSummary(stockSummary)
              ) : (
                renderLedgerSummary()
              )}
            </div>
          </Card>

          <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-[11px] leading-5 text-blue-800">
            Balance quantity follows the current OMS lifecycle: pending and approved orders remain
            outstanding; dispatched, delivered, and cancelled orders are closed. When no due date is
            stored in the item snapshot, the order date is used as the due date.
          </div>
        </div>
      </div>
    </MainLayout>
  );
};

export default StockMovementReport;

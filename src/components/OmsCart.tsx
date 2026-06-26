import React, { type KeyboardEvent, type MouseEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Minus, Plus, Trash2, Package } from "lucide-react";
import { Product, ProductVariant } from "@/types";
import { useCart } from "@/context/CartContext";
import { getImageUrl } from "@/lib/imageUrl";
import { toast } from "sonner";

type QtyState = Record<string, Record<number, string>>;

interface OmsCartProps {
  product: Product;
  showSize?: boolean;
  onAddSuccess?: () => void;
  canAddToCart?: boolean;
  onAddBlocked?: () => void;
  detailsMode?: boolean;
}

function resolveProductColor(product: Partial<Product>): string {
  // 1. Top-level color column
  const direct = String(product.color ?? "").trim();
  if (direct && direct !== "null" && direct !== "undefined") return direct;

  // 2. attributes.color (exact key)
  const attrs = product.attributes ?? {};
  const attrColor = String(attrs["color"] ?? "").trim();
  if (attrColor && attrColor !== "null") return attrColor;

  // 3. Any attribute key containing "color" (case-insensitive)
  for (const [k, v] of Object.entries(attrs)) {
    if (k.toLowerCase().includes("color")) {
      const val = String(v ?? "").trim();
      if (val && val !== "null") return val;
    }
  }

  return "";
}

const OmsCart: React.FC<OmsCartProps> = ({
  product,
  showSize = false,
  onAddSuccess,
  canAddToCart = true,
  onAddBlocked,
  detailsMode = false,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    cart,
    addToCart,
    addVariantToCart,
    removeFromCart,
    removeVariant,
    updateQuantity,
    updateVariantQty,
  } = useCart();

  // ── Default qty is always 1 (not stock quantity) ──
  const [qtyState, setQtyState] = useState<QtyState>(() => {
    const initQty: QtyState = { [product.id]: {} };
    (product.variants ?? []).forEach((v) => {
      initQty[product.id][v.id] = "1";
    });
    return initQty;
  });

  const [imgError, setImgError] = useState(false);

  const hasVariants = (product.variants ?? []).length > 0;
  const imageUrl = getImageUrl(product.image);
  const productColor = resolveProductColor(product);
  const attrPills = Object.entries(product.attributes ?? {})
    .filter(([k, v]) => v && !["mrp", "size", "color", "brand", "model"].includes(k))
    .slice(0, 2);
  const inCartCount =
    cart.items.find((i) => i.productId === product.id)?.variants.reduce((s, v) => s + v.quantity, 0) ?? 0;

  // Grid template strings
  const gridWithSize = "grid-cols-[36px_1fr_52px_minmax(52px,auto)]";
  const gridWithoutSize = "grid-cols-[1fr_52px_minmax(52px,auto)]";
  const gridCols = showSize ? gridWithSize : gridWithoutSize;

  // Cart helpers
  const getCartVariant = (productId: string, variantId: number) =>
    cart.items.find((i) => i.productId === productId)?.variants.find((v) => v.variantId === variantId) ?? null;

  const getCartSimple = (productId: string) =>
    cart.items.find((i) => i.productId === productId)?.variants.find((v) => v.variantId === 0) ?? null;

  const handleAddVariant = (p: Product, variant: ProductVariant) => {
    if (!canAddToCart) {
      onAddBlocked?.();
      return;
    }
    const qty = parseInt(qtyState[p.id]?.[variant.id] ?? "1", 10);
    if (isNaN(qty) || qty <= 0) {
      toast.error("Enter a valid quantity");
      return;
    }
    // ── No stock restriction: allow adding regardless of variant.qty ──
    addVariantToCart(p, variant, qty);
    // Reset back to 1 after adding
    setQtyState((prev) => ({
      ...prev,
      [p.id]: { ...prev[p.id], [variant.id]: "1" },
    }));
    onAddSuccess?.();
  };

  const openDetails = () => {
    if (detailsMode) return;
    navigate(`/products/${product.id}`, {
      state: { product, returnTo: location.pathname },
    });
  };

  const handleCardClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button, input, select, textarea, a, [role='button']")) {
      return;
    }
    openDetails();
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (detailsMode || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openDetails();
    }
  };

  return (
    <div
      role={detailsMode ? undefined : "link"}
      tabIndex={detailsMode ? undefined : 0}
      aria-label={detailsMode ? undefined : `View details for ${product.name}`}
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
      className={`bg-white rounded-xl border shadow-sm overflow-hidden flex flex-col h-full hover:shadow-md transition-all duration-200 ${
        inCartCount > 0 ? "border-blue-300 ring-1 ring-blue-100" : "border-gray-100 hover:border-blue-200"
      } ${detailsMode ? "" : "cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"}`}
    >
      {/* Product Image */}
      {imageUrl && !imgError ? (
        <div className="w-full h-44 border-b overflow-hidden flex-shrink-0">
          <img
            src={imageUrl}
            alt={product.name}
            onError={() => setImgError(true)}
            className="w-full h-full object-contain p-2"
          />
        </div>
      ) : (
        <div className="w-full h-44 bg-gradient-to-br from-gray-50 to-gray-100 border-b flex items-center justify-center flex-shrink-0">
          <Package className="h-10 w-10 text-gray-200" />
        </div>
      )}

      <div className="p-3 flex flex-col flex-1 gap-2">
        {/* Name + price */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-sm text-gray-900">
              <span className="text-[11px] text-gray-400">Name: </span>
              <span className="text-xs text-gray-900 items-center">{product.name}</span>
            </div>
            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
              <label className="text-[10px] text-gray-400">Brand:</label>
              {(product.brand || product.attributes?.brand) && (
                <span className="text-[11px] text-gray-900 items-center">
                  {product.attributes?.brand || product.brand}
                </span>
              )}
            </div>
            {productColor ? (
              <div className="flex items-center gap-1 mt-0.5">
                <label className="text-[10px] text-gray-400">Color:</label>
                <span className="text-[12px] text-gray-900">{productColor}</span>
              </div>
            ) : null}
          </div>
          <div className="flex-shrink-0 text-right">
            <span className="text-sm font-bold text-blue-600">₹{product.price.toLocaleString("en-IN")}</span>
          </div>
        </div>

        {/* Attribute pills */}
        {attrPills.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attrPills.map(([k, v]) => (
              <span
                key={k}
                className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium capitalize"
              >
                {k} : {v}
              </span>
            ))}
          </div>
        )}

        {/* Variant table */}
        {hasVariants ? (
          <div className="mt-1 flex flex-col flex-1">
            {/* Header row */}
            <div
              className={`grid ${gridCols} gap-2 text-[9px] font-semibold text-gray-400 uppercase tracking-wide px-1 mb-1`}
            >
              {showSize && <span>Size</span>}
              <span>Price</span>
              <span className="text-center">Qty</span>
              <span />
            </div>

            <div className="space-y-1 flex-1">
              {(product.variants ?? []).map((variant) => {
                const cv = getCartVariant(product.id, variant.id);
                const curQty = qtyState[product.id]?.[variant.id] ?? "1";

                return (
                  <div
                    key={variant.id}
                    className={`grid ${gridCols} gap-2 items-center px-1.5 py-1 rounded-lg ${
                      cv
                        ? "bg-blue-50 border border-blue-200"
                      : "bg-gray-50 border border-transparent"
                    }`}
                  >
                    {/* Size badge */}
                    {showSize && (
                      <span
                        className={`text-[10px] font-bold text-center px-1 py-0.5 rounded ${
                          cv ? "bg-blue-600 text-white" : "bg-white text-gray-700 border border-gray-200"
                        }`}
                      >
                        {variant.size || "—"}
                      </span>
                    )}

                    {/* Price */}
                    <div>
                      <p className="text-xs font-semibold text-gray-800">
                        ₹{(variant.rate || variant.mrp || product.price).toLocaleString("en-IN")}
                      </p>
                    </div>

                    {/* Qty - stepper when in cart, input when not */}
                    {cv ? (
                      <div className="flex items-center justify-center border border-blue-300 rounded overflow-hidden bg-white">
                        <button
                          onClick={() => updateVariantQty(product.id, variant.id, cv.quantity - 1)}
                          className="px-1 py-0.5 text-blue-600 hover:bg-blue-50"
                        >
                          <Minus size={9} />
                        </button>
                        <span className="text-xs font-bold text-blue-700 min-w-[16px] text-center">{cv.quantity}</span>
                        <button
                          onClick={() => updateVariantQty(product.id, variant.id, cv.quantity + 1)}
                          className="px-1 py-0.5 text-blue-600 hover:bg-blue-50"
                        >
                          <Plus size={9} />
                        </button>
                      </div>
                    ) : (
                      <input
                        type="number"
                        min="1"
                        value={curQty}
                        onChange={(e) =>
                          setQtyState((prev) => ({
                            ...prev,
                            [product.id]: { ...prev[product.id], [variant.id]: e.target.value },
                          }))
                        }
                        className="w-full text-center text-xs font-medium text-gray-800 border border-gray-200 rounded bg-white focus:outline-none focus:ring-1 focus:ring-blue-400 py-0.5"
                      />
                    )}

                    {/* Add / Remove button */}
                    {cv ? (
                      <button
                        onClick={() => removeVariant(product.id, variant.id)}
                        className="flex items-center justify-center h-6 w-6 mx-auto rounded text-red-400 hover:bg-red-50"
                      >
                        <Trash2 size={11} />
                      </button>
                    ) : (
                      <button
                        onClick={() => handleAddVariant(product, variant)}
                        className="w-full text-[9px] px-1 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold transition-colors text-center whitespace-nowrap"
                      >
                        Add
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-[9px] text-gray-400 mt-1.5 text-right">
              {(product.variants ?? []).length} sizes
            </p>
          </div>
        ) : (
          /* Simple product */
          <div className="mt-auto pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
            <Badge
              variant="secondary"
              className="text-xs font-medium bg-green-50 text-green-700 border border-green-200"
            >
              Ready to Order
            </Badge>
            {(() => {
              const cv = getCartSimple(product.id);
              return cv ? (
                <div className="flex items-center border border-blue-300 rounded-lg overflow-hidden bg-blue-50">
                  <button
                    onClick={() => updateQuantity(product.id, cv.quantity - 1)}
                    className="px-2 py-1.5 text-blue-600 hover:bg-blue-100"
                  >
                    <Minus size={11} />
                  </button>
                  <span className="px-2 text-sm font-bold text-blue-700 min-w-[24px] text-center">{cv.quantity}</span>
                  <button
                    onClick={() => updateQuantity(product.id, cv.quantity + 1)}
                    className="px-2 py-1.5 text-blue-600 hover:bg-blue-100"
                  >
                    <Plus size={11} />
                  </button>
                </div>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    if (!canAddToCart) {
                      onAddBlocked?.();
                      return;
                    }
                    addToCart(product, 1);
                    onAddSuccess?.();
                  }}
                  className="bg-blue-600 hover:bg-blue-700 text-white h-8 px-3 text-xs gap-1"
                >
                  <Plus size={11} /> Add
                </Button>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};

export default OmsCart;

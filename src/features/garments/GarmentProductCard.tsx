import { type KeyboardEvent, type MouseEvent, useEffect, useMemo, useState } from "react";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Product } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getImageUrl } from "@/lib/imageUrl";
import { useCart } from "@/context/CartContext";
import {
  getGarmentBookingType,
  getGarmentColorVariant,
  getGarmentColorVariants,
  getGarmentColors,
  getGarmentDesignNumber,
  getGarmentFabric,
  getGarmentGallery,
  getGarmentTags,
} from "./productUtils";

interface GarmentProductCardProps {
  product: Product;
  detailsMode?: boolean;
}

export function GarmentProductCard({
  product,
  detailsMode = false,
}: GarmentProductCardProps) {
  const { addGarmentBundle } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const colors = getGarmentColors(product);
  const colorVariants = getGarmentColorVariants(product);
  const [selectedColor, setSelectedColor] = useState(colors[0] ?? "");
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [pieceQty, setPieceQty] = useState<Record<string, number>>({});
  const [setQty, setSetQty] = useState(1);

  const selectedColorVariant = getGarmentColorVariant(product, selectedColor);
  const selectedColorImage = selectedColorVariant?.image
    ? getImageUrl(selectedColorVariant.image)
    : "";
  const gallery = getGarmentGallery(product)
    .map((path) => getImageUrl(path))
    .filter(Boolean);
  const activeGallery = Array.from(
    new Set([selectedColorImage, ...gallery, getImageUrl(product.image)].filter(Boolean))
  );
  const sizes = useMemo(
    () =>
      (product.variants ?? [])
        .map((variant) => variant.size)
        .filter(Boolean)
        .filter((value, index, all) => all.indexOf(value) === index),
    [product.variants]
  );
  const baseDesignNumber = getGarmentDesignNumber(product);
  const fabric = getGarmentFabric(product);
  const bookingType = getGarmentBookingType(product);
  const tags = getGarmentTags(product);
  const selectedPrice = selectedColorVariant?.price ?? product.price;
  const selectedStock = selectedColorVariant?.stock;
  const selectedDesignNumber =
    selectedColorVariant?.design_number || baseDesignNumber;
  const selectedSku = selectedColorVariant?.sku || "";
  const colorUnavailable = selectedStock !== undefined && selectedStock <= 0;
  const interactiveSelector = "button, input, select, textarea, a, [role='button']";

  useEffect(() => {
    if (!colors.includes(selectedColor)) {
      setSelectedColor(colors[0] ?? "");
    }
  }, [colors, selectedColor]);

  const garmentMeta = {
    designNumber: selectedDesignNumber,
    fabricType: fabric,
    bookingType,
    selectedColor,
    selectedColorHex: selectedColorVariant?.hex,
    selectedImage: selectedColorImage,
    selectedSku,
    selectedPrice,
    selectedStock,
    selectedSizes,
    productTags: tags,
    galleryImages: activeGallery,
  };

  const addPiecesToCart = () => {
    const selectedVariants = (product.variants ?? [])
      .filter((variant) => selectedSizes.includes(variant.size))
      .map((variant) => ({
        ...variant,
        rate: selectedPrice,
        qty: selectedStock ?? variant.qty,
        quantity: pieceQty[variant.size] ?? 1,
        color: selectedColor,
      }))
      .filter((variant) => variant.quantity > 0);

    if (selectedVariants.length === 0 || colorUnavailable) return;
    addGarmentBundle(product, selectedVariants, garmentMeta);
  };

  const addSetToCart = () => {
    if (sizes.length === 0 || colorUnavailable) return;
    const bundle = (product.variants ?? [])
      .filter((variant) => sizes.includes(variant.size))
      .map((variant) => ({
        ...variant,
        rate: selectedPrice,
        qty: selectedStock ?? variant.qty,
        quantity: setQty,
        setQuantity: setQty,
        color: selectedColor,
      }));

    addGarmentBundle(product, bundle, {
      ...garmentMeta,
      selectedSizes: sizes,
    });
  };

  const openDetails = () => {
    if (detailsMode) return;
    navigate(`/products/${product.id}`, {
      state: { product, returnTo: location.pathname },
    });
  };

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest(interactiveSelector)) return;
    openDetails();
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (detailsMode || event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openDetails();
    }
  };

  const setPieceQuantity = (size: string, quantity: number) => {
    setPieceQty((current) => ({
      ...current,
      [size]: Math.max(1, Math.min(999, quantity)),
    }));
  };

  return (
    <article
      role={detailsMode ? undefined : "link"}
      tabIndex={detailsMode ? undefined : 0}
      aria-label={detailsMode ? undefined : `View details for ${product.name}`}
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
      className={`overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${
        detailsMode ? "" : "cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#566de2]"
      }`}
    >
      <div className="grid gap-4 p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_72px]">
          <div className="overflow-hidden rounded-[24px] border border-slate-200 bg-slate-50">
            {activeGallery[0] ? (
              <img
                key={`${product.id}-${selectedColor}-${activeGallery[0]}`}
                src={activeGallery[0]}
                alt={`${product.name} - ${selectedColor || "product"}`}
                className="h-64 w-full bg-white p-2 object-contain"
              />
            ) : (
              <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                No image
              </div>
            )}
          </div>
          <div className="grid grid-cols-4 gap-2 md:grid-cols-1">
            {activeGallery.slice(0, 4).map((image, index) => (
              <img
                key={`${image}-${index}`}
                src={image}
                alt={`${product.name} ${index + 1}`}
                className="h-16 w-full rounded-2xl border border-slate-200 bg-white p-1 object-contain"
              />
            ))}
          </div>
        </div>

        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">
              {selectedDesignNumber || "Design Pending"}
            </div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">{product.name}</h3>
            <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
              {bookingType ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-1">{bookingType}</span>
              ) : null}
              {fabric ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-1">{fabric}</span>
              ) : null}
              {selectedSku ? (
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">
                  SKU {selectedSku}
                </span>
              ) : null}
              {selectedStock !== undefined ? (
                <span
                  className={`rounded-full px-2.5 py-1 ${
                    selectedStock > 0
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-red-50 text-red-700"
                  }`}
                >
                  {selectedStock > 0 ? `${selectedStock} in stock` : "Out of stock"}
                </span>
              ) : null}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">PRICE</div>
            <div className="text-2xl font-black text-slate-900">
              Rs. {selectedPrice.toLocaleString("en-IN")}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {colors.length > 0 ? (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                Colors
              </div>
              <div className="flex flex-wrap gap-2">
                {colors.map((color) => {
                  const config = colorVariants.find(
                    (variant) => variant.color.toLowerCase() === color.toLowerCase()
                  );
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-pressed={selectedColor === color}
                      onClick={() => setSelectedColor(color)}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        selectedColor === color
                          ? "border-[#566de2] bg-blue-50 text-blue-900 ring-2 ring-blue-100"
                          : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50"
                      }`}
                    >
                      <span
                        className="h-4 w-4 rounded-full border border-slate-300 shadow-inner"
                        style={{ backgroundColor: config?.hex || "#e2e8f0" }}
                      />
                      {color}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
              Sizes
            </div>
            <div className="flex flex-wrap gap-2">
              {sizes.map((size) => {
                const active = selectedSizes.includes(size);
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() =>
                      setSelectedSizes((current) =>
                        current.includes(size)
                          ? current.filter((item) => item !== size)
                          : [...current, size]
                      )
                    }
                    className={`rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? "border-[#566de2] bg-blue-50 text-blue-900"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {selectedSizes.length > 0 ? (
          <div className="rounded-[24px] border border-slate-200 bg-slate-50 p-3">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-900">Piece-Wise Ordering</div>
              <div className="text-xs text-slate-500">Enter qty per size</div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {selectedSizes.map((size) => (
                <div key={size} className="flex items-center justify-between gap-2 rounded-2xl bg-white p-2">
                  <div className="min-w-[48px] rounded-xl bg-[#566de2] px-2 py-2 text-center text-xs font-bold text-white">
                    {size}
                  </div>
                  <div className="flex h-10 w-32 shrink-0 items-center overflow-hidden rounded-lg border border-slate-300 bg-white">
                    <button
                      type="button"
                      aria-label={`Decrease ${size} quantity`}
                      onClick={() => setPieceQuantity(size, (pieceQty[size] ?? 1) - 1)}
                      className="flex h-full w-10 shrink-0 items-center justify-center text-slate-500 transition hover:bg-blue-50 hover:text-[#566de2]"
                    >
                      <Minus size={15} />
                    </button>
                    <Input
                      type="number"
                      min="1"
                      max="999"
                      value={pieceQty[size] ?? 1}
                      onChange={(event) =>
                        setPieceQuantity(size, Number(event.target.value || 1))
                      }
                      className="h-full min-w-0 flex-1 rounded-none border-0 px-1 text-center font-semibold text-slate-900 shadow-none focus-visible:ring-0"
                    />
                    <button
                      type="button"
                      aria-label={`Increase ${size} quantity`}
                      onClick={() => setPieceQuantity(size, (pieceQty[size] ?? 1) + 1)}
                      className="flex h-full w-10 shrink-0 items-center justify-center text-slate-500 transition hover:bg-blue-50 hover:text-[#566de2]"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                disabled={colorUnavailable}
                onClick={addPiecesToCart}
                className="h-10 w-full bg-[#566de2] px-5 text-white hover:bg-[#3e55c8] sm:w-52"
              >
                <Plus size={15} className="mr-2" />
                Add To Cart
              </Button>
            </div>
          </div>
        ) : null}

        <div className="rounded-[24px] border border-dashed border-blue-300 bg-blue-50 p-3">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-slate-900">Set Ordering</div>
              <div className="text-xs text-slate-500">
                1 set = {sizes.join(" + ") || "All sizes"}
              </div>
            </div>
            <div className="flex h-10 w-32 items-center overflow-hidden rounded-lg border border-blue-200 bg-white">
              <button
                type="button"
                aria-label="Decrease set quantity"
                onClick={() => setSetQty((current) => Math.max(1, current - 1))}
                className="flex h-full w-10 items-center justify-center text-slate-500 transition hover:bg-blue-50 hover:text-[#566de2]"
              >
                <Minus size={15} />
              </button>
              <Input
                type="number"
                min="1"
                max="999"
                value={setQty}
                onChange={(event) =>
                  setSetQty(Math.max(1, Math.min(999, Number(event.target.value || 1))))
                }
                className="h-full min-w-0 flex-1 rounded-none border-0 px-0 text-center shadow-none focus-visible:ring-0"
              />
              <button
                type="button"
                aria-label="Increase set quantity"
                onClick={() => setSetQty((current) => Math.min(999, current + 1))}
                className="flex h-full w-10 items-center justify-center text-slate-500 transition hover:bg-blue-50 hover:text-[#566de2]"
              >
                <Plus size={15} />
              </button>
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              type="button"
              disabled={colorUnavailable}
              onClick={addSetToCart}
              className="h-10 w-full bg-[#566de2] px-5 text-white hover:bg-[#3e55c8] sm:w-52"
            >
              <ShoppingBag size={15} className="mr-2" />
              Add Sets To Cart
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

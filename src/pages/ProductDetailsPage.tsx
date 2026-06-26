import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Images,
  Info,
  Layers3,
  PackageCheck,
  PackageOpen,
  Palette,
  Ruler,
  Sparkles,
  Tag,
} from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import MainLayout from "@/components/MainLayoutProps";
import OmsCart from "@/components/OmsCart";
import { useAuth } from "@/context/AuthContext";
import { GarmentProductCard } from "@/features/garments/GarmentProductCard";
import {
  getGarmentBookingType,
  getGarmentCategory,
  getGarmentColors,
  getGarmentColorVariants,
  getGarmentFabric,
  getGarmentGallery,
  getGarmentTags,
} from "@/features/garments/productUtils";
import { getImageUrl } from "@/lib/imageUrl";
import { isGarmentsBusiness } from "@/lib/businessType";
import { Product } from "@/types";
import { apiUrl } from "@/url";

interface ProductDetailsLocationState {
  product?: Product;
  returnTo?: string;
}

function normalizeProduct(item: Record<string, unknown>): Product {
  let attributes: Record<string, unknown> = {};
  if (typeof item.attributes === "string") {
    try {
      attributes = JSON.parse(item.attributes);
    } catch {
      attributes = {};
    }
  } else if (item.attributes && typeof item.attributes === "object") {
    attributes = item.attributes as Record<string, unknown>;
  }

  return {
    id: String(item.id ?? ""),
    name: String(item.name ?? ""),
    brand: String(item.brand ?? attributes.brand ?? ""),
    model: String(item.model ?? attributes.model ?? ""),
    color: String(item.color ?? attributes.color ?? ""),
    price: Number(item.price ?? 0),
    stock: Number(item.stock ?? 0),
    description: String(item.description ?? ""),
    dealer_id: Number(item.dealerid ?? 0),
    dealerid: Number(item.dealerid ?? 0),
    image: item.image ? String(item.image) : null,
    attributes,
    business_type_id:
      item.business_type_id === null || item.business_type_id === undefined
        ? null
        : Number(item.business_type_id),
    variants: Array.isArray(item.variants) ? item.variants as Product["variants"] : [],
  };
}

function formatAttribute(value: unknown) {
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (value && typeof value === "object") return "";
  return String(value ?? "").trim();
}

function formatLabel(value: string) {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function toTextList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  if (typeof value !== "string") return [];
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function ProductDetailsPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const routeState = location.state as ProductDetailsLocationState | null;
  const [product, setProduct] = useState<Product | null>(routeState?.product ?? null);
  const [loading, setLoading] = useState(!routeState?.product);
  // Some older garment products have a missing/legacy business type. Product
  // detail routes are dealer-scoped, so the signed-in business type is the
  // authoritative fallback for choosing the garment ordering experience.
  const isGarment =
    isGarmentsBusiness(product?.business_type_id) ||
    isGarmentsBusiness(user?.business_type_id);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [productId]);

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;

    const loadProduct = async () => {
      try {
        const token = localStorage.getItem("token");
        const response = await fetch(`${apiUrl}/products/${productId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!response.ok) throw new Error("Product details could not be loaded");
        const data = await response.json();
        if (!cancelled) setProduct(normalizeProduct(data));
      } catch (error) {
        if (!routeState?.product) {
          toast.error(error instanceof Error ? error.message : "Product details could not be loaded");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadProduct();
    return () => {
      cancelled = true;
    };
  }, [productId, routeState?.product]);

  const gallery = useMemo(() => {
    if (!product) return [];
    const colorImages = getGarmentColorVariants(product).map((variant) => variant.image);
    return Array.from(
      new Set(
        [product.image, ...colorImages, ...getGarmentGallery(product)]
          .map((image) => getImageUrl(image))
          .filter((image): image is string => Boolean(image))
      )
    );
  }, [product]);

  const specifications = useMemo(() => {
    if (!product) return [];
    const hidden = new Set([
      "color_variants",
      "gallery_images",
      "available_colors",
      "product_tags",
      "product_description",
      "product_features",
      "highlights",
      "care",
      "care_instructions",
      "brand",
      "model",
      "color",
    ]);
    return Object.entries(product.attributes ?? {})
      .filter(([key]) => !hidden.has(key))
      .map(([key, value]) => [key, formatAttribute(value)] as const)
      .filter(([, value]) => Boolean(value));
  }, [product]);

  const sizes = useMemo(
    () =>
      Array.from(
        new Set((product?.variants ?? []).map((variant) => variant.size).filter(Boolean))
      ),
    [product]
  );

  const colors = useMemo(() => (product ? getGarmentColors(product) : []), [product]);
  const colorVariants = useMemo(
    () => (product ? getGarmentColorVariants(product) : []),
    [product]
  );

  const tags = useMemo(() => {
    if (!product) return [];
    const attributes = product.attributes ?? {};
    return Array.from(
      new Set(
        [
          ...getGarmentTags(product),
          getGarmentCategory(product),
          formatAttribute(attributes.master_category),
          formatAttribute(attributes.sub_category),
        ].filter(Boolean)
      )
    );
  }, [product]);

  const highlights = useMemo(() => {
    if (!product) return [];
    const attributes = product.attributes ?? {};
    const configured = [
      ...toTextList(attributes.product_features),
      ...toTextList(attributes.highlights),
    ];
    if (configured.length > 0) return Array.from(new Set(configured));

    const fabric = getGarmentFabric(product);
    const bookingType = getGarmentBookingType(product);
    return [
      fabric ? `${fabric} fabric` : "Quality material and finish",
      bookingType ? `${bookingType} ordering` : "Available for direct ordering",
      sizes.length > 0 ? `${sizes.length} available size options` : "Standard size availability",
      colors.length > 0 ? `${colors.length} available color options` : "Color details shown above",
    ];
  }, [colors.length, product, sizes.length]);

  const description = product
    ? product.description ||
      formatAttribute(product.attributes?.product_description) ||
      "Essential product information, variants, and ordering details are shown on this page."
    : "";
  const careInstructions = product
    ? formatAttribute(product.attributes?.care_instructions) ||
      formatAttribute(product.attributes?.care) ||
      "Follow the care label attached to the garment. Wash similar colours together and avoid harsh bleaching agents."
    : "";

  const goBack = () => {
    if (routeState?.returnTo) navigate(routeState.returnTo);
    else navigate(-1);
  };

  return (
    <MainLayout>
      <div className="min-h-screen px-2 py-2 sm:px-4">
        <div className="mx-auto max-w-7xl">
          <button
            type="button"
            onClick={goBack}
            className="mb-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-300 hover:text-blue-700"
          >
            <ArrowLeft size={16} />
            Back to products
          </button>

          {loading && !product ? (
            <div className="rounded-3xl border border-slate-200 bg-white px-6 py-20 text-center text-slate-500">
              Loading product details...
            </div>
          ) : !product ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
              <PackageOpen className="mx-auto h-12 w-12 text-slate-300" />
              <h1 className="mt-4 text-xl font-bold text-slate-900">Product not found</h1>
            </div>
          ) : (
            <>
              <div className="mb-5">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">
                  Product Details
                </p>
                <h1 className="mt-1 text-2xl font-bold text-slate-950 sm:text-3xl">
                  {product.name}
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Product ID #{product.id}
                </p>
              </div>

              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
                <div>
                  {isGarment ? (
                    <GarmentProductCard product={product} detailsMode />
                  ) : (
                    <OmsCart product={product} showSize detailsMode />
                  )}
                </div>

                <aside className="space-y-5">
                  <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                    <div className="border-b border-slate-100 bg-gradient-to-r from-blue-50 to-indigo-50 px-5 py-4">
                      <div className="flex items-center gap-2">
                        <Info size={18} className="text-[#566de2]" />
                        <h2 className="text-lg font-bold text-slate-900">About this product</h2>
                      </div>
                    </div>
                    <div className="p-5">
                      <p className="whitespace-pre-line text-sm leading-6 text-slate-600">
                        {description}
                      </p>
                      {tags.length > 0 ? (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {tags.map((item) => (
                            <span
                              key={item}
                              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600"
                            >
                              <Tag size={12} />
                              {item}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </section>

                  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center gap-2">
                      <PackageCheck size={18} className="text-[#566de2]" />
                      <h2 className="text-lg font-bold text-slate-900">Availability overview</h2>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-emerald-50 p-4">
                        <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                          Stock available
                        </div>
                        <div className="mt-1 text-2xl font-black text-emerald-900">{product.stock}</div>
                        <div className="text-xs text-emerald-700">base units</div>
                      </div>
                      <div className="rounded-2xl bg-blue-50 p-4">
                        <div className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                          Complete set
                        </div>
                        <div className="mt-1 text-2xl font-black text-blue-950">
                          {sizes.length || 1}
                        </div>
                        <div className="text-xs text-blue-700">size{sizes.length === 1 ? "" : "s"} per set</div>
                      </div>
                    </div>
                    <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                      <span className="font-semibold text-slate-900">Set composition:</span>{" "}
                      {sizes.join(" + ") || "Standard product"}
                    </div>
                  </section>

                  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center gap-2">
                      <Layers3 size={18} className="text-[#566de2]" />
                      <h2 className="text-lg font-bold text-slate-900">Colors &amp; sizes</h2>
                    </div>
                    <div className="mt-4">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                        <Palette size={14} /> Available colors
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {colors.length > 0 ? colors.map((color) => {
                          const variant = colorVariants.find(
                            (item) => item.color.toLowerCase() === color.toLowerCase()
                          );
                          return (
                            <span
                              key={color}
                              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-full border border-slate-300"
                                style={{ backgroundColor: variant?.hex || "#cbd5e1" }}
                              />
                              {color}
                            </span>
                          );
                        }) : <span className="text-sm text-slate-500">Standard color</span>}
                      </div>
                    </div>
                    <div className="mt-5">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                        <Ruler size={14} /> Available sizes
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {sizes.length > 0 ? sizes.map((size) => (
                          <span
                            key={size}
                            className="flex h-9 min-w-9 items-center justify-center rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700"
                          >
                            {size}
                          </span>
                        )) : <span className="text-sm text-slate-500">Standard size</span>}
                      </div>
                    </div>
                  </section>
                </aside>
              </div>

              <div className="mt-6 space-y-6">
                <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#566de2]">
                        Product details
                      </p>
                      <h2 className="mt-1 text-xl font-bold text-slate-900">Specifications &amp; attributes</h2>
                    </div>
                    <p className="text-sm text-slate-500">Everything you need before placing an order</p>
                  </div>
                  <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      ["Brand", product.brand || "Not specified"],
                      ["Model", product.model || "Not specified"],
                      ["Base stock", String(product.stock)],
                      ["Available sizes", sizes.join(", ") || "Standard"],
                      ...specifications.map(([key, value]) => [formatLabel(key), value]),
                    ].map(([label, value]) => (
                      <div key={`${label}-${value}`} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
                        <dd className="mt-1.5 font-semibold text-slate-800">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>

                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <div className="flex items-center gap-2">
                      <Sparkles size={19} className="text-[#566de2]" />
                      <h2 className="text-lg font-bold text-slate-900">Features &amp; highlights</h2>
                    </div>
                    <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                      {highlights.map((item) => (
                        <li key={item} className="flex items-start gap-3 rounded-2xl bg-blue-50/70 p-3 text-sm text-slate-700">
                          <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#566de2]" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <div className="flex items-center gap-2">
                      <Info size={19} className="text-[#566de2]" />
                      <h2 className="text-lg font-bold text-slate-900">Description &amp; care</h2>
                    </div>
                    <p className="mt-4 text-sm leading-6 text-slate-600">{description}</p>
                    <div className="mt-4 rounded-2xl border border-amber-100 bg-amber-50 p-4">
                      <div className="text-xs font-bold uppercase tracking-wide text-amber-800">Care instructions</div>
                      <p className="mt-1.5 text-sm leading-6 text-amber-950/75">{careInstructions}</p>
                    </div>
                  </section>
                </div>

                {gallery.length > 0 ? (
                  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <div className="flex items-center gap-2">
                      <Images size={19} className="text-[#566de2]" />
                      <h2 className="text-xl font-bold text-slate-900">Product gallery</h2>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">View available product and colour images</p>
                    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {gallery.map((image, index) => (
                        <div
                          key={image}
                          className="group flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <img
                            src={image}
                            alt={`${product.name} ${index + 1}`}
                            className="h-full w-full object-contain transition duration-300 group-hover:scale-105"
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </MainLayout>
  );
}

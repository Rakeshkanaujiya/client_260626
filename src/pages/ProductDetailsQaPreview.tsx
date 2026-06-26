import { GarmentProductCard } from "@/features/garments/GarmentProductCard";
import { Product } from "@/types";

const qaProduct: Product = {
  id: "999999",
  name: "QA Cotton Night Suit",
  brand: "Seerweb",
  model: "QA-2407",
  price: 499,
  stock: 48,
  description:
    "Soft cotton night suit used to verify the dynamic product details page and ordering controls.",
  business_type_id: 2,
  image: "http://127.0.0.1:8080/qa-product-blue.svg",
  color: "Navy, Bottle Green",
  attributes: {
    design_number: "QA-2407",
    booking_type: "Ready Stock",
    fabric_type: "Cotton",
    available_colors: ["Navy", "Bottle Green"],
    gallery_images: [
      "http://127.0.0.1:8080/qa-product-blue.svg",
      "http://127.0.0.1:8080/qa-product-green.svg",
    ],
    color_variants: [
      {
        color: "Navy",
        hex: "#1e3a8a",
        image: "http://127.0.0.1:8080/qa-product-blue.svg",
        sku: "QA-NAVY",
        price: 499,
        stock: 24,
        design_number: "QA-2407-N",
      },
      {
        color: "Bottle Green",
        hex: "#166534",
        image: "http://127.0.0.1:8080/qa-product-green.svg",
        sku: "QA-GREEN",
        price: 529,
        stock: 18,
        design_number: "QA-2407-G",
      },
    ],
  },
  variants: ["XS", "S", "M", "L", "XL"].map((size, index) => ({
    id: index + 1,
    product_id: 999999,
    size,
    color: "",
    qty: 20,
    mrp: 599,
    rate: 499,
    rack: "QA",
  })),
};

export default function ProductDetailsQaPreview() {
  return (
    <main className="min-h-screen bg-slate-100 p-8">
      <div className="mx-auto max-w-xl">
        <GarmentProductCard product={qaProduct} />
      </div>
    </main>
  );
}

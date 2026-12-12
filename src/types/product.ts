export type ProductUnit = "unidad" | "kg" | "litro";

export type ProductPresentation = {
  id: number;
  productId: number;
  name: string;
  price: number;
  units: number;
};

export type Product = {
  id: number;
  name: string;
  unit: ProductUnit;
  stock: number | null;
  available: boolean;
  imageUrl: string | null;
  presentations?: ProductPresentation[];
};

/** A single orderable line in the public menu: one product presentation. */
export type MenuEntry = {
  id: number; // presentation id — used as the cart line id
  productId: number;
  name: string; // "<producto> - <presentación>"
  price: number;
  units: number; // stock units this presentation consumes per unit sold
  stock: number | null;
};

export type CartItem = MenuEntry & { qty: number };

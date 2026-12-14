import { Product, ProductPresentation } from "@/types/product";
import { Customer } from "@/types/customer";

export type OrderStatus = "en_preparacion" | "entregado" | "cancelado";
export type OrderType = "para_llevar" | "en_local";
export type PaymentMethod = "efectivo" | "tarjeta" | "qr";
export type UserRole = "admin" | "empleado";
export type StockMoveType = "entrada" | "ajuste" | "venta" | "reversion";
export type CashMoveType = "ingreso" | "egreso";
export type SaleStatus = "pagado" | "pendiente" | "parcial" | "anulado";

export type OrderItem = {
  id: number;
  orderId: number;
  presentationId: number;
  quantity: number;
  note: string | null;
  unitPrice: number;
  units: number;
  description: string;
  presentation: ProductPresentation & { product: Product };
};

export type Payment = {
  id: number;
  orderId: number;
  cashSessionId: number;
  userId: number;
  method: PaymentMethod;
  amount: number;
  reference: string | null;
  requestKey: string | null;
  paidAt: string;
  voidedAt: string | null;
  voidedBy: number | null;
  voidReason: string | null;
};

export type Order = {
  id: number;
  customerId: number | null;
  guestName: string | null;
  userId: number;
  status: OrderStatus;
  orderType: OrderType;
  discount: number;
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: number | null;
  cancelReason: string | null;
  cashSessionId: number | null;
  dailyNumber: number | null;
  customer: Customer | null;
  orderItems: OrderItem[];
  payments: Payment[];
  cashSession: { openedAt: string } | null;
};

export type SaleRow = {
  orderId: number;
  refDate: string;
  customerName: string;
  methods: PaymentMethod[];
  total: number;
  paid: number;
  pending: number;
  status: SaleStatus;
};

export type SalesSummary = {
  recaudado: number;
  ventas: number;
  pendiente: number;
  anuladas: number;
};

export type CashSession = {
  id: number;
  openedBy: number;
  openedAt: string;
  openingAmount: number;
  closedBy: number | null;
  closedAt: string | null;
  countedAmount: number | null;
};

export type CashSummary = {
  sessionId: number;
  openedAt: string;
  closedAt: string | null;
  openingAmount: number;
  cashSales: number;
  qrSales: number;
  cardSales: number;
  income: number;
  expense: number;
  expectedCash: number;
  countedAmount: number | null;
  difference: number | null;
};

export type CashMovement = {
  id: number;
  cashSessionId: number;
  userId: number;
  type: CashMoveType;
  amount: number;
  reason: string;
  createdAt: string;
};

export type InventoryMovement = {
  id: number;
  productId: number;
  type: StockMoveType;
  quantity: number;
  orderId: number | null;
  userId: number;
  reason: string | null;
  createdAt: string;
};

export type AdminUser = {
  id: number;
  username: string;
  role: UserRole;
};

export type Settings = {
  id: number;
  businessName: string;
  businessAddress: string | null;
  businessPhone: string | null;
  footerMessage: string;
  printEnabled: boolean;
  autoPrintOnPayment: boolean;
  printDuplicate: boolean;
  paperWidthMm: number;
  showBusinessAddress: boolean;
  showBusinessPhone: boolean;
  showClientName: boolean;
  showOrderType: boolean;
  showPaymentBreakdown: boolean;
  showFooterMessage: boolean;
  autoDeliverOrders: boolean;
  updatedAt: string;
};

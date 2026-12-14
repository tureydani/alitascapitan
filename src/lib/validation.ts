import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().min(1, "El usuario es obligatorio"),
  password: z.string().min(1, "La contraseña es obligatoria"),
});

export const productUnitEnum = z.enum(["unidad", "kg", "litro"]);

export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(100),
  unit: productUnitEnum.optional().default("unidad"),
  stock: z.coerce.number().min(0, "El stock no puede ser negativo").optional().nullable(),
  available: z.coerce.boolean().optional().default(true),
});

// Stock is intentionally not editable here — quantity changes go through
// /api/inventory-movements (entrada/ajuste), which is trigger-gated and
// keeps an audit trail. A plain product PUT can rename or toggle availability.
export const updateProductSchema = z.object({
  name: z.string().trim().min(1).max(100),
  unit: productUnitEnum.optional().default("unidad"),
  available: z.coerce.boolean().optional().default(true),
});

export const createPresentationSchema = z.object({
  productId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(50),
  price: z.coerce.number().positive("El precio debe ser mayor a 0"),
  units: z.coerce.number().positive("Las unidades deben ser mayor a 0").optional().default(1),
});

export const updatePresentationSchema = z.object({
  name: z.string().trim().min(1).max(50),
  price: z.coerce.number().positive("El precio debe ser mayor a 0"),
  units: z.coerce.number().positive("Las unidades deben ser mayor a 0"),
});

export const createCustomerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  nitCi: z.string().trim().max(20).optional().nullable(),
});

export const updateCustomerSchema = createCustomerSchema;

export const orderStatusEnum = z.enum(["en_preparacion", "entregado", "cancelado"]);
export const orderTypeEnum = z.enum(["para_llevar", "en_local"]);

export const createOrderItemInputSchema = z.object({
  presentationId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive("La cantidad debe ser al menos 1"),
  note: z.string().trim().max(255).optional().nullable(),
});

export const createOrderSchema = z.object({
  customerId: z.coerce.number().int().positive().optional().nullable(),
  guestName: z.string().trim().min(1).max(120).optional().nullable(),
  orderType: orderTypeEnum.optional().default("para_llevar"),
  items: z.array(createOrderItemInputSchema).min(1, "El pedido no puede estar vacío"),
});

export const updateOrderSchema = z
  .object({
    status: z.enum(["entregado", "cancelado"]),
    cancelReason: z.string().trim().min(1).max(500).optional(),
  })
  .refine((data) => data.status !== "cancelado" || !!data.cancelReason, {
    message: "Debe indicar el motivo de cancelación",
    path: ["cancelReason"],
  });

export const updateOrderGuestNameSchema = z.object({
  guestName: z.string().trim().min(1, "El nombre no puede estar vacío").max(120),
});

export const updateOrderDetailsSchema = z
  .object({
    guestName: z.string().trim().min(1, "El nombre no puede estar vacío").max(120).optional(),
    orderType: orderTypeEnum.optional(),
    discount: z.coerce.number().min(0, "El descuento no puede ser negativo").optional(),
  })
  .refine(
    (data) => data.guestName !== undefined || data.orderType !== undefined || data.discount !== undefined,
    { message: "No se envió ningún campo para actualizar" }
  );

export const updateSettingsSchema = z.object({
  businessName: z.string().trim().max(100).optional().default(""),
  businessAddress: z.string().trim().max(160).optional().nullable(),
  businessPhone: z.string().trim().max(30).optional().nullable(),
  footerMessage: z.string().trim().max(160).optional().default("¡Gracias por su compra! Vuelva pronto."),
  printEnabled: z.coerce.boolean().optional().default(true),
  autoPrintOnPayment: z.coerce.boolean().optional().default(true),
  printDuplicate: z.coerce.boolean().optional().default(false),
  paperWidthMm: z.coerce.number().int().refine((v) => v === 58 || v === 80, "El ancho debe ser 58 o 80 mm"),
  showBusinessAddress: z.coerce.boolean().optional().default(true),
  showBusinessPhone: z.coerce.boolean().optional().default(true),
  showClientName: z.coerce.boolean().optional().default(true),
  showOrderType: z.coerce.boolean().optional().default(true),
  showPaymentBreakdown: z.coerce.boolean().optional().default(true),
  showFooterMessage: z.coerce.boolean().optional().default(true),
  autoDeliverOrders: z.coerce.boolean().optional().default(false),
});

export const createOrderItemSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  presentationId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive("La cantidad debe ser al menos 1"),
  note: z.string().trim().max(255).optional().nullable(),
});

export const bulkOrderItemsSchema = z.object({
  items: z.array(createOrderItemSchema).min(1, "No se enviaron items"),
});

export const updateOrderItemSchema = z.object({
  quantity: z.coerce.number().int().positive().optional(),
  note: z.string().trim().max(255).optional().nullable(),
});

export const stockMoveClientEnum = z.enum(["entrada", "ajuste"]);

export const createInventoryMovementSchema = z
  .object({
    productId: z.coerce.number().int().positive(),
    type: stockMoveClientEnum,
    quantity: z.coerce.number().refine((n) => n !== 0, "La cantidad no puede ser 0"),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((data) => data.type !== "entrada" || data.quantity > 0, {
    message: "Una entrada debe tener cantidad positiva",
    path: ["quantity"],
  });

export const cashSessionOpenSchema = z.object({
  openingAmount: z.coerce.number().min(0).optional().default(0),
});

export const cashSessionCloseSchema = z.object({
  countedAmount: z.coerce.number().min(0),
});

export const paymentMethodEnum = z.enum(["efectivo", "tarjeta", "qr"]);

export const createPaymentSchema = z.object({
  orderId: z.coerce.number().int().positive(),
  method: paymentMethodEnum.optional().default("efectivo"),
  amount: z.coerce.number().positive("El monto debe ser mayor a 0"),
  reference: z.string().trim().max(255).optional().nullable(),
  requestKey: z.string().uuid().optional(),
});

export const voidPaymentSchema = z.object({
  voidReason: z.string().trim().min(1).max(500),
});

export const saleStatusEnum = z.enum(["pagado", "pendiente", "parcial", "anulado"]);

export const salesQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  pageSize: z.coerce.number().int().positive().max(100).optional().default(20),
  search: z.string().trim().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  method: paymentMethodEnum.optional(),
  saleStatus: saleStatusEnum.optional(),
  cashSessionId: z.coerce.number().int().positive().optional(),
});

export const cashMoveTypeEnum = z.enum(["ingreso", "egreso"]);

export const createCashMovementSchema = z.object({
  type: cashMoveTypeEnum,
  amount: z.coerce.number().positive("El monto debe ser mayor a 0"),
  reason: z.string().trim().min(1).max(500),
});

export const userRoleEnum = z.enum(["admin", "empleado"]);

export const createUserSchema = z.object({
  username: z.string().trim().min(3).max(50),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres"),
  role: userRoleEnum.optional().default("empleado"),
});

export const updateUserSchema = z.object({
  username: z.string().trim().min(3).max(50),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .optional(),
  role: userRoleEnum,
});

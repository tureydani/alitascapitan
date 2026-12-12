-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "description" VARCHAR(160) NOT NULL DEFAULT '';

-- Backfill: freeze today's product/presentation names onto existing rows
-- so historical receipts never drift if a product is later renamed.
-- The item_check trigger forbids editing items on non-editable orders, so
-- it's disabled for this one-time backfill update.
ALTER TABLE "order_items" DISABLE TRIGGER "item_check";
UPDATE "order_items" i
   SET "description" = p.name || ' — ' || pp.name
  FROM "product_presentations" pp
  JOIN "products" p ON p.id = pp."product_id"
 WHERE pp.id = i."presentation_id";
ALTER TABLE "order_items" ENABLE TRIGGER "item_check";

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "discount" DECIMAL(10,2) NOT NULL DEFAULT 0 CHECK ("discount" >= 0);

-- CreateTable
CREATE TABLE "settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "business_name" VARCHAR(100) NOT NULL DEFAULT '',
    "business_address" VARCHAR(160),
    "business_phone" VARCHAR(30),
    "footer_message" VARCHAR(160) NOT NULL DEFAULT '¡Gracias por su compra! Vuelva pronto.',
    "print_enabled" BOOLEAN NOT NULL DEFAULT true,
    "paper_width_mm" INTEGER NOT NULL DEFAULT 80,
    "show_business_address" BOOLEAN NOT NULL DEFAULT true,
    "show_business_phone" BOOLEAN NOT NULL DEFAULT true,
    "show_client_name" BOOLEAN NOT NULL DEFAULT true,
    "show_order_type" BOOLEAN NOT NULL DEFAULT true,
    "show_payment_breakdown" BOOLEAN NOT NULL DEFAULT true,
    "show_footer_message" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settings_single_row" CHECK ("id" = 1)
);

-- Seed the single settings row so the app can always expect one to exist.
INSERT INTO "settings" ("id", "updated_at") VALUES (1, now());

-- ========== Discount-aware totals ==========
-- order_totals.pending must account for the order's discount, and the
-- payment_before trigger (which enforces "payment can't exceed pending")
-- must agree with it, or a payment could be accepted for more than what's
-- actually owed after a discount.

DROP VIEW "order_totals";
CREATE VIEW order_totals AS
SELECT o.id AS order_id, o.status, o.created_at, o.discount,
       COALESCE(i.total, 0) AS total,
       COALESCE(p.paid, 0)  AS paid,
       CASE WHEN o.status = 'cancelado' THEN 0
            ELSE COALESCE(i.total, 0) - o.discount - COALESCE(p.paid, 0) END AS pending
  FROM orders o
  LEFT JOIN (SELECT order_id, SUM(quantity * unit_price) AS total
               FROM order_items GROUP BY order_id) i ON i.order_id = o.id
  LEFT JOIN (SELECT order_id, SUM(amount) AS paid
               FROM payments WHERE voided_at IS NULL GROUP BY order_id) p ON p.order_id = o.id;

CREATE OR REPLACE FUNCTION payment_before() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pending numeric;
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.cash_session_id := open_session();
        NEW.voided_at := NULL; NEW.voided_by := NULL; NEW.void_reason := NULL;
        PERFORM 1 FROM orders WHERE id = NEW.order_id AND status <> 'cancelado' FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'El pedido está cancelado o no existe'; END IF;
        SELECT COALESCE((SELECT SUM(quantity * unit_price) FROM order_items
                          WHERE order_id = NEW.order_id), 0)
             - (SELECT discount FROM orders WHERE id = NEW.order_id)
             - COALESCE((SELECT SUM(amount) FROM payments
                          WHERE order_id = NEW.order_id AND voided_at IS NULL), 0)
          INTO pending;
        IF NEW.amount > pending THEN
            RAISE EXCEPTION 'El pago supera el saldo pendiente (Bs %)', pending;
        END IF;
        RETURN NEW;
    END IF;
    -- lo único que se puede cambiar de un pago es anularlo
    IF OLD.voided_at IS NOT NULL OR NEW.voided_by IS NULL
       OR (NEW.order_id, NEW.cash_session_id, NEW.user_id, NEW.method, NEW.amount, NEW.paid_at)
          IS DISTINCT FROM
          (OLD.order_id, OLD.cash_session_id, OLD.user_id, OLD.method, OLD.amount, OLD.paid_at) THEN
        RAISE EXCEPTION 'Un pago solo se puede anular, y una sola vez';
    END IF;
    PERFORM require_admin(NEW.voided_by);
    IF open_session() <> OLD.cash_session_id THEN
        RAISE EXCEPTION 'La jornada de ese pago ya cerró: registre un egreso';
    END IF;
    NEW.voided_at := now();
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION order_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'en_preparacion' THEN
            RAISE EXCEPTION 'Un pedido nuevo empieza en preparación';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.status <> 'en_preparacion' THEN
        RAISE EXCEPTION 'El pedido % ya está %', OLD.id, OLD.status;
    END IF;
    IF NEW.discount IS DISTINCT FROM OLD.discount THEN
        IF EXISTS (SELECT 1 FROM payments WHERE order_id = OLD.id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'El pedido % ya tiene pagos', OLD.id;
        END IF;
        IF NEW.discount > COALESCE((SELECT SUM(quantity * unit_price) FROM order_items
                                      WHERE order_id = OLD.id), 0) THEN
            RAISE EXCEPTION 'El descuento no puede superar el total del pedido';
        END IF;
    END IF;
    IF NEW.status = 'cancelado' THEN
        IF EXISTS (SELECT 1 FROM payments WHERE order_id = OLD.id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'Anule los pagos antes de cancelar el pedido';
        END IF;
        NEW.cancelled_at := now();
    END IF;
    RETURN NEW;
END $$;

-- ========== Receipt snapshot ==========
-- Freeze "<producto> — <presentación>" onto each item at insert time so a
-- later product/presentation rename can never change a printed receipt.
CREATE OR REPLACE FUNCTION item_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN PERFORM check_editable(OLD.order_id); END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    PERFORM check_editable(NEW.order_id);
    IF TG_OP = 'INSERT' OR NEW.presentation_id <> OLD.presentation_id THEN
        SELECT pp.price, pp.units, p.name || ' — ' || pp.name
          INTO NEW.unit_price, NEW.units, NEW.description
          FROM product_presentations pp JOIN products p ON p.id = pp.product_id
         WHERE pp.id = NEW.presentation_id AND p.available;
        IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;
    ELSE
        NEW.unit_price := OLD.unit_price;
        NEW.units := OLD.units;
        NEW.description := OLD.description;
    END IF;
    RETURN NEW;
END $$;

-- Pollería v2 (PostgreSQL). Para una base NUEVA o de prueba: no migra datos.
-- La base completa sola: precio, descuento de stock, jornada de caja y fechas.

CREATE TYPE "UserRole"      AS ENUM ('admin', 'empleado');
CREATE TYPE "OrderStatus"   AS ENUM ('en_preparacion', 'entregado', 'cancelado');
CREATE TYPE "PaymentMethod" AS ENUM ('efectivo', 'tarjeta', 'qr');
CREATE TYPE "StockMove"     AS ENUM ('entrada', 'ajuste', 'venta', 'reversion');
CREATE TYPE "CashMove"      AS ENUM ('ingreso', 'egreso');

-- ========== TABLAS ==========
CREATE TABLE users (
    id            serial PRIMARY KEY,
    username      text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    role          "UserRole" NOT NULL DEFAULT 'empleado'
);

CREATE TABLE customers (
    id     serial PRIMARY KEY,
    name   varchar(100) NOT NULL,
    nit_ci varchar(20) UNIQUE
);

CREATE TABLE products (
    id        serial PRIMARY KEY,
    name      varchar(100) NOT NULL UNIQUE,
    unit      varchar(10) NOT NULL DEFAULT 'unidad' CHECK (unit IN ('unidad','kg','litro')),
    stock     numeric(10,3) CHECK (stock >= 0),     -- NULL = sin control
    available boolean NOT NULL DEFAULT true,         -- false = no se vende
    image_url varchar(500)                           -- NULL = sin foto, se usa el ícono genérico
);

CREATE TABLE product_presentations (
    id         serial PRIMARY KEY,
    product_id int NOT NULL REFERENCES products(id),
    name       varchar(50) NOT NULL,
    price      numeric(10,2) NOT NULL CHECK (price > 0),
    units      numeric(10,3) NOT NULL DEFAULT 1 CHECK (units > 0),  -- stock que consume
    UNIQUE (product_id, name)
);

CREATE TABLE orders (
    id            serial PRIMARY KEY,
    customer_id   int REFERENCES customers(id),      -- NULL = cliente ocasional
    user_id       int NOT NULL REFERENCES users(id),
    status        "OrderStatus" NOT NULL DEFAULT 'en_preparacion',
    created_at    timestamptz NOT NULL DEFAULT now(),
    cancelled_at  timestamptz,
    cancelled_by  int REFERENCES users(id),
    cancel_reason text,
    CHECK (status <> 'cancelado' OR (cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL))
);

CREATE TABLE order_items (
    id              serial PRIMARY KEY,
    order_id        int NOT NULL REFERENCES orders(id),
    presentation_id int NOT NULL REFERENCES product_presentations(id),
    quantity        int NOT NULL CHECK (quantity > 0),
    note            text,                            -- 'sin ají', etc.
    unit_price      numeric(10,2) NOT NULL DEFAULT 0, -- lo pone la base
    units           numeric(10,3) NOT NULL DEFAULT 0  -- lo pone la base
);

CREATE TABLE inventory_movements (
    id         serial PRIMARY KEY,
    product_id int NOT NULL REFERENCES products(id),
    type       "StockMove" NOT NULL,
    quantity   numeric(10,3) NOT NULL CHECK (quantity <> 0),  -- + entra, - sale
    order_id   int REFERENCES orders(id),
    user_id    int NOT NULL REFERENCES users(id),
    reason     text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (type NOT IN ('entrada','ajuste') OR reason IS NOT NULL),
    CHECK (type NOT IN ('venta','reversion') OR order_id IS NOT NULL),
    CHECK (type <> 'entrada' OR quantity > 0)
);

CREATE TABLE cash_sessions (
    id             serial PRIMARY KEY,
    opened_by      int NOT NULL REFERENCES users(id),
    opened_at      timestamptz NOT NULL DEFAULT now(),
    opening_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (opening_amount >= 0),
    closed_by      int REFERENCES users(id),
    closed_at      timestamptz,
    counted_amount numeric(10,2) CHECK (counted_amount >= 0),
    CHECK (num_nulls(closed_by, counted_amount) IN (0, 2))
);
CREATE UNIQUE INDEX one_open_session ON cash_sessions ((true)) WHERE closed_at IS NULL;

CREATE TABLE payments (
    id              serial PRIMARY KEY,
    order_id        int NOT NULL REFERENCES orders(id),
    cash_session_id int NOT NULL DEFAULT 0 REFERENCES cash_sessions(id), -- lo pone la base
    user_id         int NOT NULL REFERENCES users(id),
    method          "PaymentMethod" NOT NULL DEFAULT 'efectivo',
    amount          numeric(10,2) NOT NULL CHECK (amount > 0),
    reference       text,                     -- comprobante QR/tarjeta
    request_key     uuid UNIQUE,              -- opcional: evita cobrar doble al reintentar
    paid_at         timestamptz NOT NULL DEFAULT now(),
    voided_at       timestamptz,
    voided_by       int REFERENCES users(id),
    void_reason     text,
    CHECK (num_nulls(voided_by, void_reason) IN (0, 2))
);

CREATE TABLE cash_movements (
    id              serial PRIMARY KEY,
    cash_session_id int NOT NULL DEFAULT 0 REFERENCES cash_sessions(id), -- lo pone la base
    user_id         int NOT NULL REFERENCES users(id),
    type            "CashMove" NOT NULL,
    amount          numeric(10,2) NOT NULL CHECK (amount > 0),
    reason          text NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ON orders (status, created_at);
CREATE INDEX ON order_items (order_id);
CREATE INDEX ON inventory_movements (order_id);
CREATE INDEX ON payments (order_id);
CREATE INDEX ON payments (cash_session_id);
CREATE INDEX ON cash_movements (cash_session_id);

-- ========== REGLAS ==========
CREATE FUNCTION require_admin(uid int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = uid AND role = 'admin') THEN
        RAISE EXCEPTION 'Esta operación requiere un administrador';
    END IF;
END $$;

CREATE FUNCTION open_session() RETURNS int LANGUAGE plpgsql AS $$
DECLARE sid int;
BEGIN
    SELECT id INTO sid FROM cash_sessions WHERE closed_at IS NULL FOR SHARE;
    IF sid IS NULL THEN RAISE EXCEPTION 'No hay una jornada de caja abierta'; END IF;
    RETURN sid;
END $$;

CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'No se permite modificar ni borrar registros de %', TG_TABLE_NAME;
END $$;

-- Un pedido solo se edita en preparación y sin pagos vigentes
CREATE FUNCTION check_editable(oid int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM orders WHERE id = oid AND status = 'en_preparacion' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'El pedido % ya no se puede modificar', oid; END IF;
    IF EXISTS (SELECT 1 FROM payments WHERE order_id = oid AND voided_at IS NULL) THEN
        RAISE EXCEPTION 'El pedido % ya tiene pagos', oid;
    END IF;
END $$;

-- Iguala el stock descontado con lo que el pedido tiene ahora
CREATE FUNCTION sync_stock(oid int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO inventory_movements (product_id, type, quantity, order_id, user_id)
    SELECT p.id,
           CASE WHEN d.diff < 0 THEN 'venta' ELSE 'reversion' END::"StockMove",
           d.diff, oid, COALESCE(o.cancelled_by, o.user_id)
      FROM (SELECT product_id, SUM(q) AS diff
              FROM (SELECT pp.product_id, -(i.quantity * i.units) AS q
                      FROM order_items i
                      JOIN product_presentations pp ON pp.id = i.presentation_id
                      JOIN orders o2 ON o2.id = i.order_id
                     WHERE i.order_id = oid AND o2.status <> 'cancelado'
                    UNION ALL
                    SELECT product_id, -quantity FROM inventory_movements
                     WHERE order_id = oid) x
             GROUP BY product_id) d
      JOIN products p ON p.id = d.product_id
      JOIN orders o ON o.id = oid
     WHERE d.diff <> 0 AND p.stock IS NOT NULL
     ORDER BY p.id;
END $$;

CREATE FUNCTION apply_stock_move() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.type = 'ajuste' THEN PERFORM require_admin(NEW.user_id); END IF;
    UPDATE products SET stock = stock + NEW.quantity
     WHERE id = NEW.product_id AND stock IS NOT NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'El producto % no controla stock', NEW.product_id; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER stock_apply BEFORE INSERT ON inventory_movements
    FOR EACH ROW EXECUTE FUNCTION apply_stock_move();

CREATE FUNCTION item_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN PERFORM check_editable(OLD.order_id); END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    PERFORM check_editable(NEW.order_id);
    IF TG_OP = 'INSERT' OR NEW.presentation_id <> OLD.presentation_id THEN
        SELECT pp.price, pp.units INTO NEW.unit_price, NEW.units
          FROM product_presentations pp JOIN products p ON p.id = pp.product_id
         WHERE pp.id = NEW.presentation_id AND p.available;
        IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;
    ELSE
        NEW.unit_price := OLD.unit_price;
        NEW.units := OLD.units;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER item_check BEFORE INSERT OR UPDATE OR DELETE ON order_items
    FOR EACH ROW EXECUTE FUNCTION item_before();

CREATE FUNCTION item_after() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN PERFORM sync_stock(OLD.order_id); END IF;
    IF TG_OP <> 'DELETE' THEN PERFORM sync_stock(NEW.order_id); END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER item_stock AFTER INSERT OR UPDATE OR DELETE ON order_items
    FOR EACH ROW EXECUTE FUNCTION item_after();

CREATE FUNCTION order_before() RETURNS trigger LANGUAGE plpgsql AS $$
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
    IF NEW.status = 'cancelado' THEN
        IF EXISTS (SELECT 1 FROM payments WHERE order_id = OLD.id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'Anule los pagos antes de cancelar el pedido';
        END IF;
        NEW.cancelled_at := now();
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER order_check BEFORE INSERT OR UPDATE ON orders
    FOR EACH ROW EXECUTE FUNCTION order_before();

CREATE FUNCTION order_after_cancel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM sync_stock(NEW.id);
    RETURN NULL;
END $$;
CREATE TRIGGER order_cancel AFTER UPDATE ON orders
    FOR EACH ROW WHEN (NEW.status = 'cancelado') EXECUTE FUNCTION order_after_cancel();

CREATE FUNCTION payment_before() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pending numeric;
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.cash_session_id := open_session();
        NEW.voided_at := NULL; NEW.voided_by := NULL; NEW.void_reason := NULL;
        PERFORM 1 FROM orders WHERE id = NEW.order_id AND status <> 'cancelado' FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'El pedido está cancelado o no existe'; END IF;
        SELECT COALESCE((SELECT SUM(quantity * unit_price) FROM order_items
                          WHERE order_id = NEW.order_id), 0)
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
CREATE TRIGGER payment_check BEFORE INSERT OR UPDATE ON payments
    FOR EACH ROW EXECUTE FUNCTION payment_before();

CREATE FUNCTION cash_move_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.cash_session_id := open_session();
    RETURN NEW;
END $$;
CREATE TRIGGER cash_move_check BEFORE INSERT ON cash_movements
    FOR EACH ROW EXECUTE FUNCTION cash_move_before();

CREATE FUNCTION session_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM require_admin(NEW.opened_by);
        NEW.closed_at := NULL; NEW.closed_by := NULL; NEW.counted_amount := NULL;
        RETURN NEW;
    END IF;
    IF OLD.closed_at IS NOT NULL THEN RAISE EXCEPTION 'La jornada ya está cerrada'; END IF;
    IF NEW.closed_by IS NULL OR (NEW.opened_by, NEW.opened_at, NEW.opening_amount)
       IS DISTINCT FROM (OLD.opened_by, OLD.opened_at, OLD.opening_amount) THEN
        RAISE EXCEPTION 'Una jornada abierta solo se puede cerrar';
    END IF;
    PERFORM require_admin(NEW.closed_by);
    NEW.closed_at := now();
    RETURN NEW;
END $$;
CREATE TRIGGER session_check BEFORE INSERT OR UPDATE ON cash_sessions
    FOR EACH ROW EXECUTE FUNCTION session_before();

-- Nada comercial se borra
CREATE TRIGGER keep_orders   BEFORE DELETE ON orders              FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER keep_payments BEFORE DELETE ON payments            FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER keep_sessions BEFORE DELETE ON cash_sessions       FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER keep_cash     BEFORE UPDATE OR DELETE ON cash_movements      FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER keep_stock    BEFORE UPDATE OR DELETE ON inventory_movements FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- ========== VISTAS ==========
CREATE VIEW order_totals AS
SELECT o.id AS order_id, o.status, o.created_at,
       COALESCE(i.total, 0) AS total,
       COALESCE(p.paid, 0)  AS paid,
       CASE WHEN o.status = 'cancelado' THEN 0
            ELSE COALESCE(i.total, 0) - COALESCE(p.paid, 0) END AS pending
  FROM orders o
  LEFT JOIN (SELECT order_id, SUM(quantity * unit_price) AS total
               FROM order_items GROUP BY order_id) i ON i.order_id = o.id
  LEFT JOIN (SELECT order_id, SUM(amount) AS paid
               FROM payments WHERE voided_at IS NULL GROUP BY order_id) p ON p.order_id = o.id;

CREATE VIEW cash_summary AS
SELECT s.id AS session_id, s.opened_at, s.closed_at, s.opening_amount,
       p.cash AS cash_sales, p.qr AS qr_sales, p.card AS card_sales,
       m.income, m.expense,
       s.opening_amount + p.cash + m.income - m.expense AS expected_cash,
       s.counted_amount,
       s.counted_amount - (s.opening_amount + p.cash + m.income - m.expense) AS difference
  FROM cash_sessions s
 CROSS JOIN LATERAL (
       SELECT COALESCE(SUM(amount) FILTER (WHERE method = 'efectivo'), 0) AS cash,
              COALESCE(SUM(amount) FILTER (WHERE method = 'qr'), 0)       AS qr,
              COALESCE(SUM(amount) FILTER (WHERE method = 'tarjeta'), 0)  AS card
         FROM payments WHERE cash_session_id = s.id AND voided_at IS NULL) p
 CROSS JOIN LATERAL (
       SELECT COALESCE(SUM(amount) FILTER (WHERE type = 'ingreso'), 0) AS income,
              COALESCE(SUM(amount) FILTER (WHERE type = 'egreso'), 0)  AS expense
         FROM cash_movements WHERE cash_session_id = s.id) m;
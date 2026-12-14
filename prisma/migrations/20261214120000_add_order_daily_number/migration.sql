-- Agrega numeración diaria de pedidos por jornada de caja: cada pedido
-- nuevo se liga a la jornada abierta y recibe un correlativo que empieza
-- en 1 dentro de esa jornada. Los pedidos existentes quedan en NULL (no
-- se migran datos históricos). Crear un pedido ahora exige una jornada
-- abierta, igual que ya exigía cobrar (ver open_session()).
ALTER TABLE "orders"
    ADD COLUMN "cash_session_id" int REFERENCES cash_sessions(id),
    ADD COLUMN "daily_number" int;

CREATE OR REPLACE FUNCTION order_before() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sid int;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'en_preparacion' THEN
            RAISE EXCEPTION 'Un pedido nuevo empieza en preparación';
        END IF;
        sid := open_session();
        -- Bloquea la fila de la jornada para que dos pedidos simultáneos
        -- no calculen el mismo MAX(daily_number) y choquen.
        PERFORM 1 FROM cash_sessions WHERE id = sid FOR UPDATE;
        NEW.cash_session_id := sid;
        NEW.daily_number := 1 + COALESCE(
            (SELECT MAX(daily_number) FROM orders WHERE cash_session_id = sid), 0);
        RETURN NEW;
    END IF;

    IF OLD.status = 'cancelado' THEN
        RAISE EXCEPTION 'El pedido % ya está cancelado', OLD.id;
    END IF;

    IF OLD.status = 'entregado' THEN
        IF NEW.status <> 'cancelado' THEN
            RAISE EXCEPTION 'El pedido % ya está entregado', OLD.id;
        END IF;
        PERFORM require_admin(NEW.cancelled_by);
        NEW.cancelled_at := now();
        RETURN NEW;
    END IF;

    -- OLD.status = 'en_preparacion'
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

-- order_before() tomaba FOR SHARE en open_session() y luego FOR UPDATE
-- sobre la misma fila de cash_sessions para calcular daily_number: dos
-- pedidos simultáneos podían quedar cada uno con el FOR SHARE del otro y
-- bloquearse mutuamente al pedir FOR UPDATE, y Postgres aborta uno de los
-- dos con un deadlock. Se reemplaza ese FOR UPDATE por un lock consultivo
-- de transacción (pg_advisory_xact_lock), que no choca con el FOR SHARE
-- de open_session() ni con el de otros pedidos: solo serializa el cálculo
-- de daily_number entre sí.
CREATE OR REPLACE FUNCTION order_before() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sid int;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'en_preparacion' THEN
            RAISE EXCEPTION 'Un pedido nuevo empieza en preparación';
        END IF;
        sid := open_session();
        PERFORM pg_advisory_xact_lock(sid);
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

-- Red de seguridad: ningún pedido debería repetir daily_number dentro de
-- la misma jornada. También sirve de índice para el MAX() de arriba.
CREATE UNIQUE INDEX orders_cash_session_daily_number_key
    ON orders (cash_session_id, daily_number)
    WHERE cash_session_id IS NOT NULL;

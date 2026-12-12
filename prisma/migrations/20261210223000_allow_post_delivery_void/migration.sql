-- Reemplaza order_before() (ya redefinida por
-- 20261210222239_add_discount_settings_receipt_snapshot para el chequeo de
-- descuento) agregando la transición entregado -> cancelado, solo admin.
CREATE OR REPLACE FUNCTION order_before() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'en_preparacion' THEN
            RAISE EXCEPTION 'Un pedido nuevo empieza en preparación';
        END IF;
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

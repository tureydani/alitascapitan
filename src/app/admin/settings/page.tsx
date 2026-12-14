"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { Settings } from "@/types/admin";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

type FormState = Omit<Settings, "id" | "updatedAt">;

const emptyForm: FormState = {
  businessName: "",
  businessAddress: "",
  businessPhone: "",
  footerMessage: "¡Gracias por su compra! Vuelva pronto.",
  printEnabled: true,
  autoPrintOnPayment: true,
  printDuplicate: false,
  paperWidthMm: 80,
  showBusinessAddress: true,
  showBusinessPhone: true,
  showClientName: true,
  showOrderType: true,
  showPaymentBreakdown: true,
  showFooterMessage: true,
  autoDeliverOrders: false,
};

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-4 py-2.5 border-b border-[var(--color-border)] last:border-0 cursor-pointer">
      <span>
        <span className="block font-medium text-[var(--color-text)]">{label}</span>
        {description && <span className="block text-sm text-[var(--color-text-muted)]">{description}</span>}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 w-5 h-5 accent-[var(--color-primary)] shrink-0"
      />
    </label>
  );
}

export default function SettingsAdminPage() {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<Settings>("/api/settings")
      .then(({ id, updatedAt, ...rest }) => {
        void id;
        void updatedAt;
        setForm(rest);
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await apiFetch<Settings>("/api/settings", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      const { id, updatedAt, ...rest } = saved;
      void id;
      void updatedAt;
      setForm(rest);
      toast.success("Configuración guardada correctamente");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la configuración");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-[var(--color-text-muted)]">Cargando...</p>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-primary)] mb-4">Configuración</h1>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        <Card className="p-4">
          <h2 className="font-bold text-lg mb-3">Datos del negocio</h2>
          <p className="text-sm text-[var(--color-text-muted)] mb-3">
            Aparecen en el encabezado del comprobante impreso.
          </p>
          <div className="flex flex-col gap-3">
            <input
              placeholder="Nombre de la pollería"
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              maxLength={100}
              className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
            />
            <input
              placeholder="Dirección del establecimiento"
              value={form.businessAddress ?? ""}
              onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
              maxLength={160}
              className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
            />
            <input
              placeholder="Teléfono / WhatsApp"
              value={form.businessPhone ?? ""}
              onChange={(e) => setForm({ ...form, businessPhone: e.target.value })}
              maxLength={30}
              className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
            />
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="font-bold text-lg mb-3">Flujo de pedidos</h2>
          <ToggleRow
            label="Entregar pedidos automáticamente"
            description="Al crear un pedido, queda marcado como 'Entregado' de inmediato, sin pasar por 'En preparación'. Úsalo si el negocio se guía con papel y no necesita la pantalla de pedidos para seguir el estado de cada uno. Si lo apagas, los pedidos vuelven a requerir marcarlos como entregados manualmente desde la pantalla de Pedidos."
            checked={form.autoDeliverOrders}
            onChange={(v) => setForm({ ...form, autoDeliverOrders: v })}
          />
        </Card>

        <Card className="p-4">
          <h2 className="font-bold text-lg mb-3">Impresión de comprobantes</h2>
          <ToggleRow
            label="Habilitar impresión"
            description="Si está apagado, no se muestra el botón de imprimir en los pedidos."
            checked={form.printEnabled}
            onChange={(v) => setForm({ ...form, printEnabled: v })}
          />
          {form.printEnabled && (
            <>
              <ToggleRow
                label="Imprimir automáticamente al cobrar"
                description="Al registrar un pago que deja el pedido totalmente pagado, se abre el comprobante para imprimir sin tener que pulsar el botón. Si lo apagas, siempre puedes imprimir manualmente desde el detalle del pedido."
                checked={form.autoPrintOnPayment}
                onChange={(v) => setForm({ ...form, autoPrintOnPayment: v })}
              />
              <ToggleRow
                label="Imprimir ticket doble"
                description="Imprime dos copias en el mismo trabajo de impresión, una marcada 'CLIENTE' y otra 'RECEPCIÓN', para que una se la lleve el cliente y la otra se quede en el local. Si lo apagas, se imprime una sola copia."
                checked={form.printDuplicate}
                onChange={(v) => setForm({ ...form, printDuplicate: v })}
              />
            </>
          )}
          <div className="flex items-center justify-between gap-4 py-2.5">
            <span>
              <span className="block font-medium text-[var(--color-text)]">Ancho del papel</span>
              <span className="block text-sm text-[var(--color-text-muted)]">
                Según el rollo que use tu impresora térmica.
              </span>
            </span>
            <select
              value={form.paperWidthMm}
              onChange={(e) => setForm({ ...form, paperWidthMm: Number(e.target.value) })}
              className="border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
            >
              <option value={58}>58 mm</option>
              <option value={80}>80 mm</option>
            </select>
          </div>

          <div className="mt-3 p-3 rounded-lg bg-[var(--color-bg)] text-sm text-[var(--color-text-muted)]">
            <p className="font-medium text-[var(--color-text)] mb-1">¿Cómo se conecta la impresora?</p>
            <p>
              El sistema corre en la nube, así que nunca se conecta directamente a la impresora: quien imprime es
              el navegador de la computadora o tablet del local. Para que funcione, esa impresora térmica (USB o de
              red) debe estar instalada como impresora normal de Windows — así aparece en el diálogo de impresión
              al tocar &quot;Imprimir comprobante&quot;. La mayoría de impresoras térmicas de 58/80mm (Epson,
              Xprinter, genéricas) incluyen ese driver. Configura aquí el ancho de papel para que el recibo se vea
              bien ajustado a tu rollo.
            </p>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="font-bold text-lg mb-3">Campos del comprobante</h2>
          <p className="text-sm text-[var(--color-text-muted)] mb-2">
            Desactiva los campos que no quieras mostrar en el papel impreso.
          </p>
          <ToggleRow
            label="Dirección del negocio"
            checked={form.showBusinessAddress}
            onChange={(v) => setForm({ ...form, showBusinessAddress: v })}
          />
          <ToggleRow
            label="Teléfono del negocio"
            checked={form.showBusinessPhone}
            onChange={(v) => setForm({ ...form, showBusinessPhone: v })}
          />
          <ToggleRow
            label="Nombre del cliente"
            checked={form.showClientName}
            onChange={(v) => setForm({ ...form, showClientName: v })}
          />
          <ToggleRow
            label="Tipo de pedido"
            checked={form.showOrderType}
            onChange={(v) => setForm({ ...form, showOrderType: v })}
          />
          <ToggleRow
            label="Desglose de forma de pago"
            checked={form.showPaymentBreakdown}
            onChange={(v) => setForm({ ...form, showPaymentBreakdown: v })}
          />
          <ToggleRow
            label="Mensaje de agradecimiento"
            checked={form.showFooterMessage}
            onChange={(v) => setForm({ ...form, showFooterMessage: v })}
          />
          {form.showFooterMessage && (
            <input
              placeholder="Mensaje de agradecimiento"
              value={form.footerMessage}
              onChange={(e) => setForm({ ...form, footerMessage: e.target.value })}
              maxLength={160}
              className="mt-3 w-full border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] rounded-lg px-3 py-2"
            />
          )}
        </Card>

        <div>
          <Button type="submit" loading={saving}>
            Guardar configuración
          </Button>
        </div>
      </form>
    </div>
  );
}

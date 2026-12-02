"use client"

import Link from "next/link"
import { useTranslation } from "@/i18n/locale-context"
import { BrandConfig } from "@/lib/config/brand"

export default function TermsOfServicePage() {
  const { locale } = useTranslation()
  const isEs = locale === "es"

  return (
    <div className="min-h-screen py-24 px-4 bg-background">
      <div className="max-w-3xl mx-auto prose prose-neutral dark:prose-invert">
        <h1 className="text-4xl font-serif font-bold mb-8">
          {isEs ? "Términos de Servicio" : "Terms of Service"}
        </h1>

        <div className="space-y-8 text-muted-foreground">
          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Pedidos y Precios" : "Orders & Pricing"}
            </h2>
            <p>
              {isEs
                ? "Todos los precios se muestran en dólares estadounidenses (USD). Los impuestos sobre las ventas aplicables se calculan automáticamente durante el pago a través de Stripe Tax según la dirección de entrega en Estados Unidos, junto con nuestra tarifa estándar de envío asegurado de $25.00 USD."
                : "All prices are listed in US Dollars (USD). Applicable sales taxes are calculated automatically during checkout via Stripe Tax based on your United States delivery address, alongside our $25.00 USD flat-rate insured shipping."}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Disponibilidad y Confirmación" : "Availability & Order Confirmation"}
            </h2>
            <p>
              {isEs
                ? "El inventario se reserva al iniciar el pago seguro en Stripe y los pedidos quedan confirmados una vez que Stripe verifica el pago. Nos reservamos el derecho de cancelar y reembolsar cualquier pedido en caso de error de inventario o verificación de fraude."
                : "Inventory is reserved when secure checkout is initiated in Stripe, and orders are confirmed once payment is verified by Stripe. We reserve the right to cancel and refund an order in the event of an inventory discrepancy or fraud check failure."}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Envíos, Devoluciones y Garantía" : "Shipping, Returns & Warranty"}
            </h2>
            <p>
              {isEs ? "Su compra está sujeta a nuestras políticas de " : "Your purchase is governed by our "}
              <Link href="/policies/shipping" className="text-primary hover:underline">
                {isEs ? "Envíos" : "Shipping Policy"}
              </Link>
              {", "}
              <Link href="/policies/returns" className="text-primary hover:underline">
                {isEs ? "Devoluciones y Reembolsos" : "Returns & Exchanges Policy"}
              </Link>
              {isEs ? " y " : ", and "}
              <Link href="/policies/warranty" className="text-primary hover:underline">
                {isEs ? "Garantía" : "Warranty Policy"}
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Contacto" : "Contact"}
            </h2>
            <p>
              {isEs
                ? `M&G Jewelry — Austin, Texas. Para consultas sobre pedidos o estos términos, escríbanos a ${BrandConfig.CONTACT.supportEmail}.`
                : `M&G Jewelry — Austin, Texas. For questions regarding orders or these terms, contact us at ${BrandConfig.CONTACT.supportEmail}.`}
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}

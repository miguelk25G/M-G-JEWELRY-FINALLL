"use client"

import Link from "next/link"
import { useTranslation } from "@/i18n/locale-context"
import { BrandConfig } from "@/lib/config/brand"

export default function PrivacyPolicyPage() {
  const { locale } = useTranslation()
  const isEs = locale === "es"

  return (
    <div className="min-h-screen py-24 px-4 bg-background">
      <div className="max-w-3xl mx-auto prose prose-neutral dark:prose-invert">
        <h1 className="text-4xl font-serif font-bold mb-8">
          {isEs ? "Política de Privacidad" : "Privacy Policy"}
        </h1>

        <div className="space-y-8 text-muted-foreground">
          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Información que Recopilamos" : "Information We Collect"}
            </h2>
            <p>
              {isEs
                ? "Cuando realiza un pedido, crea una cuenta o se comunica con nuestro servicio White-Glove, recopilamos únicamente la información necesaria para procesar y entregar su compra, incluyendo nombre, correo electrónico, teléfono y dirección de envío."
                : "When you place an order, create an account, or contact our White-Glove concierge, we collect only the information needed to fulfill and support your purchase, including your name, email address, phone number, and shipping address."}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Procesamiento Seguro de Pagos" : "Secure Payment Processing"}
            </h2>
            <p>
              {isEs
                ? "Todos los pagos con tarjeta son procesados de forma segura a través de Stripe Checkout. M&G Jewelry no almacena ni tiene acceso a los números completos de su tarjeta de pago."
                : "All card payments are processed securely through Stripe Checkout. M&G Jewelry never stores or has access to your full payment card details."}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Cookies y Analítica" : "Cookies & Analytics"}
            </h2>
            <p>
              {isEs
                ? "Utilizamos cookies esenciales para mantener su carrito de compras y sesión. Con su consentimiento, utilizamos Google Analytics para comprender el rendimiento de nuestra tienda. Puede actualizar su preferencia en cualquier momento desde «Preferencias de Cookies» en el pie de página."
                : "We use essential cookies to maintain your shopping cart and session. With your consent, we use Google Analytics to understand storefront performance. You may update your analytics preference at any time using Cookie Preferences in the footer."}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Uso y Protección de Datos" : "How We Use Your Information"}
            </h2>
            <p>
              {isEs
                ? "Utilizamos sus datos exclusivamente para confirmar pedidos, coordinar envíos asegurados, calcular impuestos aplicables y brindar soporte al cliente. No vendemos ni alquilamos su información personal a terceros."
                : "We use your information strictly to confirm orders, coordinate insured shipping, calculate applicable taxes, and provide customer support. We do not sell or rent your personal information to third parties."}
            </p>
          </section>

          <section>
            <h2 className="text-xl font-medium text-foreground mb-3">
              {isEs ? "Contacto" : "Contact Us"}
            </h2>
            <p>
              {isEs
                ? `Si tiene preguntas sobre esta política o desea solicitar el acceso o eliminación de sus datos, contáctenos en ${BrandConfig.CONTACT.supportEmail} o visite nuestra `
                : `If you have questions about this policy or wish to request access to or deletion of your data, contact us at ${BrandConfig.CONTACT.supportEmail} or visit our `}
              <Link href="/contact" className="text-primary hover:underline">
                {isEs ? "página de contacto" : "contact page"}
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}

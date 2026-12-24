import { notFound } from "next/navigation";
import { OrdersView } from "@/components/orders/OrdersView";
import { isLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export default async function OrdersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return <OrdersView locale={locale} t={dict.pages.orders} methods={dict.pages.accounts.methods} />;
}

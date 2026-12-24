import { notFound } from "next/navigation";
import { PublicOrderView } from "@/components/public/PublicOrderView";
import { isLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export default async function PublicOrderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <PublicOrderView locale={locale} t={getDictionary(locale).pages.publicOrder} />;
}

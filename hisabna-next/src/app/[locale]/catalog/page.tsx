import { notFound } from "next/navigation";
import { CatalogView } from "@/components/catalog/CatalogView";
import { isLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export default async function CatalogPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <CatalogView locale={locale} t={getDictionary(locale).pages.catalog} />;
}

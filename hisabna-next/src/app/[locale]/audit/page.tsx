import { notFound } from "next/navigation";
import { AuditView } from "@/components/audit/AuditView";
import { isLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export default async function AuditPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <AuditView locale={locale} t={getDictionary(locale).pages.audit} />;
}

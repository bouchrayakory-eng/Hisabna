import { notFound } from "next/navigation";
import { SignInForm } from "@/components/auth/SignInForm";
import { isLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <SignInForm locale={locale} t={getDictionary(locale).auth} />;
}

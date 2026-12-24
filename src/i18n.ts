import type { Lang, PayMethod, Settlement } from './domain/types';
import { formatMRU } from './domain/money';
import { isolateLtr } from './domain/whatsapp';

export const LANGS: readonly { code: Lang; label: string }[] = [
  { code: 'ar', label: 'العربية' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
];
export const dirOf = (l: Lang): 'rtl' | 'ltr' => (l === 'ar' ? 'rtl' : 'ltr');

export interface MsgCtx { shop: string; name: string; amount: number; balance: number; method?: string }
export interface OrderMsgCtx { shop: string; name: string; lines: string[]; total: number; paid: number; balance: number }

export interface Dict {
  tabs: { customers: string; order: string; catalog: string; settings: string };
  owedTotal: string; search: string; addCustomer: string; name: string; phone: string; language: string;
  noCustomers: string; owes: string; settled: string; inFavor: string; balance: string;
  addDebt: string; addPayment: string; amount: string; note: string; method: string; save: string; cancel: string; back: string;
  debtLabel: string; paymentLabel: string; history: string; empty: string;
  methods: Record<PayMethod, string>;
  sendReceipt: string; sendReminder: string; preview: string; previewHint: string; openWhatsApp: string; close: string; to: string;
  addProduct: string; price: string; noProducts: string; remove: string;
  cart: string; customer: string; walkIn: string; total: string; paidNow: string; closeOrder: string; newOrder: string; sendOrder: string; orderClosed: string;
  settlement: Record<Settlement, string>;
  errors: { invalidAmount: string; invalidPhone: string; nameRequired: string; empty: string; customer_required: string; invalid_partial: string; method_required: string; storage: string };
  shopName: string; offlineNote: string;
  msg: {
    receipt: (c: MsgCtx) => string;
    reminder: (c: MsgCtx) => string;
    order: (c: OrderMsgCtx) => string;
  };
}

const m = (n: number): string => `${isolateLtr(formatMRU(n))} MRU`;

const ar: Dict = {
  tabs: { customers: 'الزبائن', order: 'طلب', catalog: 'الكتالوج', settings: 'الإعدادات' },
  owedTotal: 'مجموع الديون', search: 'بحث', addCustomer: 'زبون جديد', name: 'الاسم', phone: 'الهاتف', language: 'لغة الرسائل',
  noCustomers: 'لا يوجد زبائن بعد', owes: 'عليه', settled: 'مسدَّد', inFavor: 'له', balance: 'الرصيد',
  addDebt: 'تسجيل دين', addPayment: 'تسجيل دفعة', amount: 'المبلغ', note: 'ملاحظة', method: 'طريقة الدفع', save: 'حفظ', cancel: 'إلغاء', back: 'رجوع',
  debtLabel: 'دين', paymentLabel: 'دفعة', history: 'السجل', empty: 'فارغ',
  methods: { bankily: 'بنكيلي', masrvi: 'مصرفي', sedad: 'سداد', cash: 'نقداً' },
  sendReceipt: 'إرسال وصل', sendReminder: 'تذكير بالدين', preview: 'معاينة الرسالة', previewHint: 'عدّل النص إن أردت، ثم افتح واتساب وأرسل.', openWhatsApp: 'فتح واتساب', close: 'إغلاق', to: 'إلى',
  addProduct: 'إضافة منتج', price: 'السعر', noProducts: 'لا توجد منتجات', remove: 'حذف',
  cart: 'السلة', customer: 'الزبون', walkIn: 'بدون زبون', total: 'المجموع', paidNow: 'المدفوع الآن', closeOrder: 'إغلاق الطلب', newOrder: 'طلب جديد', sendOrder: 'إرسال الطلب', orderClosed: 'تم تسجيل الطلب',
  settlement: { paid: 'مدفوع', partial: 'جزئي', credit: 'دين' },
  errors: { invalidAmount: 'مبلغ غير صالح', invalidPhone: 'رقم هاتف غير صالح', nameRequired: 'الاسم مطلوب', empty: 'السلة فارغة', customer_required: 'اختر زبوناً للدين أو الدفع الجزئي', invalid_partial: 'المبلغ الجزئي يجب أن يكون أقل من المجموع', method_required: 'اختر طريقة الدفع', storage: 'تعذّر الحفظ على الجهاز' },
  shopName: 'اسم المحل', offlineNote: 'البيانات محفوظة على هذا الجهاز فقط.',
  msg: {
    receipt: (c) => `${c.shop}\nوصل دفعة\nالزبون: ${c.name}\nالمبلغ: ${m(c.amount)}${c.method ? ` (${c.method})` : ''}\nالباقي عليك: ${m(Math.max(c.balance, 0))}\nشكراً.`,
    reminder: (c) => `السلام عليكم ${c.name}،\nتذكير من ${c.shop}: الباقي عليك ${m(c.balance)}.\nشكراً.`,
    order: (c) => `${c.shop}\nطلب ${c.name}\n${c.lines.join('\n')}\nالمجموع: ${m(c.total)}\nالمدفوع: ${m(c.paid)}\nالباقي: ${m(c.balance)}`,
  },
};

const fr: Dict = {
  tabs: { customers: 'Clients', order: 'Commande', catalog: 'Catalogue', settings: 'Réglages' },
  owedTotal: 'Total dû', search: 'Chercher', addCustomer: 'Nouveau client', name: 'Nom', phone: 'Téléphone', language: 'Langue des messages',
  noCustomers: 'Aucun client', owes: 'Doit', settled: 'Soldé', inFavor: 'En sa faveur', balance: 'Solde',
  addDebt: 'Ajouter une dette', addPayment: 'Enregistrer un paiement', amount: 'Montant', note: 'Note', method: 'Moyen de paiement', save: 'Enregistrer', cancel: 'Annuler', back: 'Retour',
  debtLabel: 'Dette', paymentLabel: 'Paiement', history: 'Historique', empty: 'Vide',
  methods: { bankily: 'Bankily', masrvi: 'Masrvi', sedad: 'Sedad', cash: 'Espèces' },
  sendReceipt: 'Envoyer le reçu', sendReminder: 'Rappeler la dette', preview: 'Aperçu du message', previewHint: 'Modifiez le texte si besoin, puis ouvrez WhatsApp et envoyez.', openWhatsApp: 'Ouvrir WhatsApp', close: 'Fermer', to: 'À',
  addProduct: 'Ajouter un produit', price: 'Prix', noProducts: 'Aucun produit', remove: 'Supprimer',
  cart: 'Panier', customer: 'Client', walkIn: 'Sans client', total: 'Total', paidNow: 'Payé maintenant', closeOrder: 'Clôturer', newOrder: 'Nouvelle commande', sendOrder: 'Envoyer la commande', orderClosed: 'Commande enregistrée',
  settlement: { paid: 'Payée', partial: 'Partielle', credit: 'À crédit' },
  errors: { invalidAmount: 'Montant invalide', invalidPhone: 'Numéro invalide', nameRequired: 'Nom requis', empty: 'Panier vide', customer_required: 'Choisissez un client pour un crédit ou un paiement partiel', invalid_partial: 'Le montant partiel doit être inférieur au total', method_required: 'Choisissez un moyen de paiement', storage: "Échec de l'enregistrement sur l'appareil" },
  shopName: 'Nom du commerce', offlineNote: 'Les données restent sur cet appareil uniquement.',
  msg: {
    receipt: (c) => `${c.shop}\nReçu de paiement\nClient : ${c.name}\nMontant : ${m(c.amount)}${c.method ? ` (${c.method})` : ''}\nReste à payer : ${m(Math.max(c.balance, 0))}\nMerci.`,
    reminder: (c) => `Bonjour ${c.name},\nRappel de ${c.shop} : il vous reste ${m(c.balance)} à payer.\nMerci.`,
    order: (c) => `${c.shop}\nCommande de ${c.name}\n${c.lines.join('\n')}\nTotal : ${m(c.total)}\nPayé : ${m(c.paid)}\nReste : ${m(c.balance)}`,
  },
};

const es: Dict = {
  tabs: { customers: 'Clientes', order: 'Pedido', catalog: 'Catálogo', settings: 'Ajustes' },
  owedTotal: 'Total adeudado', search: 'Buscar', addCustomer: 'Nuevo cliente', name: 'Nombre', phone: 'Teléfono', language: 'Idioma de los mensajes',
  noCustomers: 'Aún no hay clientes', owes: 'Debe', settled: 'Saldado', inFavor: 'A favor', balance: 'Saldo',
  addDebt: 'Anotar deuda', addPayment: 'Anotar pago', amount: 'Importe', note: 'Nota', method: 'Método de pago', save: 'Guardar', cancel: 'Cancelar', back: 'Volver',
  debtLabel: 'Deuda', paymentLabel: 'Pago', history: 'Historial', empty: 'Vacío',
  methods: { bankily: 'Bankily', masrvi: 'Masrvi', sedad: 'Sedad', cash: 'Efectivo' },
  sendReceipt: 'Enviar recibo', sendReminder: 'Recordar deuda', preview: 'Vista previa del mensaje', previewHint: 'Edita el texto si quieres, abre WhatsApp y envía.', openWhatsApp: 'Abrir WhatsApp', close: 'Cerrar', to: 'Para',
  addProduct: 'Añadir producto', price: 'Precio', noProducts: 'Sin productos', remove: 'Borrar',
  cart: 'Carrito', customer: 'Cliente', walkIn: 'Sin cliente', total: 'Total', paidNow: 'Pagado ahora', closeOrder: 'Cerrar pedido', newOrder: 'Nuevo pedido', sendOrder: 'Enviar pedido', orderClosed: 'Pedido registrado',
  settlement: { paid: 'Pagado', partial: 'Parcial', credit: 'Fiado' },
  errors: { invalidAmount: 'Importe no válido', invalidPhone: 'Teléfono no válido', nameRequired: 'Falta el nombre', empty: 'Carrito vacío', customer_required: 'Elige un cliente para fiado o pago parcial', invalid_partial: 'El pago parcial debe ser menor que el total', method_required: 'Elige un método de pago', storage: 'No se pudo guardar en el dispositivo' },
  shopName: 'Nombre del comercio', offlineNote: 'Los datos se guardan solo en este dispositivo.',
  msg: {
    receipt: (c) => `${c.shop}\nRecibo de pago\nCliente: ${c.name}\nImporte: ${m(c.amount)}${c.method ? ` (${c.method})` : ''}\nPendiente: ${m(Math.max(c.balance, 0))}\nGracias.`,
    reminder: (c) => `Hola ${c.name},\nRecordatorio de ${c.shop}: te queda pendiente ${m(c.balance)}.\nGracias.`,
    order: (c) => `${c.shop}\nPedido de ${c.name}\n${c.lines.join('\n')}\nTotal: ${m(c.total)}\nPagado: ${m(c.paid)}\nPendiente: ${m(c.balance)}`,
  },
};

export const DICTS: Record<Lang, Dict> = { ar, fr, es };

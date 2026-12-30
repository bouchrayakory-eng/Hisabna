import type { Locale } from "./config";

type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export type ReceiptStrings = {
  title: string;
  date: string;
  type: string;
  customer: string;
  amount: string;
  previousBalance: string;
  newBalance: string;
  method: string;
  reference: string;
  /** Fila "Estado" del recibo (solo cuando el abono está pendiente de verificar). */
  status: string;
  thanks: string;
  copy: string;
  copied: string;
  copyFailed: string;
  openWhatsApp: string;
  close: string;
};

export type ReminderStrings = {
  /** Texto del botón en la ficha del cliente. */
  button: string;
  /** Plantilla con {name}, {amount}, {shop}. */
  message: string;
  /** Plantilla con {phone}; se añade solo si la tienda tiene bankily_phone. */
  bankily: string;
};

export type StoreNoticeStrings = {
  conflictTitle: string;
  conflictBody: string;
  keepLocal: string;
  discard: string;
  discardTitle: string;
  /** Casilla que hay que marcar para habilitar "borrar" (acción de alto impacto). */
  discardAck: string;
  /** Usa {count} = operaciones aún sin sincronizar. */
  discardWarning: string;
  confirmDiscard: string;
  cancel: string;
  discarding: string;
  discardFailed: string;
  noStoreTitle: string;
  noStoreBody: string;
  /** Aclara que mientras no haya tienda los datos viven solo en este dispositivo. */
  noStoreLocalNote: string;
  createStore: string;
  creating: string;
  createFailed: string;
  retry: string;
  /** Texto corto en la barra de estado cuando se eligió mantener en local. */
  localOnly: string;
};

export type ThemeStrings = { title: string; system: string; light: string; dark: string };

/** Indicador compacto de red/sincronización de la cabecera. */
export type SyncIndicatorStrings = {
  synced: string;
  pending: string;
  offline: string;
  /** Descripción accesible/tooltip sin conexión. */
  offlineHint: string;
  syncing: string;
  /** Tras tocar y sincronizar sin pendientes restantes. */
  done: string;
  /** Tras tocar y quedar pendientes (se reintentará solo). */
  failed: string;
  /** Tooltip/aria con pendientes y red: "toca para sincronizar". Usa {count}. */
  tapHint: string;
};

export type ExportStrings = {
  title: string;
  hint: string;
  customers: string;
  payments: string;
  products: string;
  /** Usa {count}: cambios aún sin subir que SÍ van en el archivo (es un respaldo del estado local). */
  pendingNote: string;
  /** Usa {file}. */
  done: string;
  /** Usa {error}. */
  failed: string;
  /** Datos locales de otra tienda (conflicto): no se exporta nada. */
  blocked: string;
  headers: {
    customers: { name: string; phone: string; balance: string; updated: string };
    payments: { date: string; customer: string; phone: string; amount: string; ref: string; status: string; reason: string };
    products: { name: string; price: string; stock: string; status: string; updated: string };
  };
};

export type CatalogStrings = {
  exportData: ExportStrings;
  /** Selector de apariencia (Ajustes). */
  theme: ThemeStrings;
  /** Aviso tras archivar (baja lógica); usa {name}. */
  archived: string;
  undo: string;
  /** Diálogo de confirmación antes de archivar. */
  confirmArchiveTitle: string;
  /** Usa {name}; aclara que el historial de pedidos se conserva. */
  confirmArchiveBody: string;
  confirmArchive: string;
  /** Enlace al historial de eliminados/auditoría. */
  auditLink: string;
  /** Contador junto al enlace; usa {count} = registros de auditoría sin subir. */
  auditPending: string;
  searchPlaceholder: string;
  searchLabel: string;
  /** Filtro Activos / Archivados. */
  filters: { active: string; archived: string };
  archivedBadge: string;
  restore: string;
  edit: string;
  emptyArchived: string;
  noResults: string;
  /** Usa {count}: cambios locales aún sin sincronizar. */
  queuePending: string;
  /** Error exacto de sincronización de productos (se le añade el mensaje del servidor). */
  syncError: string;
  title: string;
  hint: string;
  addTitle: string;
  editTitle: string;
  name: string;
  price: string;
  stock: string;
  stockOptional: string;
  add: string;
  saveChanges: string;
  cancel: string;
  remove: string;
  empty: string;
  outOfStock: string;
  inStock: string;
  shareTitle: string;
  shopName: string;
  shopPhone: string;
  shopPhoneHint: string;
  linkLanguage: string;
  copyLink: string;
  linkCopied: string;
  shareWhatsApp: string;
  shareMessage: string;
  needPhone: string;
  needProducts: string;
  errors: { invalid_name: string; invalid_price: string; invalid_stock: string; not_found: string; generic: string };
};

export type PublicOrderStrings = {
  title: string;
  hint: string;
  invalidLink: string;
  soldOut: string;
  add: string;
  remove: string;
  yourName: string;
  yourPhone: string;
  total: string;
  send: string;
  emptyCart: string;
  needName: string;
  needPhone: string;
  /** Etiquetas del mensaje de WhatsApp. */
  messageTitle: string;
  name: string;
  phone: string;
  /** Plantilla con {phone}; línea de pago, solo si la tienda tiene bankily_phone. */
  bankilyPay: string;
};

export type OrdersStrings = {
  title: string;
  hint: string;
  filters: { all: string; pending: string; partial: string; paid: string };
  empty: string;
  noResults: string;
  credit: string;
  importButton: string;
  /** CTA principal de la vista. */
  newOrder: string;
  newTitle: string;
  newProductsLabel: string;
  /** Catálogo activo vacío: dónde crear productos. */
  newNoProducts: string;
  newCreate: string;
  qtyMore: string;
  qtyLess: string;
  /** Chip de ajuste: algún precio del mensaje difería del catálogo. */
  priceAdjusted: string;
  whatsappAria: string;
  /** Usa {count}: cambios locales aún sin sincronizar. */
  queuePending: string;
  importTitle: string;
  importHint: string;
  importPlaceholder: string;
  importPreview: string;
  importAction: string;
  importInvalid: string;
  importDiffTitle: string;
  importDiffHint: string;
  importPayloadPrice: string;
  importCatalogPrice: string;
  importDiffTotal: string;
  importWarnTitle: string;
  importMissing: string;
  importArchived: string;
  importReviewConfirm: string;
  orderTitle: string;
  customer: string;
  total: string;
  paidAmount: string;
  remaining: string;
  closeOrder: string;
  settlementLabel: string;
  settlement: { paid: string; partial: string; credit: string };
  partialAmount: string;
  method: string;
  reference: string;
  referenceOptional: string;
  creditNote: string;
  paidNote: string;
  confirm: string;
  saving: string;
  closedOn: string;
  close: string;
  errors: {
    empty: string;
    buyer_required: string;
    order_not_found: string;
    already_closed: string;
    customer_required: string;
    invalid_partial: string;
    method_required: string;
    duplicate_payment_ref: string;
    generic: string;
  };
};

export type NewCustomerStrings = {
  /** Botón que abre el alta rápida. */
  open: string;
  title: string;
  name: string;
  phone: string;
  phoneOptional: string;
  notes: string;
  notesOptional: string;
  save: string;
  saving: string;
  cancel: string;
  /** Aviso en vivo; usa {name} = cliente existente con ese teléfono. */
  duplicate: string;
  useExisting: string;
  errors: { name_required: string; phone_invalid: string; phone_duplicate: string; generic: string };
};

export type PaymentsStrings = {
  tabCustomers: string;
  tabPayments: string;
  /** Cabecera: usa {count} = abonos en pending_verification. */
  pendingCount: string;
  pendingNone: string;
  /** Filtros segmentados por estado (etiquetas cortas: caben en 4 columnas). */
  filters: { pending_verification: string; verified: string; rejected: string; all: string };
  searchPlaceholder: string;
  searchLabel: string;
  noResults: string;
  copyRef: string;
  copied: string;
  /** Botón secundario de la tarjeta (el largo "Rechazar pago" sería demasiado ancho). */
  rejectShort: string;
  /** Usan {when} = fecha/hora relativa. */
  verifiedOn: string;
  rejectedOn: string;
  rejectReasonLabel: string;
  reasons: { not_received: string; wrong_amount: string; wrong_ref: string; other: string };
  rejectTitle: string;
  rejectWarning: string;
  confirmReject: string;
  /** Enlace al historial de auditoría desde un pago rechazado. */
  auditTrail: string;
  /** Sin tienda vinculada: la consulta funciona, los cambios no se suben todavía. */
  localOnly: string;
  /** Usa {count}: cambios de pagos aún en la cola local. */
  queuePending: string;
  title: string;
  empty: string;
  /** Aviso bajo el selector de método (pagos digitales): no descuenta hasta verificar. */
  pendingNote: string;
  /** Explicación fija sobre la lista: qué significa "pendiente". */
  listHint: string;
  status: { pending_verification: string; verified: string; rejected: string };
  /** Botón de la lista: abre el modal de confirmación (no verifica por sí solo). */
  verifyPayment: string;
  verifyTitle: string;
  verifyCustomer: string;
  verifyAmount: string;
  verifyRef: string;
  verifyNoRef: string;
  /** Aviso del modal: descuenta deuda y queda como verificado. */
  verifyWarning: string;
  confirmVerification: string;
  editRef: string;
  saveRef: string;
  cancel: string;
  refLabel: string;
  /** Avisos de sincronización mostrados junto al abono (motivo guardado en syncError). */
  syncErrors: { duplicate_payment_ref: string; other: string };
};

export type AuditStrings = {
  title: string;
  hint: string;
  back: string;
  filterLabel: string;
  /** Chips de filtro (plural; "payment" = pagos Bankily). */
  filters: { all: string; product: string; customer: string; order: string; payment: string };
  /** Aviso cuando no hay tienda vinculada / sesión: los registros solo viven en este dispositivo. */
  localOnly: string;
  /** Contador discreto; usa {count}. */
  pending: string;
  /** Etiqueta del autor (id corto del usuario). */
  actor: string;
  entities: { product: string; customer: string; order: string; payment: string };
  actions: { soft_delete: string; delete: string };
  /** Etiquetas de las claves de summary_json; las desconocidas se muestran con su clave. */
  fields: Record<string, string>;
  /** Traducción de valores enumerados (method, outcome). */
  values: Record<string, string>;
  yes: string;
  no: string;
  noSession: string;
  synced: string;
  pendingSync: string;
  empty: string;
};

export type CustomerSyncStrings = { pending: string; failed: string };

export type AccountsStrings = {
  /** Estado de sincronización junto al cliente (se le añade el error exacto si lo hay). */
  customerSync: CustomerSyncStrings;
  newCustomer: NewCustomerStrings;
  payments: PaymentsStrings;
  receipt: ReceiptStrings;
  reminder: ReminderStrings;
  title: string;
  hint: string;
  totalReceivable: string;
  searchPlaceholder: string;
  empty: string;
  noResults: string;
  addMovement: string;
  sheetTitle: string;
  close: string;
  debt: string;
  payment: string;
  kind: string;
  customer: string;
  pickCustomer: string;
  changeCustomer: string;
  amount: string;
  amountHint: string;
  backspace: string;
  method: string;
  methods: { bankily: string; masrvi: string; sedad: string; cash: string };
  reference: string;
  referenceOptional: string;
  save: string;
  saving: string;
  saved: string;
  errors: {
    invalid_amount: string;
    customer_not_found: string;
    method_required: string;
    duplicate_payment_ref: string;
    reference_required: string;
    entry_not_found: string;
    invalid_transition: string;
    generic: string;
  };
};

export type Dictionary = {
  appName: string;
  nav: { accounts: string; orders: string; catalog: string; label: string };
  status: { online: string; offline: string; syncing: string; pending: Plural; conflicts: Plural; syncNow: string; install: string; pullError: string; indicator: SyncIndicatorStrings };
  language: { label: string };
  storeNotice: StoreNoticeStrings;
  auth: {
    title: string;
    signIn: string;
    signOut: string;
    signOutTitle: string;
    /** Usa {count}: cambios locales aún sin subir. */
    signOutPending: string;
    signOutCancel: string;
    signOutFailed: string;
    /** Botón de confirmación cuando hay cambios sin subir: se borrarán de este dispositivo. */
    signOutDiscard: string;
    /** Pantalla protegida sin sesión: los datos de la cuenta anterior no se muestran. */
    lockedTitle: string;
    lockedBody: string;
    email: string;
    password: string;
    submitting: string;
    invalid: string;
    generic: string;
    signedInAs: string;
    unconfigured: string;
    localNote: string;
  };
  pages: {
    accounts: AccountsStrings;
    orders: OrdersStrings;
    catalog: CatalogStrings;
    audit: AuditStrings;
    publicOrder: PublicOrderStrings;
  };
};

const es: Dictionary = {
  appName: "Hisabna",
  nav: { accounts: "Cuentas", orders: "Pedidos", catalog: "Catálogo", label: "Navegación principal" },
  status: {
    online: "En línea",
    offline: "Offline",
    syncing: "Sincronizando",
    pending: { one: "{count} pendiente", other: "{count} pendientes" },
    conflicts: { one: "{count} por revisar", other: "{count} por revisar" },
    syncNow: "Sincronizar",
    install: "Instalar",
    pullError: "No se pudieron descargar los datos de la tienda: {error}",
    indicator: {
      synced: "Sincronizado",
      pending: "Pendientes",
      offline: "Sin conexión",
      offlineHint: "Sin conexión: los cambios se guardan en la cola local de este dispositivo.",
      syncing: "Sincronizando…",
      done: "Sincronizado",
      failed: "Quedan pendientes",
      tapHint: "{count} cambios sin subir. Toca para sincronizar ahora.",
    },
  },
  language: { label: "Idioma" },
  storeNotice: {
    conflictTitle: "Estos datos son de otra tienda",
    conflictBody:
      "Los clientes, pedidos y saldos guardados en este dispositivo pertenecen a otra tienda distinta de la de tu cuenta. Por seguridad no se sincronizan.",
    keepLocal: "Mantener en local sin sincronizar",
    discard: "Descartar datos locales y usar esta tienda",
    discardTitle: "¿Borrar los datos de este dispositivo?",
    discardAck: "Entiendo que se borrarán estos datos y no se pueden recuperar.",
    discardWarning: "Se borrarán clientes, pedidos, saldos y {count} operaciones sin sincronizar. Esta acción no se puede deshacer.",
    confirmDiscard: "Sí, borrar y usar esta tienda",
    cancel: "Cancelar",
    discarding: "Borrando…",
    discardFailed: "No se pudieron borrar los datos. Inténtalo de nuevo.",
    noStoreTitle: "Tu cuenta aún no tiene una tienda",
    noStoreBody:
      "Has iniciado sesión, pero no hay ninguna tienda asociada a tu cuenta, así que no se sincroniza. Los datos se guardan solo en este dispositivo.",
    noStoreLocalNote: "Mientras tanto, todo lo que registres se guarda solo en este dispositivo y no se copia al servidor.",
    createStore: "Crear mi tienda",
    creating: "Creando…",
    createFailed: "No se pudo crear la tienda (¿sin conexión?). No se reintentará sola: pulsa de nuevo cuando quieras.",
    retry: "Reintentar",
    localOnly: "Solo local",
  },
  auth: {
    title: "Cuenta",
    signIn: "Iniciar sesión",
    signOut: "Cerrar sesión",
    signOutTitle: "¿Cerrar sesión?",
    signOutPending: "Tienes {count} cambios que aún no se han subido al servidor. Si cierras sesión ahora se borrarán de este dispositivo y se perderán. Conéctate y sincroniza antes, o descártalos.",
    signOutCancel: "Cancelar",
    signOutFailed: "No se pudo cerrar la sesión. Inténtalo de nuevo.",
    signOutDiscard: "Cerrar sesión y descartar",
    lockedTitle: "Sesión cerrada",
    lockedBody: "Inicia sesión para ver los datos de tu tienda. No se muestran datos sin una sesión activa.",
    email: "Correo",
    password: "Contraseña",
    submitting: "Entrando…",
    invalid: "Correo o contraseña incorrectos.",
    generic: "No se pudo iniciar sesión. Revisa la conexión.",
    signedInAs: "Sesión iniciada como",
    unconfigured: "La sincronización no está configurada en esta instalación.",
    localNote: "Sin sesión, los datos se guardan solo en este dispositivo.",
  },
  pages: {
    accounts: {
      customerSync: { pending: "Pendiente de sincronizar", failed: "Error de sincronización" },
      newCustomer: {
        open: "Nuevo cliente",
        title: "Nuevo cliente",
        name: "Nombre",
        phone: "Teléfono",
        phoneOptional: "Teléfono (opcional)",
        notes: "Notas",
        notesOptional: "Notas (opcional)",
        save: "Guardar cliente",
        saving: "Guardando…",
        cancel: "Cancelar",
        duplicate: "Ya existe un cliente con este teléfono: {name}.",
        useExisting: "Usar este cliente",
        errors: {
          name_required: "Escribe el nombre.",
          phone_invalid: "Teléfono no válido. Usa 8 dígitos o el formato internacional.",
          phone_duplicate: "Ya existe un cliente con este teléfono.",
          generic: "No se pudo guardar. Inténtalo de nuevo.",
        },
      },
      payments: {
        tabCustomers: "Clientes",
        tabPayments: "Pagos",
        title: "Pagos digitales",
        empty: "Aún no hay pagos digitales.",
        pendingNote: "Quedará pendiente de verificar: no descuenta la deuda hasta que lo confirmes.",
        listHint: "Comprueba cada pago en tu app (Bankily…). Solo los verificados descuentan la deuda.",
        status: { pending_verification: "Pendiente de verificar", verified: "Verificado", rejected: "Rechazado" },
        verifyPayment: "Verificar pago",
        verifyTitle: "Verificar pago Bankily",
        verifyCustomer: "Cliente",
        verifyAmount: "Importe",
        verifyRef: "Referencia",
        verifyNoRef: "Sin referencia",
        verifyWarning: "Al confirmar, el importe se descontará de la deuda del cliente y el pago quedará marcado como verificado. Antes, comprueba en tu app Bankily que el dinero ha llegado.",
        confirmVerification: "Confirmar verificación",
        pendingCount: "{count} pendientes de verificar",
        pendingNone: "Nada pendiente de verificar",
        filters: { pending_verification: "Pendientes", verified: "Verificados", rejected: "Rechazados", all: "Todos" },
        searchPlaceholder: "Referencia, cliente o teléfono",
        searchLabel: "Buscar pagos",
        noResults: "Ningún pago coincide.",
        copyRef: "Copiar referencia",
        copied: "Copiada",
        rejectShort: "Rechazar",
        verifiedOn: "Verificado {when}",
        rejectedOn: "Rechazado {when}",
        rejectReasonLabel: "Motivo del rechazo",
        reasons: { not_received: "El dinero no llegó", wrong_amount: "Importe incorrecto", wrong_ref: "Referencia no coincide", other: "Otro motivo" },
        rejectTitle: "Rechazar pago",
        rejectWarning: "El pago quedará rechazado y no descontará deuda. No se puede deshacer.",
        confirmReject: "Confirmar rechazo",
        auditTrail: "Ver en el historial",
        localOnly: "Sin tienda vinculada: puedes consultar y verificar, pero los cambios solo se guardan en este dispositivo por ahora.",
        queuePending: "{count} cambios de pagos sin sincronizar",
        editRef: "Corregir nº",
        saveRef: "Guardar",
        cancel: "Cancelar",
        refLabel: "N.º de transacción",
        syncErrors: {
          duplicate_payment_ref: "Este número de transacción ya existe en otro pago de la tienda. Revisa el recibo antes de volver a intentarlo.",
          other: "El servidor no aceptó este cambio. Revísalo.",
        },
      },
      receipt: { title: "Recibo", date: "Fecha", type: "Tipo", customer: "Cliente", amount: "Importe", previousBalance: "Saldo anterior", newBalance: "Saldo nuevo", method: "Método", reference: "Referencia", status: "Estado", thanks: "Gracias", copy: "Copiar texto", copied: "Copiado", copyFailed: "No se pudo copiar", openWhatsApp: "Abrir WhatsApp", close: "Cerrar" },
      reminder: {
        button: "Recordar por WhatsApp",
        message: "Hola {name}, te recordamos que tienes un saldo pendiente de {amount} en {shop}.",
        bankily: "Puedes pagar por Bankily al {phone}.",
      },
      title: "Cuentas",
      hint: "Deudas y abonos por cliente.",
      totalReceivable: "Total por cobrar",
      searchPlaceholder: "Buscar por nombre o teléfono",
      empty: "Aún no hay clientes.",
      noResults: "Sin resultados.",
      addMovement: "Movimiento",
      sheetTitle: "Nuevo movimiento",
      close: "Cerrar",
      debt: "Deuda",
      payment: "Abono",
      kind: "Tipo de movimiento",
      customer: "Cliente",
      pickCustomer: "Elegir cliente",
      changeCustomer: "Cambiar",
      amount: "Importe (MRU)",
      amountHint: "0",
      backspace: "Borrar",
      method: "Método de pago",
      methods: { bankily: "Bankily", masrvi: "Masrvi", sedad: "Sedad", cash: "Efectivo" },
      reference: "Referencia",
      referenceOptional: "Referencia (opcional)",
      save: "Guardar",
      saving: "Guardando…",
      saved: "Guardado en este dispositivo",
      errors: {
        invalid_amount: "Introduce un importe válido.",
        customer_not_found: "Elige un cliente.",
        method_required: "Elige un método de pago.",
        duplicate_payment_ref: "Este número de transacción ya está registrado.",
        reference_required: "Escribe el número de transacción.",
        entry_not_found: "No se encontró el pago.",
        invalid_transition: "Este pago ya no está pendiente de verificar.",
        generic: "No se pudo guardar. Inténtalo de nuevo.",
      },
    },
    orders: {
      title: "Pedidos",
      hint: "Pedidos en curso y entregados.",
      filters: { all: "Todos", pending: "Pendiente", partial: "Parcial", paid: "Pagado" },
      empty: "Aún no hay pedidos. Importa uno desde WhatsApp.",
      noResults: "Sin pedidos en este filtro.",
      credit: "Fiado",
      importButton: "Importar de WhatsApp",
    newOrder: "Nuevo pedido",
    newTitle: "Nuevo pedido",
    newProductsLabel: "Productos",
    newNoProducts: "No hay productos activos. Añádelos en Catálogo.",
    newCreate: "Crear pedido",
    qtyMore: "Una más",
    qtyLess: "Una menos",
    priceAdjusted: "Precio ajustado",
    whatsappAria: "Abrir WhatsApp con {name}",
    queuePending: "{count} cambios sin sincronizar",
      importTitle: "Importar pedido",
      importHint: "Pega el mensaje que te envió el cliente.",
      importPlaceholder: "Pega aquí el mensaje…",
      importPreview: "Vista previa",
      importAction: "Registrar pedido",
      importInvalid: "No se reconoce el pedido. Pega el mensaje completo, incluida la última línea.",
      importDiffTitle: "Precios distintos a tu catálogo",
      importDiffHint: "Se registra con el precio de tu catálogo, no con el del mensaje.",
      importPayloadPrice: "Mensaje",
      importCatalogPrice: "Catálogo",
      importDiffTotal: "Diferencia total",
      importWarnTitle: "Revisa antes de registrar",
      importMissing: "No está en tu catálogo: precio sin verificar",
      importArchived: "Producto archivado o inactivo",
      importReviewConfirm: "He revisado estas advertencias",
      orderTitle: "Pedido",
      customer: "Cliente",
      total: "Total",
      paidAmount: "Cobrado",
      remaining: "Pendiente",
      closeOrder: "Cerrar pedido",
      settlementLabel: "Forma de cierre",
      settlement: { paid: "Pagado", partial: "Parcial", credit: "Fiado" },
      partialAmount: "Cobrado ahora (MRU)",
      method: "Método de pago",
      reference: "Referencia",
      referenceOptional: "Referencia (opcional)",
      creditNote: "Se creará una deuda de {amount} vinculada al pedido.",
      paidNote: "No cambia el saldo del cliente.",
      confirm: "Confirmar cierre",
      saving: "Guardando…",
      closedOn: "Cerrado",
      close: "Cerrar",
      errors: {
        empty: "El pedido está vacío.",
        buyer_required: "Faltan el nombre o un teléfono válido.",
        order_not_found: "El pedido no existe.",
        already_closed: "Este pedido ya está cerrado.",
        customer_required: "El pedido no tiene cliente.",
        invalid_partial: "El importe debe ser mayor que 0 y menor que el total.",
        method_required: "Elige un método de pago.",
        duplicate_payment_ref: "Este número de transacción ya está registrado.",
        generic: "No se pudo guardar. Inténtalo de nuevo.",
      },
    },
    catalog: {
      exportData: {
        title: "Exportar datos (CSV)",
        hint: "Descarga un respaldo que se abre en Excel. Solo incluye los datos de esta tienda.",
        customers: "Clientes y saldos",
        payments: "Pagos Bankily",
        products: "Productos",
        pendingNote: "{count} cambios aún sin subir: el archivo los incluye (es el estado de este dispositivo).",
        done: "Descargado: {file}",
        failed: "No se pudo exportar: {error}",
        blocked: "Los datos de este dispositivo son de otra tienda: resuelve el aviso de tienda antes de exportar.",
        headers: {
          customers: { name: "Nombre", phone: "Teléfono", balance: "Saldo (MRU)", updated: "Actualizado" },
          payments: { date: "Fecha", customer: "Cliente", phone: "Teléfono", amount: "Importe (MRU)", ref: "payment_ref", status: "Estado", reason: "Motivo de rechazo" },
          products: { name: "Nombre", price: "Precio (MRU)", stock: "Stock", status: "Estado", updated: "Actualizado" },
        },
      },
      theme: { title: "Apariencia", system: "Sistema", light: "Claro", dark: "Oscuro" },
      title: "Catálogo",
      hint: "Productos y precios.",
      addTitle: "Nuevo producto",
      editTitle: "Editar producto",
      name: "Nombre",
      price: "Precio (MRU)",
      stock: "Stock",
      stockOptional: "Stock (opcional)",
      add: "Añadir",
      saveChanges: "Guardar cambios",
      cancel: "Cancelar",
      archived: "«{name}» archivado",
      undo: "Deshacer",
      confirmArchiveTitle: "¿Archivar producto?",
      confirmArchiveBody: "«{name}» dejará de aparecer en el catálogo y en el enlace de pedido. Los pedidos anteriores no cambian y puedes deshacerlo unos segundos.",
      confirmArchive: "Archivar",
      auditLink: "Historial de eliminados",
      auditPending: "{count} sin subir",
      searchPlaceholder: "Buscar producto",
      searchLabel: "Buscar en el catálogo",
      filters: { active: "Activos", archived: "Archivados" },
      archivedBadge: "Archivado",
      restore: "Restaurar",
      edit: "Editar",
      emptyArchived: "No hay productos archivados.",
      noResults: "Ningún producto coincide.",
      queuePending: "{count} cambios sin sincronizar",
      syncError: "Error al sincronizar productos",
      remove: "Quitar",
      empty: "Aún no hay productos.",
      outOfStock: "Agotado",
      inStock: "Stock: {count}",
      shareTitle: "Enlace de pedido",
      shopName: "Nombre del comercio",
      shopPhone: "WhatsApp del comercio",
      shopPhoneHint: "Aquí llegarán los pedidos",
      linkLanguage: "Idioma del enlace",
      copyLink: "Copiar enlace",
      linkCopied: "Enlace copiado",
      shareWhatsApp: "Compartir por WhatsApp",
      shareMessage: "Haz tu pedido aquí:",
      needPhone: "Indica el WhatsApp del comercio para generar el enlace.",
      needProducts: "Añade al menos un producto con stock.",
      errors: {
        invalid_name: "Escribe un nombre.",
        invalid_price: "El precio debe ser un número mayor que 0.",
        invalid_stock: "El stock debe ser un número entero (o déjalo vacío).",
        not_found: "El producto ya no existe.",
        generic: "No se pudo guardar. Inténtalo de nuevo.",
      },
    },
    audit: {
      title: "Historial de eliminados",
      hint: "Registro de lo archivado o borrado en este dispositivo. Solo lectura.",
      back: "‹ Catálogo",
      filterLabel: "Filtrar por tipo",
filters: { all: "Todos", product: "Productos", customer: "Clientes", order: "Pedidos", payment: "Pagos Bankily" },
      localOnly: "Sin tienda vinculada: estos registros solo se guardan en este dispositivo y se subirán cuando inicies sesión con tu tienda.",
      pending: "{count} pendientes de subir",
      actor: "Usuario",
      entities: { product: "Producto", customer: "Cliente", order: "Pedido", payment: "Pago" },
      actions: { soft_delete: "Archivado", delete: "Eliminado" },
      fields: { reason: "Motivo", name: "Nombre", price: "Precio", stock: "Stock", customer: "Cliente", amount: "Importe", method: "Método", payment_ref: "Referencia", phone: "Teléfono", outcome: "Resultado" },
      values: { not_received: "El dinero no llegó", wrong_amount: "Importe incorrecto", wrong_ref: "Referencia no coincide", other: "Otro motivo", bankily: "Bankily", masrvi: "Masrvi", sedad: "Sedad", cash: "Efectivo", rejected: "Rechazado" },
      yes: "Sí",
      no: "No",
      noSession: "Sin sesión",
      synced: "Guardado en la nube",
      pendingSync: "Pendiente de subir",
      empty: "No hay registros.",
    },
    publicOrder: {
      title: "Haz tu pedido",
      hint: "Elige las cantidades y envía el pedido por WhatsApp.",
      invalidLink: "Este enlace de pedido no es válido.",
      soldOut: "Agotado",
      add: "Añadir uno",
      remove: "Quitar uno",
      yourName: "Tu nombre",
      yourPhone: "Tu teléfono",
      total: "Total",
      send: "Enviar por WhatsApp",
      emptyCart: "Elige al menos un producto.",
      needName: "Escribe tu nombre.",
      needPhone: "Escribe un teléfono válido.",
      messageTitle: "Pedido",
      name: "Nombre",
      phone: "Teléfono",
      bankilyPay: "Pago Bankily: {phone}",
    },
  },
};

const fr: Dictionary = {
  appName: "Hisabna",
  nav: { accounts: "Comptes", orders: "Commandes", catalog: "Catalogue", label: "Navigation principale" },
  status: {
    online: "En ligne",
    offline: "Hors ligne",
    syncing: "Synchronisation",
    pending: { one: "{count} en attente", other: "{count} en attente" },
    conflicts: { one: "{count} à vérifier", other: "{count} à vérifier" },
    syncNow: "Synchroniser",
    install: "Installer",
    pullError: "Impossible de télécharger les données de la boutique : {error}",
    indicator: {
      synced: "Synchronisé",
      pending: "En attente",
      offline: "Hors ligne",
      offlineHint: "Hors ligne : les modifications sont enregistrées dans la file locale de cet appareil.",
      syncing: "Synchronisation…",
      done: "Synchronisé",
      failed: "Encore en attente",
      tapHint: "{count} modifications non envoyées. Touchez pour synchroniser maintenant.",
    },
  },
  language: { label: "Langue" },
  storeNotice: {
    conflictTitle: "Ces données appartiennent à une autre boutique",
    conflictBody:
      "Les clients, commandes et soldes enregistrés sur cet appareil appartiennent à une autre boutique que celle de votre compte. Par sécurité, ils ne sont pas synchronisés.",
    keepLocal: "Garder en local sans synchroniser",
    discard: "Supprimer les données locales et utiliser cette boutique",
    discardTitle: "Supprimer les données de cet appareil ?",
    discardAck: "Je comprends que ces données seront supprimées et irrécupérables.",
    discardWarning: "Les clients, commandes, soldes et {count} opérations non synchronisées seront supprimés. Cette action est irréversible.",
    confirmDiscard: "Oui, supprimer et utiliser cette boutique",
    cancel: "Annuler",
    discarding: "Suppression…",
    discardFailed: "Impossible de supprimer les données. Réessayez.",
    noStoreTitle: "Votre compte n'a pas encore de boutique",
    noStoreBody:
      "Vous êtes connecté, mais aucune boutique n'est associée à votre compte : rien n'est synchronisé. Les données restent uniquement sur cet appareil.",
    noStoreLocalNote: "En attendant, tout ce que vous enregistrez reste uniquement sur cet appareil et n'est pas copié sur le serveur.",
    createStore: "Créer ma boutique",
    creating: "Création…",
    createFailed: "Impossible de créer la boutique (hors ligne ?). Aucune nouvelle tentative automatique : appuyez à nouveau quand vous voulez.",
    retry: "Réessayer",
    localOnly: "Local uniquement",
  },
  auth: {
    title: "Compte",
    signIn: "Se connecter",
    signOut: "Déconnexion",
    signOutTitle: "Se déconnecter ?",
    signOutPending: "{count} modifications n'ont pas encore été envoyées au serveur. Si vous vous déconnectez maintenant, elles seront supprimées de cet appareil et perdues. Connectez-vous et synchronisez d'abord, ou abandonnez-les.",
    signOutCancel: "Annuler",
    signOutFailed: "Impossible de se déconnecter. Réessayez.",
    signOutDiscard: "Se déconnecter et abandonner",
    lockedTitle: "Session fermée",
    lockedBody: "Connectez-vous pour voir les données de votre boutique. Aucune donnée n'est affichée sans session active.",
    email: "E-mail",
    password: "Mot de passe",
    submitting: "Connexion…",
    invalid: "E-mail ou mot de passe incorrect.",
    generic: "Connexion impossible. Vérifiez le réseau.",
    signedInAs: "Connecté en tant que",
    unconfigured: "La synchronisation n'est pas configurée sur cette installation.",
    localNote: "Sans session, les données restent uniquement sur cet appareil.",
  },
  pages: {
    accounts: {
      customerSync: { pending: "En attente de synchronisation", failed: "Erreur de synchronisation" },
      newCustomer: {
        open: "Nouveau client",
        title: "Nouveau client",
        name: "Nom",
        phone: "Téléphone",
        phoneOptional: "Téléphone (facultatif)",
        notes: "Notes",
        notesOptional: "Notes (facultatif)",
        save: "Enregistrer le client",
        saving: "Enregistrement…",
        cancel: "Annuler",
        duplicate: "Un client avec ce téléphone existe déjà : {name}.",
        useExisting: "Utiliser ce client",
        errors: {
          name_required: "Saisissez le nom.",
          phone_invalid: "Téléphone invalide. Utilisez 8 chiffres ou le format international.",
          phone_duplicate: "Un client avec ce téléphone existe déjà.",
          generic: "Échec de l'enregistrement. Réessayez.",
        },
      },
      payments: {
        tabCustomers: "Clients",
        tabPayments: "Paiements",
        title: "Paiements numériques",
        empty: "Aucun paiement numérique pour l'instant.",
        pendingNote: "Il restera en attente de vérification : la dette n'est pas réduite tant que vous ne le confirmez pas.",
        listHint: "Vérifiez chaque paiement dans votre appli (Bankily…). Seuls les paiements vérifiés réduisent la dette.",
        status: { pending_verification: "En attente de vérification", verified: "Vérifié", rejected: "Rejeté" },
        verifyPayment: "Vérifier le paiement",
        verifyTitle: "Vérifier le paiement Bankily",
        verifyCustomer: "Client",
        verifyAmount: "Montant",
        verifyRef: "Référence",
        verifyNoRef: "Sans référence",
        verifyWarning: "En confirmant, le montant sera déduit de la dette du client et le paiement sera marqué comme vérifié. Vérifiez d'abord dans votre app Bankily que l'argent est bien arrivé.",
        confirmVerification: "Confirmer la vérification",
        pendingCount: "{count} à vérifier",
        pendingNone: "Rien à vérifier",
        filters: { pending_verification: "En attente", verified: "Vérifiés", rejected: "Rejetés", all: "Tous" },
        searchPlaceholder: "Référence, client ou téléphone",
        searchLabel: "Rechercher des paiements",
        noResults: "Aucun paiement ne correspond.",
        copyRef: "Copier la référence",
        copied: "Copiée",
        rejectShort: "Rejeter",
        verifiedOn: "Vérifié {when}",
        rejectedOn: "Rejeté {when}",
        rejectReasonLabel: "Motif du rejet",
        reasons: { not_received: "L'argent n'est pas arrivé", wrong_amount: "Montant incorrect", wrong_ref: "Référence différente", other: "Autre motif" },
        rejectTitle: "Rejeter le paiement",
        rejectWarning: "Le paiement sera rejeté et ne déduira aucune dette. Irréversible.",
        confirmReject: "Confirmer le rejet",
        auditTrail: "Voir dans l'historique",
        localOnly: "Aucune boutique liée : vous pouvez consulter et vérifier, mais les changements restent pour l'instant sur cet appareil.",
        queuePending: "{count} modifications de paiements non synchronisées",
        editRef: "Corriger le n°",
        saveRef: "Enregistrer",
        cancel: "Annuler",
        refLabel: "N° de transaction",
        syncErrors: {
          duplicate_payment_ref: "Ce numéro de transaction existe déjà pour un autre paiement de la boutique. Vérifiez le reçu avant de réessayer.",
          other: "Le serveur n'a pas accepté ce changement. Vérifiez-le.",
        },
      },
      receipt: { title: "Reçu", date: "Date", type: "Type", customer: "Client", amount: "Montant", previousBalance: "Ancien solde", newBalance: "Nouveau solde", method: "Mode", reference: "Référence", status: "Statut", thanks: "Merci", copy: "Copier le texte", copied: "Copié", copyFailed: "Copie impossible", openWhatsApp: "Ouvrir WhatsApp", close: "Fermer" },
      reminder: {
        button: "Rappeler par WhatsApp",
        message: "Bonjour {name}, nous vous rappelons que vous avez un solde impayé de {amount} chez {shop}.",
        bankily: "Vous pouvez payer par Bankily au {phone}.",
      },
      title: "Comptes",
      hint: "Dettes et paiements par client.",
      totalReceivable: "Total à encaisser",
      searchPlaceholder: "Rechercher par nom ou téléphone",
      empty: "Aucun client pour l'instant.",
      noResults: "Aucun résultat.",
      addMovement: "Mouvement",
      sheetTitle: "Nouveau mouvement",
      close: "Fermer",
      debt: "Dette",
      payment: "Paiement",
      kind: "Type de mouvement",
      customer: "Client",
      pickCustomer: "Choisir un client",
      changeCustomer: "Changer",
      amount: "Montant (MRU)",
      amountHint: "0",
      backspace: "Effacer",
      method: "Mode de paiement",
      methods: { bankily: "Bankily", masrvi: "Masrvi", sedad: "Sedad", cash: "Espèces" },
      reference: "Référence",
      referenceOptional: "Référence (facultatif)",
      save: "Enregistrer",
      saving: "Enregistrement…",
      saved: "Enregistré sur cet appareil",
      errors: {
        invalid_amount: "Saisissez un montant valide.",
        customer_not_found: "Choisissez un client.",
        method_required: "Choisissez un mode de paiement.",
        duplicate_payment_ref: "Ce numéro de transaction est déjà enregistré.",
        reference_required: "Saisissez le numéro de transaction.",
        entry_not_found: "Paiement introuvable.",
        invalid_transition: "Ce paiement n'est plus en attente de vérification.",
        generic: "Échec de l'enregistrement. Réessayez.",
      },
    },
    orders: {
      title: "Commandes",
      hint: "Commandes en cours et livrées.",
      filters: { all: "Toutes", pending: "En attente", partial: "Partiel", paid: "Payé" },
      empty: "Aucune commande. Importez-en une depuis WhatsApp.",
      noResults: "Aucune commande pour ce filtre.",
      credit: "À crédit",
      importButton: "Importer de WhatsApp",
    newOrder: "Nouvelle commande",
    newTitle: "Nouvelle commande",
    newProductsLabel: "Produits",
    newNoProducts: "Aucun produit actif. Ajoutez-en dans Catalogue.",
    newCreate: "Créer la commande",
    qtyMore: "Une de plus",
    qtyLess: "Une de moins",
    priceAdjusted: "Prix ajusté",
    whatsappAria: "Ouvrir WhatsApp avec {name}",
    queuePending: "{count} modifications non synchronisées",
      importTitle: "Importer une commande",
      importHint: "Collez le message envoyé par le client.",
      importPlaceholder: "Collez le message ici…",
      importPreview: "Aperçu",
      importAction: "Enregistrer la commande",
      importInvalid: "Commande non reconnue. Collez le message complet, y compris la dernière ligne.",
      importDiffTitle: "Prix différents de votre catalogue",
      importDiffHint: "La commande est enregistrée au prix de votre catalogue, pas à celui du message.",
      importPayloadPrice: "Message",
      importCatalogPrice: "Catalogue",
      importDiffTotal: "Écart total",
      importWarnTitle: "À vérifier avant d'enregistrer",
      importMissing: "Absent de votre catalogue : prix non vérifié",
      importArchived: "Produit archivé ou inactif",
      importReviewConfirm: "J'ai vérifié ces avertissements",
      orderTitle: "Commande",
      customer: "Client",
      total: "Total",
      paidAmount: "Encaissé",
      remaining: "Reste",
      closeOrder: "Clôturer la commande",
      settlementLabel: "Mode de clôture",
      settlement: { paid: "Payé", partial: "Partiel", credit: "À crédit" },
      partialAmount: "Encaissé maintenant (MRU)",
      method: "Mode de paiement",
      reference: "Référence",
      referenceOptional: "Référence (facultatif)",
      creditNote: "Une dette de {amount} liée à la commande sera créée.",
      paidNote: "Le solde du client ne change pas.",
      confirm: "Confirmer la clôture",
      saving: "Enregistrement…",
      closedOn: "Clôturée",
      close: "Fermer",
      errors: {
        empty: "La commande est vide.",
        buyer_required: "Nom ou téléphone valide manquant.",
        order_not_found: "La commande n'existe pas.",
        already_closed: "Cette commande est déjà clôturée.",
        customer_required: "La commande n'a pas de client.",
        invalid_partial: "Le montant doit être supérieur à 0 et inférieur au total.",
        method_required: "Choisissez un mode de paiement.",
        duplicate_payment_ref: "Ce numéro de transaction est déjà enregistré.",
        generic: "Échec de l'enregistrement. Réessayez.",
      },
    },
    catalog: {
      exportData: {
        title: "Exporter les données (CSV)",
        hint: "Télécharge une sauvegarde qui s'ouvre dans Excel. Uniquement les données de cette boutique.",
        customers: "Clients et soldes",
        payments: "Paiements Bankily",
        products: "Produits",
        pendingNote: "{count} modifications pas encore envoyées : le fichier les inclut (état de cet appareil).",
        done: "Téléchargé : {file}",
        failed: "Export impossible : {error}",
        blocked: "Les données de cet appareil appartiennent à une autre boutique : résolvez l'avis de boutique avant d'exporter.",
        headers: {
          customers: { name: "Nom", phone: "Téléphone", balance: "Solde (MRU)", updated: "Mis à jour" },
          payments: { date: "Date", customer: "Client", phone: "Téléphone", amount: "Montant (MRU)", ref: "payment_ref", status: "Statut", reason: "Motif de rejet" },
          products: { name: "Nom", price: "Prix (MRU)", stock: "Stock", status: "Statut", updated: "Mis à jour" },
        },
      },
      theme: { title: "Apparence", system: "Système", light: "Clair", dark: "Sombre" },
      title: "Catalogue",
      hint: "Produits et prix.",
      addTitle: "Nouveau produit",
      editTitle: "Modifier le produit",
      name: "Nom",
      price: "Prix (MRU)",
      stock: "Stock",
      stockOptional: "Stock (facultatif)",
      add: "Ajouter",
      saveChanges: "Enregistrer",
      cancel: "Annuler",
      archived: "« {name} » archivé",
      undo: "Annuler",
      confirmArchiveTitle: "Archiver le produit ?",
      confirmArchiveBody: "« {name} » n'apparaîtra plus dans le catalogue ni dans le lien de commande. Les commandes passées ne changent pas et vous pouvez annuler quelques secondes.",
      confirmArchive: "Archiver",
      auditLink: "Historique des suppressions",
      auditPending: "{count} non envoyés",
      searchPlaceholder: "Rechercher un produit",
      searchLabel: "Rechercher dans le catalogue",
      filters: { active: "Actifs", archived: "Archivés" },
      archivedBadge: "Archivé",
      restore: "Restaurer",
      edit: "Modifier",
      emptyArchived: "Aucun produit archivé.",
      noResults: "Aucun produit ne correspond.",
      queuePending: "{count} modifications non synchronisées",
      syncError: "Erreur de synchronisation des produits",
      remove: "Retirer",
      empty: "Aucun produit pour l'instant.",
      outOfStock: "Épuisé",
      inStock: "Stock : {count}",
      shareTitle: "Lien de commande",
      shopName: "Nom du commerce",
      shopPhone: "WhatsApp du commerce",
      shopPhoneHint: "Les commandes arriveront ici",
      linkLanguage: "Langue du lien",
      copyLink: "Copier le lien",
      linkCopied: "Lien copié",
      shareWhatsApp: "Partager par WhatsApp",
      shareMessage: "Passez votre commande ici :",
      needPhone: "Indiquez le WhatsApp du commerce pour générer le lien.",
      needProducts: "Ajoutez au moins un produit en stock.",
      errors: {
        invalid_name: "Saisissez un nom.",
        invalid_price: "Le prix doit être un nombre supérieur à 0.",
        invalid_stock: "Le stock doit être un entier (ou laissez vide).",
        not_found: "Ce produit n'existe plus.",
        generic: "Échec de l'enregistrement. Réessayez.",
      },
    },
    audit: {
      title: "Historique des suppressions",
      hint: "Journal de ce qui a été archivé ou supprimé sur cet appareil. Lecture seule.",
      back: "‹ Catalogue",
      filterLabel: "Filtrer par type",
filters: { all: "Tous", product: "Produits", customer: "Clients", order: "Commandes", payment: "Paiements Bankily" },
      localOnly: "Aucune boutique liée : ces enregistrements restent sur cet appareil et seront envoyés quand vous vous connecterez avec votre boutique.",
      pending: "{count} en attente d'envoi",
      actor: "Utilisateur",
      entities: { product: "Produit", customer: "Client", order: "Commande", payment: "Paiement" },
      actions: { soft_delete: "Archivé", delete: "Supprimé" },
      fields: { reason: "Motif", name: "Nom", price: "Prix", stock: "Stock", customer: "Client", amount: "Montant", method: "Méthode", payment_ref: "Référence", phone: "Téléphone", outcome: "Résultat" },
      values: { not_received: "L'argent n'est pas arrivé", wrong_amount: "Montant incorrect", wrong_ref: "Référence différente", other: "Autre motif", bankily: "Bankily", masrvi: "Masrvi", sedad: "Sedad", cash: "Espèces", rejected: "Rejeté" },
      yes: "Oui",
      no: "Non",
      noSession: "Sans session",
      synced: "Enregistré dans le cloud",
      pendingSync: "En attente d'envoi",
      empty: "Aucun enregistrement.",
    },
    publicOrder: {
      title: "Passez commande",
      hint: "Choisissez les quantités et envoyez la commande par WhatsApp.",
      invalidLink: "Ce lien de commande n'est pas valide.",
      soldOut: "Épuisé",
      add: "Ajouter un",
      remove: "Retirer un",
      yourName: "Votre nom",
      yourPhone: "Votre téléphone",
      total: "Total",
      send: "Envoyer par WhatsApp",
      emptyCart: "Choisissez au moins un produit.",
      needName: "Saisissez votre nom.",
      needPhone: "Saisissez un numéro valide.",
      messageTitle: "Commande",
      name: "Nom",
      phone: "Téléphone",
      bankilyPay: "Paiement Bankily : {phone}",
    },
  },
};

const ar: Dictionary = {
  appName: "حسابنا",
  nav: { accounts: "الحسابات", orders: "الطلبات", catalog: "الكتالوج", label: "التنقل الرئيسي" },
  status: {
    online: "متصل",
    offline: "غير متصل",
    syncing: "جارٍ المزامنة",
    pending: {
      zero: "لا شيء معلّق",
      one: "عملية معلّقة",
      two: "عمليتان معلّقتان",
      few: "{count} عمليات معلّقة",
      many: "{count} عملية معلّقة",
      other: "{count} عملية معلّقة",
    },
    conflicts: {
      one: "عملية للمراجعة",
      two: "عمليتان للمراجعة",
      few: "{count} عمليات للمراجعة",
      many: "{count} عملية للمراجعة",
      other: "{count} عملية للمراجعة",
    },
    syncNow: "مزامنة",
    install: "تثبيت",
    pullError: "تعذّر تنزيل بيانات المتجر: {error}",
    indicator: {
      synced: "متزامن",
      pending: "قيد الانتظار",
      offline: "بدون اتصال",
      offlineHint: "بدون اتصال: تُحفظ التغييرات في قائمة الانتظار المحلية على هذا الجهاز.",
      syncing: "جارٍ المزامنة…",
      done: "متزامن",
      failed: "لا تزال معلّقة",
      tapHint: "{count} تغييرات لم تُرفع. المس للمزامنة الآن.",
    },
  },
  language: { label: "اللغة" },
  storeNotice: {
    conflictTitle: "هذه البيانات تخص متجرًا آخر",
    conflictBody:
      "العملاء والطلبات والأرصدة المحفوظة على هذا الجهاز تخص متجرًا مختلفًا عن متجر حسابك. لأسباب أمنية لا تتم مزامنتها.",
    keepLocal: "الإبقاء محليًا دون مزامنة",
    discard: "حذف البيانات المحلية واستخدام هذا المتجر",
    discardTitle: "هل تريد حذف بيانات هذا الجهاز؟",
    discardAck: "أفهم أن هذه البيانات ستُحذف ولا يمكن استرجاعها.",
    discardWarning: "سيتم حذف العملاء والطلبات والأرصدة و{count} عملية غير متزامنة. لا يمكن التراجع عن هذا الإجراء.",
    confirmDiscard: "نعم، احذف واستخدم هذا المتجر",
    cancel: "إلغاء",
    discarding: "جارٍ الحذف…",
    discardFailed: "تعذّر حذف البيانات. حاول مرة أخرى.",
    noStoreTitle: "ليس لحسابك متجر بعد",
    noStoreBody: "تم تسجيل الدخول، لكن لا يوجد متجر مرتبط بحسابك، لذلك لا تتم المزامنة. تبقى البيانات على هذا الجهاز فقط.",
    noStoreLocalNote: "وإلى ذلك الحين، كل ما تسجّله يُحفظ على هذا الجهاز فقط ولا يُنسخ إلى الخادم.",
    createStore: "إنشاء متجري",
    creating: "جارٍ الإنشاء…",
    createFailed: "تعذّر إنشاء المتجر (ربما لا يوجد اتصال). لن تتم إعادة المحاولة تلقائيًا: اضغط من جديد متى شئت.",
    retry: "إعادة المحاولة",
    localOnly: "محلي فقط",
  },
  auth: {
    title: "الحساب",
    signIn: "تسجيل الدخول",
    signOut: "تسجيل الخروج",
    signOutTitle: "تسجيل الخروج؟",
    signOutPending: "لديك {count} تغييرات لم يتم رفعها إلى الخادم بعد. إذا سجلت الخروج الآن فسيتم حذفها من هذا الجهاز وستضيع. اتصل بالإنترنت وزامن أولاً، أو تخلَّ عنها.",
    signOutCancel: "إلغاء",
    signOutFailed: "تعذّر تسجيل الخروج. حاول مرة أخرى.",
    signOutDiscard: "تسجيل الخروج والتخلي عنها",
    lockedTitle: "تم تسجيل الخروج",
    lockedBody: "سجّل الدخول لعرض بيانات متجرك. لا تُعرض أي بيانات بدون جلسة نشطة.",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    submitting: "جارٍ الدخول…",
    invalid: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    generic: "تعذّر تسجيل الدخول. تحقق من الاتصال.",
    signedInAs: "تم الدخول باسم",
    unconfigured: "المزامنة غير مفعّلة في هذه النسخة.",
    localNote: "بدون حساب تبقى البيانات على هذا الجهاز فقط.",
  },
  pages: {
    accounts: {
      customerSync: { pending: "بانتظار المزامنة", failed: "خطأ في المزامنة" },
      newCustomer: {
        open: "زبون جديد",
        title: "زبون جديد",
        name: "الاسم",
        phone: "الهاتف",
        phoneOptional: "الهاتف (اختياري)",
        notes: "ملاحظات",
        notesOptional: "ملاحظات (اختياري)",
        save: "حفظ الزبون",
        saving: "جارٍ الحفظ…",
        cancel: "إلغاء",
        duplicate: "يوجد زبون بهذا الهاتف: {name}.",
        useExisting: "استخدم هذا الزبون",
        errors: {
          name_required: "اكتب الاسم.",
          phone_invalid: "رقم هاتف غير صحيح. استخدم 8 أرقام أو الصيغة الدولية.",
          phone_duplicate: "يوجد زبون بهذا الهاتف.",
          generic: "تعذّر الحفظ. حاول مرة أخرى.",
        },
      },
      payments: {
        tabCustomers: "الزبائن",
        tabPayments: "المدفوعات",
        title: "المدفوعات الرقمية",
        empty: "لا توجد مدفوعات رقمية بعد.",
        pendingNote: "ستبقى بانتظار التحقق: لا يُخصم الدين حتى تؤكدها.",
        listHint: "تحقق من كل دفعة في تطبيقك (بنكيلي…). فقط الدفعات المؤكدة تخصم من الدين.",
        status: { pending_verification: "بانتظار التحقق", verified: "تم التحقق", rejected: "مرفوض" },
        verifyPayment: "التحقق من الدفعة",
        verifyTitle: "التحقق من دفعة Bankily",
        verifyCustomer: "العميل",
        verifyAmount: "المبلغ",
        verifyRef: "المرجع",
        verifyNoRef: "بدون مرجع",
        verifyWarning: "عند التأكيد سيُخصم المبلغ من دين العميل وستُسجَّل الدفعة على أنها موثّقة. تحقق أولاً في تطبيق Bankily من وصول المبلغ.",
        confirmVerification: "تأكيد التحقق",
        pendingCount: "{count} بانتظار التحقق",
        pendingNone: "لا شيء بانتظار التحقق",
        filters: { pending_verification: "معلّقة", verified: "موثّقة", rejected: "مرفوضة", all: "الكل" },
        searchPlaceholder: "المرجع أو العميل أو الهاتف",
        searchLabel: "البحث في الدفعات",
        noResults: "لا توجد دفعة مطابقة.",
        copyRef: "نسخ المرجع",
        copied: "تم النسخ",
        rejectShort: "رفض",
        verifiedOn: "تم التحقق {when}",
        rejectedOn: "رُفضت {when}",
        rejectReasonLabel: "سبب الرفض",
        reasons: { not_received: "لم يصل المبلغ", wrong_amount: "مبلغ خاطئ", wrong_ref: "المرجع غير مطابق", other: "سبب آخر" },
        rejectTitle: "رفض الدفعة",
        rejectWarning: "ستُرفض الدفعة ولن تُخصم من الدين. لا يمكن التراجع.",
        confirmReject: "تأكيد الرفض",
        auditTrail: "عرض في السجل",
        localOnly: "لا يوجد متجر مرتبط: يمكنك الاطلاع والتحقق، لكن التغييرات تبقى على هذا الجهاز حالياً.",
        queuePending: "{count} تغييرات دفعات غير متزامنة",
        editRef: "تصحيح الرقم",
        saveRef: "حفظ",
        cancel: "إلغاء",
        refLabel: "رقم العملية",
        syncErrors: {
          duplicate_payment_ref: "رقم المعاملة هذا مسجل بالفعل في دفعة أخرى لهذا المتجر. يرجى التحقق من الإيصال قبل المحاولة مرة أخرى.",
          other: "لم يقبل الخادم هذا التغيير. راجعه.",
        },
      },
      receipt: { title: "إيصال", date: "التاريخ", type: "النوع", customer: "الزبون", amount: "المبلغ", previousBalance: "الرصيد السابق", newBalance: "الرصيد الجديد", method: "الطريقة", reference: "المرجع", status: "الحالة", thanks: "شكرًا لكم", copy: "نسخ النص", copied: "تم النسخ", copyFailed: "تعذّر النسخ", openWhatsApp: "فتح واتساب", close: "إغلاق" },
      reminder: {
        button: "تذكير عبر واتساب",
        message: "مرحبًا {name}، نذكّركم بأن عليكم رصيدًا مستحقًا قدره {amount} لدى {shop}.",
        bankily: "يمكنكم الدفع عبر بنكيلي على الرقم {phone}.",
      },
      title: "الحسابات",
      hint: "الديون والدفعات لكل زبون.",
      totalReceivable: "إجمالي المستحق",
      searchPlaceholder: "ابحث بالاسم أو الهاتف",
      empty: "لا يوجد زبائن بعد.",
      noResults: "لا نتائج.",
      addMovement: "حركة",
      sheetTitle: "حركة جديدة",
      close: "إغلاق",
      debt: "دين",
      payment: "دفعة",
      kind: "نوع الحركة",
      customer: "الزبون",
      pickCustomer: "اختر زبونًا",
      changeCustomer: "تغيير",
      amount: "المبلغ (أوقية)",
      amountHint: "0",
      backspace: "مسح",
      method: "طريقة الدفع",
      methods: { bankily: "بنكيلي", masrvi: "مصرفي", sedad: "سداد", cash: "نقدًا" },
      reference: "المرجع",
      referenceOptional: "المرجع (اختياري)",
      save: "حفظ",
      saving: "جارٍ الحفظ…",
      saved: "تم الحفظ على هذا الجهاز",
      errors: {
        invalid_amount: "أدخل مبلغًا صحيحًا.",
        customer_not_found: "اختر زبونًا.",
        method_required: "اختر طريقة الدفع.",
        duplicate_payment_ref: "رقم العملية هذا مسجّل مسبقًا.",
        reference_required: "اكتب رقم العملية.",
        entry_not_found: "لم يُعثر على الدفعة.",
        invalid_transition: "هذه الدفعة لم تعد بانتظار التحقق.",
        generic: "تعذّر الحفظ. حاول مرة أخرى.",
      },
    },
    orders: {
      title: "الطلبات",
      hint: "الطلبات الجارية والمسلَّمة.",
      filters: { all: "الكل", pending: "معلّق", partial: "جزئي", paid: "مدفوع" },
      empty: "لا توجد طلبات بعد. استورد طلبًا من واتساب.",
      noResults: "لا توجد طلبات في هذا الفلتر.",
      credit: "دَين",
      importButton: "استيراد من واتساب",
    newOrder: "طلب جديد",
    newTitle: "طلب جديد",
    newProductsLabel: "المنتجات",
    newNoProducts: "لا توجد منتجات نشطة. أضفها من الكتالوج.",
    newCreate: "إنشاء الطلب",
    qtyMore: "واحدة إضافية",
    qtyLess: "واحدة أقل",
    priceAdjusted: "سعر معدّل",
    whatsappAria: "فتح واتساب مع {name}",
    queuePending: "{count} تغييرات غير متزامنة",
      importTitle: "استيراد طلب",
      importHint: "الصق الرسالة التي أرسلها الزبون.",
      importPlaceholder: "الصق الرسالة هنا…",
      importPreview: "معاينة",
      importAction: "تسجيل الطلب",
      importInvalid: "تعذّر التعرف على الطلب. الصق الرسالة كاملة بما فيها السطر الأخير.",
      importDiffTitle: "أسعار تختلف عن كتالوجك",
      importDiffHint: "يُسجَّل الطلب بسعر كتالوجك وليس بسعر الرسالة.",
      importPayloadPrice: "الرسالة",
      importCatalogPrice: "الكتالوج",
      importDiffTotal: "فرق الإجمالي",
      importWarnTitle: "راجع قبل التسجيل",
      importMissing: "غير موجود في كتالوجك: السعر غير مؤكَّد",
      importArchived: "منتج مؤرشف أو غير نشط",
      importReviewConfirm: "راجعتُ هذه التنبيهات",
      orderTitle: "طلب",
      customer: "الزبون",
      total: "المجموع",
      paidAmount: "المحصَّل",
      remaining: "المتبقي",
      closeOrder: "إغلاق الطلب",
      settlementLabel: "طريقة الإغلاق",
      settlement: { paid: "مدفوع", partial: "جزئي", credit: "دَين" },
      partialAmount: "المحصَّل الآن (أوقية)",
      method: "طريقة الدفع",
      reference: "المرجع",
      referenceOptional: "المرجع (اختياري)",
      creditNote: "سيُسجَّل دَين بقيمة {amount} مرتبط بالطلب.",
      paidNote: "لا يتغير رصيد الزبون.",
      confirm: "تأكيد الإغلاق",
      saving: "جارٍ الحفظ…",
      closedOn: "أُغلق",
      close: "إغلاق",
      errors: {
        empty: "الطلب فارغ.",
        buyer_required: "الاسم أو رقم الهاتف الصالح مفقود.",
        order_not_found: "الطلب غير موجود.",
        already_closed: "هذا الطلب مغلق بالفعل.",
        customer_required: "لا يوجد زبون لهذا الطلب.",
        invalid_partial: "يجب أن يكون المبلغ أكبر من 0 وأقل من المجموع.",
        method_required: "اختر طريقة الدفع.",
        duplicate_payment_ref: "رقم العملية هذا مسجّل مسبقًا.",
        generic: "تعذّر الحفظ. حاول مرة أخرى.",
      },
    },
    catalog: {
      exportData: {
        title: "تصدير البيانات (CSV)",
        hint: "نزّل نسخة احتياطية تُفتح في Excel. تتضمن بيانات هذا المتجر فقط.",
        customers: "العملاء والأرصدة",
        payments: "مدفوعات Bankily",
        products: "المنتجات",
        pendingNote: "{count} تغييرات لم تُرفع بعد: الملف يتضمنها (هو حالة هذا الجهاز).",
        done: "تم التنزيل: {file}",
        failed: "تعذّر التصدير: {error}",
        blocked: "بيانات هذا الجهاز تخص متجرًا آخر: عالج تنبيه المتجر قبل التصدير.",
        headers: {
          customers: { name: "الاسم", phone: "الهاتف", balance: "الرصيد (MRU)", updated: "آخر تحديث" },
          payments: { date: "التاريخ", customer: "العميل", phone: "الهاتف", amount: "المبلغ (MRU)", ref: "payment_ref", status: "الحالة", reason: "سبب الرفض" },
          products: { name: "الاسم", price: "السعر (MRU)", stock: "المخزون", status: "الحالة", updated: "آخر تحديث" },
        },
      },
      theme: { title: "المظهر", system: "النظام", light: "فاتح", dark: "داكن" },
      title: "الكتالوج",
      hint: "المنتجات والأسعار.",
      addTitle: "منتج جديد",
      editTitle: "تعديل المنتج",
      name: "الاسم",
      price: "السعر (أوقية)",
      stock: "المخزون",
      stockOptional: "المخزون (اختياري)",
      add: "إضافة",
      saveChanges: "حفظ التعديلات",
      cancel: "إلغاء",
      archived: "تمت أرشفة «{name}»",
      undo: "تراجع",
      confirmArchiveTitle: "أرشفة المنتج؟",
      confirmArchiveBody: "لن يظهر «{name}» بعد الآن في الكتالوج ولا في رابط الطلب. الطلبات السابقة لا تتغير ويمكنك التراجع خلال ثوانٍ.",
      confirmArchive: "أرشفة",
      auditLink: "سجل المحذوفات",
      auditPending: "{count} لم تُرفع",
      searchPlaceholder: "ابحث عن منتج",
      searchLabel: "البحث في الكتالوج",
      filters: { active: "النشطة", archived: "المؤرشفة" },
      archivedBadge: "مؤرشف",
      restore: "استعادة",
      edit: "تعديل",
      emptyArchived: "لا توجد منتجات مؤرشفة.",
      noResults: "لا يوجد منتج مطابق.",
      queuePending: "{count} تغييرات غير متزامنة",
      syncError: "خطأ في مزامنة المنتجات",
      remove: "حذف",
      empty: "لا توجد منتجات بعد.",
      outOfStock: "نفد",
      inStock: "المخزون: {count}",
      shareTitle: "رابط الطلب",
      shopName: "اسم المتجر",
      shopPhone: "واتساب المتجر",
      shopPhoneHint: "ستصل الطلبات إلى هذا الرقم",
      linkLanguage: "لغة الرابط",
      copyLink: "نسخ الرابط",
      linkCopied: "تم نسخ الرابط",
      shareWhatsApp: "مشاركة عبر واتساب",
      shareMessage: "اطلب من هنا:",
      needPhone: "أدخل رقم واتساب المتجر لإنشاء الرابط.",
      needProducts: "أضف منتجًا واحدًا على الأقل متوفرًا في المخزون.",
      errors: {
        invalid_name: "اكتب اسمًا.",
        invalid_price: "يجب أن يكون السعر رقمًا أكبر من 0.",
        invalid_stock: "يجب أن يكون المخزون عددًا صحيحًا (أو اتركه فارغًا).",
        not_found: "لم يعد المنتج موجودًا.",
        generic: "تعذّر الحفظ. حاول مرة أخرى.",
      },
    },
    audit: {
      title: "سجل المحذوفات",
      hint: "سجل ما تمت أرشفته أو حذفه على هذا الجهاز. للقراءة فقط.",
      back: "‹ الكتالوج",
      filterLabel: "تصفية حسب النوع",
filters: { all: "الكل", product: "المنتجات", customer: "العملاء", order: "الطلبات", payment: "دفعات Bankily" },
      localOnly: "لا يوجد متجر مرتبط: تبقى هذه السجلات على هذا الجهاز وسيتم رفعها عند تسجيل الدخول بمتجرك.",
      pending: "{count} بانتظار الرفع",
      actor: "المستخدم",
      entities: { product: "منتج", customer: "عميل", order: "طلب", payment: "دفعة" },
      actions: { soft_delete: "مؤرشف", delete: "محذوف" },
      fields: { reason: "السبب", name: "الاسم", price: "السعر", stock: "المخزون", customer: "العميل", amount: "المبلغ", method: "الطريقة", payment_ref: "المرجع", phone: "الهاتف", outcome: "النتيجة" },
      values: { not_received: "لم يصل المبلغ", wrong_amount: "مبلغ خاطئ", wrong_ref: "المرجع غير مطابق", other: "سبب آخر", bankily: "Bankily", masrvi: "Masrvi", sedad: "Sedad", cash: "نقداً", rejected: "مرفوضة" },
      yes: "نعم",
      no: "لا",
      noSession: "بدون جلسة",
      synced: "محفوظ في السحابة",
      pendingSync: "بانتظار الرفع",
      empty: "لا توجد سجلات.",
    },
    publicOrder: {
      title: "اطلب الآن",
      hint: "اختر الكميات ثم أرسل الطلب عبر واتساب.",
      invalidLink: "رابط الطلب هذا غير صالح.",
      soldOut: "نفد",
      add: "زيادة واحد",
      remove: "إنقاص واحد",
      yourName: "اسمك",
      yourPhone: "هاتفك",
      total: "المجموع",
      send: "إرسال عبر واتساب",
      emptyCart: "اختر منتجًا واحدًا على الأقل.",
      needName: "اكتب اسمك.",
      needPhone: "اكتب رقم هاتف صالحًا.",
      messageTitle: "طلب",
      name: "الاسم",
      phone: "الهاتف",
      bankilyPay: "الدفع عبر بانكيلي: {phone}",
    },
  },
};

const dictionaries: Record<Locale, Dictionary> = { ar, fr, es };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}

export function formatPlural(locale: Locale, plural: Plural, count: number): string {
  const rule = new Intl.PluralRules(locale).select(count);
  return (plural[rule] ?? plural.other).replace("{count}", String(count));
}

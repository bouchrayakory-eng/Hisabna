"use client";

import { useMemo, useRef, useState } from "react";
import type { NewCustomerStrings } from "@/i18n/dictionaries";
import { normalizePhone } from "@/lib/money";
import { createCustomer, CreateCustomerError, findPhoneDuplicate } from "@/lib/offline/customers";
import type { LocalCustomer } from "@/lib/offline/db";

type Props = {
  t: NewCustomerStrings;
  /** Clientes locales ya cargados: el aviso de duplicado es instantáneo, sin consultar la base. */
  customers: readonly LocalCustomer[];
  initialName?: string;
  initialPhone?: string;
  /** Se llama tras persistir en local (cliente + cola de sync). */
  onCreated: (c: LocalCustomer) => void;
  /** El usuario prefiere el cliente que ya existía con ese teléfono. */
  onUseExisting: (c: LocalCustomer) => void;
  onCancel: () => void;
};

const field = "h-11 w-full rounded-card border border-line bg-bone px-3 text-base outline-none";

/** Alta rápida: nombre (obligatorio), teléfono y notas. Se monta al abrir, con estado limpio. */
export function QuickCustomerForm({ t, customers, initialName = "", initialPhone = "", onCreated, onUseExisting, onCancel }: Props) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // El ref bloquea el segundo tap en el mismo tick, antes de que React re-renderice `busy`.
  const lockRef = useRef(false);

  const duplicate = useMemo(() => findPhoneDuplicate(customers, phone), [customers, phone]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (lockRef.current) return;
    if (duplicate) return setError(t.errors.phone_duplicate);
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      onCreated(await createCustomer({ name, phone, notes }));
      // El padre desmonta el formulario; el bloqueo se mantiene hasta entonces.
    } catch (err) {
      // phone_duplicate aquí = carrera con otro alta entre el aviso y el guardado.
      setError(err instanceof CreateCustomerError ? t.errors[err.code] : t.errors.generic);
      lockRef.current = false;
      setBusy(false);
    }
  }

  const [dupBefore = "", dupAfter = ""] = t.duplicate.split("{name}");

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div>
        <label htmlFor="qc-name" className="block text-xs text-ink-muted">
          {t.name}
        </label>
        <input
          id="qc-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          autoComplete="off"
          autoFocus
          required
          maxLength={80}
          enterKeyHint="next"
          className={`${field} mt-1`}
        />
      </div>

      <div>
        <label htmlFor="qc-phone" className="block text-xs text-ink-muted">
          {t.phoneOptional}
        </label>
        {/* dir="ltr" + isolate: el número se lee y se alinea de izquierda a derecha también en layouts RTL. */}
        <input
          id="qc-phone"
          type="tel"
          dir="ltr"
          inputMode="tel"
          autoComplete="off"
          placeholder="+222 44 01 02 03"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setError(null);
          }}
          onBlur={() => {
            const n = normalizePhone(phone);
            if (n !== null) setPhone(`+${n}`);
          }}
          maxLength={24}
          aria-invalid={duplicate !== null}
          className={`${field} mt-1 text-left [unicode-bidi:isolate]`}
        />
        {duplicate && (
          <div role="alert" className="mt-1 rounded-card border border-line bg-bone px-3 py-2 text-sm">
            <p>
              {dupBefore}
              <bdi className="font-semibold">{duplicate.name}</bdi>
              {dupAfter}
            </p>
            <button type="button" onClick={() => onUseExisting(duplicate)} className="mt-1 min-h-11 text-sm font-semibold underline">
              {t.useExisting}
            </button>
          </div>
        )}
      </div>

      <div>
        <label htmlFor="qc-notes" className="block text-xs text-ink-muted">
          {t.notesOptional}
        </label>
        <textarea
          id="qc-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={500}
          className="mt-1 w-full rounded-card border border-line bg-bone px-3 py-2 text-base outline-none"
        />
      </div>

      <p role="alert" className="min-h-5 text-sm text-debt">
        {error}
      </p>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || name.trim() === "" || duplicate !== null}
          aria-busy={busy}
          className="min-h-[52px] flex-1 rounded-card bg-primary text-base font-semibold text-primary-ink disabled:opacity-40"
        >
          {busy ? t.saving : t.save}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="min-h-[52px] rounded-card border border-line px-4 text-base font-medium disabled:opacity-40"
        >
          {t.cancel}
        </button>
      </div>
    </form>
  );
}

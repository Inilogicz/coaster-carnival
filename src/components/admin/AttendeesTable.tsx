'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cancelRegistration, recheckPayment, resendEmail } from '@/app/admin/(panel)/actions';
import { ActionButton, StatusBadge } from '@/components/admin/ui';
import { formatDateTime, formatMoney } from '@/lib/format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type AttendeePaymentItem = {
  id: string;
  reference: string;
  source: 'WEBSITE' | 'EXTERNAL';
  status: string;
  channel: string | null;
  amount: number;
  currency: string;
  paystackId: string | null;
  gatewayMessage: string | null;
  createdAt: string;
  paidAt: string | null;
};

export type AttendeeRow = {
  id: string;
  reference: string;
  status: string;
  holding: boolean;
  overCapacity: boolean;
  fullName: string;
  email: string;
  phone: string;
  emergencyContact: string;
  gender: string;
  birthMonth: number;
  birthDay: number;
  zodiacSign: string;
  zodiacElement: string;
  instagram: string | null;
  amount: number;
  ticketName: string;
  ticketDescription: string;
  tribe: { name: string; colorName: string; colorHex: string; element: string } | null;
  tribeReassigned: boolean;
  holdExpiresAt: string;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  emailSentAt: string | null;
  externalPaymentNote: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  receiptName: string | null;
  ticketUrl: string | null;
  ticketImageUrl: string | null;
  bookingParent: {
    id: string;
    fullName: string;
    email: string;
    reference: string;
    payments: AttendeePaymentItem[];
  } | null;
  bookingGuests: {
    id: string;
    fullName: string;
    email: string;
    reference: string;
    status: string;
    tribe: { name: string; colorHex: string } | null;
  }[];
  payments: AttendeePaymentItem[];
};

export function AttendeesTable({
  rows,
  eventId,
  currency,
}: {
  rows: AttendeeRow[];
  eventId: string;
  currency: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  const paymentRecords = selected
    ? selected.payments.length > 0
      ? selected.payments
      : selected.bookingParent?.payments ?? []
    : [];
  const paymentsFromParent = Boolean(selected && selected.payments.length === 0 && selected.bookingParent?.payments.length);

  return (
    <>
      <div className="card overflow-x-auto pb-2">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Guest</th>
              <th className="px-3 py-2.5">Phone</th>
              <th className="px-3 py-2.5">Tribe</th>
              <th className="px-3 py-2.5">Ticket</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Date</th>
              <th className="px-4 py-2.5 text-right"><span className="sr-only">Details</span></th>
            </tr>
          </thead>
          {rows.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">No attendees match these filters.</td>
              </tr>
            </tbody>
          ) : (
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const isSelected = r.id === selectedId;
                return (
                  <tr
                    key={r.id}
                    onClick={() => setSelectedId(r.id)}
                    className={`cursor-pointer align-top transition-colors hover:bg-slate-50 ${isSelected ? 'bg-brand/5' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(r.id);
                        }}
                        className="text-left font-semibold text-ink hover:text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                      >
                        {r.fullName}
                      </button>
                      <p className="text-xs text-slate-500">{r.email}</p>
                      {r.bookingParent && (
                        <p className="mt-0.5 text-[11px] text-slate-400">Guest of {r.bookingParent.fullName}</p>
                      )}
                      {r.bookingGuests.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-slate-400">Group booking · {r.bookingGuests.length + 1} people</p>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{r.phone || <span className="text-slate-400">—</span>}</td>
                    <td className="px-3 py-3">
                      {r.tribe ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2.5 rounded-full" style={{ background: r.tribe.colorHex }} aria-hidden />
                          {r.tribe.name}
                          {r.tribeReassigned && <span title="Zodiac tribe was full" className="text-xs text-amber-700">↻</span>}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {r.ticketName}
                      <p className="text-xs text-slate-500">{r.amount ? formatMoney(r.amount, currency) : 'Free'}</p>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={r.status} holding={r.holding} />
                      {r.overCapacity && <p className="mt-1 text-xs font-semibold text-rose-700">Over capacity</p>}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600">{formatDateTime(r.paidAt ?? r.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(r.id);
                        }}
                        className="text-xs font-semibold text-brand underline hover:text-brand-dark"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          )}
        </table>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setSelectedId(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="attendee-drawer-title"
            className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="attendee-drawer-title" className="text-lg font-extrabold text-ink">{selected.fullName}</h2>
                  <StatusBadge status={selected.status} holding={selected.holding} />
                  {selected.overCapacity && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800">Over capacity</span>
                  )}
                </div>
                <p className="mt-0.5 break-all text-sm text-slate-500">{selected.email}</p>
                <p className="mt-1 font-mono text-xs text-slate-500">Ref: {selected.reference}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close attendee details"
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </header>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm">
              <section>
                <h3 className="label">Personal & Contact Details</h3>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">Phone number</dt>
                    <dd className="font-medium">
                      {selected.phone ? <a href={`tel:${selected.phone.replace(/\s/g, '')}`} className="text-brand hover:underline">{selected.phone}</a> : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Emergency contact</dt>
                    <dd className="font-medium">{selected.emergencyContact || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Gender</dt>
                    <dd className="font-medium">{selected.gender}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Instagram</dt>
                    <dd className="font-medium">{selected.instagram ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Birthday</dt>
                    <dd className="font-medium">{selected.birthDay} {MONTHS[selected.birthMonth - 1]}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Zodiac sign</dt>
                    <dd className="font-medium">{selected.zodiacSign} ({selected.zodiacElement})</dd>
                  </div>
                </dl>
              </section>

              <section>
                <h3 className="label">Ticket & Tribe</h3>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">Ticket type</dt>
                    <dd className="font-medium">{selected.ticketName}</dd>
                    {selected.ticketDescription && <p className="mt-0.5 text-xs text-slate-500">{selected.ticketDescription}</p>}
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Amount</dt>
                    <dd className="font-medium">{selected.amount ? formatMoney(selected.amount, currency) : 'Free'}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Assigned tribe</dt>
                    <dd className="mt-0.5 font-medium">
                      {selected.tribe ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="size-3 rounded-full" style={{ background: selected.tribe.colorHex }} aria-hidden />
                          <span>{selected.tribe.name} · {selected.tribe.colorName} ({selected.tribe.element})</span>
                          {selected.tribeReassigned && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-normal text-amber-800">
                              Reassigned from full zodiac tribe
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-500">Not assigned yet</span>
                      )}
                    </dd>
                  </div>
                  {selected.ticketUrl && (
                    <div className="flex flex-wrap gap-2 pt-1 sm:col-span-2">
                      <a href={selected.ticketUrl} target="_blank" rel="noreferrer" className="btn-secondary text-xs">View ticket pass</a>
                      {selected.ticketImageUrl && (
                        <a href={selected.ticketImageUrl} download={`${selected.reference}.png`} className="btn-secondary text-xs">Download ticket PNG</a>
                      )}
                    </div>
                  )}
                </dl>
              </section>

              {(selected.bookingParent || selected.bookingGuests.length > 0) && (
                <section>
                  <h3 className="label">Group Booking</h3>
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    {selected.bookingParent && (
                      <div>
                        <p className="text-xs text-slate-500">Booked & paid for by</p>
                        <p className="font-medium">{selected.bookingParent.fullName} · <span className="text-slate-500">{selected.bookingParent.email}</span></p>
                        <p className="mt-0.5 font-mono text-xs text-slate-500">Primary ref: {selected.bookingParent.reference}</p>
                        {rows.some((r) => r.id === selected.bookingParent?.id) ? (
                          <button type="button" onClick={() => setSelectedId(selected.bookingParent!.id)} className="mt-1.5 text-xs font-semibold text-brand underline">
                            Open primary buyer details
                          </button>
                        ) : (
                          <Link href={`?event=${eventId}&q=${encodeURIComponent(selected.bookingParent.reference)}`} className="mt-1.5 inline-block text-xs font-semibold text-brand underline" onClick={() => setSelectedId(null)}>
                            Find primary buyer
                          </Link>
                        )}
                      </div>
                    )}
                    {selected.bookingGuests.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs text-slate-500">Additional guests on this booking ({selected.bookingGuests.length})</p>
                        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                          {selected.bookingGuests.map((guest) => (
                            <li key={guest.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                              <div>
                                <p className="font-semibold text-ink">{guest.fullName}</p>
                                <p className="text-slate-500">{guest.email} · <span className="font-mono">{guest.reference}</span></p>
                              </div>
                              <div className="flex items-center gap-2">
                                {guest.tribe && (
                                  <span className="inline-flex items-center gap-1 text-slate-600">
                                    <span className="size-2 rounded-full" style={{ background: guest.tribe.colorHex }} aria-hidden />
                                    {guest.tribe.name}
                                  </span>
                                )}
                                <StatusBadge status={guest.status} />
                                {rows.some((r) => r.id === guest.id) && (
                                  <button type="button" onClick={() => setSelectedId(guest.id)} className="font-semibold text-brand underline">
                                    Open
                                  </button>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </section>
              )}

              <section>
                <h3 className="label">Timeline & Email</h3>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">Registered</dt>
                    <dd className="font-medium">{formatDateTime(selected.createdAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Last updated</dt>
                    <dd className="font-medium">{formatDateTime(selected.updatedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Paid at</dt>
                    <dd className="font-medium">{formatDateTime(selected.paidAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Confirmation email</dt>
                    <dd className="font-medium">
                      {selected.emailSentAt ? `Sent ${formatDateTime(selected.emailSentAt)}` : selected.status === 'PAID' ? 'Not sent' : '—'}
                    </dd>
                  </div>
                  {selected.status === 'PENDING' && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-slate-500">Hold expires</dt>
                      <dd className="font-medium">{formatDateTime(selected.holdExpiresAt)}</dd>
                    </div>
                  )}
                </dl>
              </section>

              {selected.externalPaymentNote && (
                <section>
                  <h3 className="label">External Payment Details</h3>
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">{selected.externalPaymentNote}</p>
                    <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                      <div>
                        <span className="text-slate-500">Approved by: </span>
                        <span className="font-medium">{selected.approvedBy ?? 'Awaiting review'}</span>
                      </div>
                      {selected.approvedAt && (
                        <div>
                          <span className="text-slate-500">Approved at: </span>
                          <span className="font-medium">{formatDateTime(selected.approvedAt)}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selected.receiptName && (
                        <a href={`/api/admin/receipts/${selected.id}`} className="btn-secondary text-xs">
                          Download receipt · {selected.receiptName}
                        </a>
                      )}
                      {selected.status === 'AWAITING_APPROVAL' && (
                        <Link href={`/admin/external-payments?event=${eventId}&q=${encodeURIComponent(selected.reference)}`} className="btn-primary text-xs">
                          Review in External Payments
                        </Link>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {paymentRecords.length > 0 && (
                <section>
                  <h3 className="label">
                    Payment Attempts{paymentsFromParent ? ' (via primary buyer)' : ''}
                  </h3>
                  <ul className="space-y-2">
                    {paymentRecords.map((p) => (
                      <li key={p.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-ink">{p.reference}</span>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold tabular-nums">{formatMoney(p.amount, p.currency)}</span>
                            <StatusBadge status={p.status} />
                          </div>
                        </div>
                        <p className="mt-1 text-slate-500">
                          {p.source === 'EXTERNAL' ? 'External payment' : `Paystack${p.channel ? ` · ${p.channel.replace(/_/g, ' ')}` : ''}`}
                          {' · '}
                          {formatDateTime(p.paidAt ?? p.createdAt)}
                        </p>
                        {p.paystackId && <p className="mt-0.5 font-mono text-[11px] text-slate-400">Paystack ID: {p.paystackId}</p>}
                        {p.gatewayMessage && <p className="mt-1 text-slate-600">{p.gatewayMessage}</p>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <footer className="flex flex-wrap gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
              {selected.status === 'PAID' && (
                <ActionButton key={`resend-${selected.id}`} action={resendEmail.bind(null, selected.id)}>Resend email</ActionButton>
              )}
              {selected.status === 'PENDING' && (
                <>
                  <ActionButton key={`recheck-${selected.id}`} action={recheckPayment.bind(null, selected.id)}>Re-check with Paystack</ActionButton>
                  <ActionButton
                    key={`cancel-${selected.id}`}
                    action={cancelRegistration.bind(null, selected.id)}
                    className="btn-danger"
                    confirm="Cancel this registration and release its place?"
                  >
                    Cancel registration
                  </ActionButton>
                </>
              )}
            </footer>
          </aside>
        </div>
      )}
    </>
  );
}

import { AttendeesTable, type AttendeePaymentItem, type AttendeeRow } from '@/components/admin/AttendeesTable';
import { Pagination } from '@/components/admin/Pagination';
import { paginate } from '@/lib/pagination';
import Link from 'next/link';
import { PageHeader } from '@/components/admin/ui';
import { attendeeWhere, resolveAdminEvent, type AttendeeFilters } from '@/lib/admin-queries';
import { db } from '@/lib/db';
import { ticketImagePath, ticketPath } from '@/lib/ticket';

const PAGE_SIZE = 50;

const serializePayment = (p: {
  id: string;
  reference: string;
  source: 'WEBSITE' | 'EXTERNAL';
  status: string;
  channel: string | null;
  amount: number;
  currency: string;
  paystackId: string | null;
  gatewayMessage: string | null;
  createdAt: Date;
  paidAt: Date | null;
}): AttendeePaymentItem => ({
  id: p.id,
  reference: p.reference,
  source: p.source,
  status: p.status,
  channel: p.channel,
  amount: p.amount,
  currency: p.currency,
  paystackId: p.paystackId,
  gatewayMessage: p.gatewayMessage,
  createdAt: p.createdAt.toISOString(),
  paidAt: p.paidAt?.toISOString() ?? null,
});

export default async function AttendeesPage({ searchParams }: { searchParams: Promise<AttendeeFilters & { event?: string; page?: string }> }) {
  const params = await searchParams;
  const event = await resolveAdminEvent(params.event);
  if (!event) return <PageHeader title="Attendees" subtitle="No event found." />;

  const where = attendeeWhere(event.id, params);
  const total = await db.registration.count({ where });
  const paging = paginate(params.page, total, PAGE_SIZE);
  const { page } = paging;
  const rows = await db.registration.findMany({
    where,
    include: {
      tribe: true,
      ticketType: true,
      externalReceipt: { select: { name: true } },
      bookingParent: {
        select: {
          id: true,
          fullName: true,
          email: true,
          reference: true,
          payments: { orderBy: { createdAt: 'desc' }, take: 5 },
        },
      },
      bookingGuests: {
        select: {
          id: true,
          fullName: true,
          email: true,
          reference: true,
          status: true,
          tribe: { select: { name: true, colorHex: true } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
      payments: { orderBy: { createdAt: 'desc' }, take: 5 },
    },
    orderBy: [{ paidAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  const qs = (overrides: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { event: params.event, q: params.q, status: params.status, tribe: params.tribe, ticket: params.ticket, ...overrides };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `?${p.toString()}`;
  };
  const now = new Date();
  const attendeeRows: AttendeeRow[] = rows.map((r) => ({
    id: r.id,
    reference: r.reference,
    status: r.status,
    holding: r.status === 'PENDING' && r.holdExpiresAt > now,
    overCapacity: r.overCapacity,
    fullName: r.fullName,
    email: r.email,
    phone: r.phone,
    emergencyContact: r.emergencyContact,
    gender: r.gender,
    birthMonth: r.birthMonth,
    birthDay: r.birthDay,
    zodiacSign: r.zodiacSign,
    zodiacElement: r.zodiacElement,
    instagram: r.instagram,
    amount: r.amount,
    ticketName: r.ticketType.name,
    ticketDescription: r.ticketType.description,
    tribe: r.tribe ? { name: r.tribe.name, colorName: r.tribe.colorName, colorHex: r.tribe.colorHex, element: r.tribe.element } : null,
    tribeReassigned: r.tribeReassigned,
    holdExpiresAt: r.holdExpiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    paidAt: r.paidAt?.toISOString() ?? null,
    emailSentAt: r.emailSentAt?.toISOString() ?? null,
    externalPaymentNote: r.externalPaymentNote,
    approvedBy: r.approvedBy,
    approvedAt: r.approvedAt?.toISOString() ?? null,
    receiptName: r.externalReceipt?.name ?? null,
    ticketUrl: r.status === 'PAID' ? ticketPath(r.reference) : null,
    ticketImageUrl: r.status === 'PAID' ? ticketImagePath(r.reference) : null,
    bookingParent: r.bookingParent
      ? {
          id: r.bookingParent.id,
          fullName: r.bookingParent.fullName,
          email: r.bookingParent.email,
          reference: r.bookingParent.reference,
          payments: r.bookingParent.payments.map(serializePayment),
        }
      : null,
    bookingGuests: r.bookingGuests,
    payments: r.payments.map(serializePayment),
  }));

  return (
    <>
      <PageHeader
        title="Attendees"
        subtitle={`${total.toLocaleString()} matching · ${event.name}`}
        actions={<a href={`/api/admin/export${qs({})}`} className="btn-secondary">Export CSV</a>}
      />

      <form className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        {params.event && <input type="hidden" name="event" value={params.event} />}
        <input name="q" defaultValue={params.q} placeholder="Search name, email, phone, ref, Instagram" className="input" aria-label="Search" />
        <select name="status" defaultValue={params.status ?? ''} className="input" aria-label="Status">
          <option value="">All statuses</option>
          <option value="AWAITING_APPROVAL">Awaiting approval</option>
          <option value="PAID">Paid</option>
          <option value="HOLDING">Paying now</option>
          <option value="EXPIRED">Abandoned</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
        <select name="tribe" defaultValue={params.tribe ?? ''} className="input" aria-label="Tribe">
          <option value="">All tribes</option>
          {event.tribes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select name="ticket" defaultValue={params.ticket ?? ''} className="input" aria-label="Ticket">
          <option value="">All tickets</option>
          {event.ticketTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <div className="flex gap-2">
          <button className="btn-primary">Filter</button>
          <Link href={params.event ? `?event=${params.event}` : '?'} className="btn-secondary">Reset</Link>
        </div>
      </form>

      <AttendeesTable rows={attendeeRows} eventId={event.id} currency={event.currency} />

      <Pagination {...paging} pageSize={PAGE_SIZE} href={(page) => qs({ page: String(page) })} />

    </>
  );
}

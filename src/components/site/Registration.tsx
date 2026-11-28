'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Confirmation } from '@/lib/booking';
import type { PublicEvent } from '@/lib/event';
import { formatMoney } from '@/lib/format';
import { daysInMonth } from '@/lib/zodiac';
import { GENDERS } from '@/lib/validation';
import { analyticsVisitorId, trackAnalytics } from './analytics-client';
import { SubmissionSuccess } from './SubmissionSuccess';
import { PaymentEvidence } from './PaymentEvidence';
import { ConfirmationModal } from './ConfirmationModal';
import { loadPaystack, payWithPaystack, verifyPayment } from './paystack-client';
import { makeText } from './text';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const GUEST_TEXT_FIELDS = [
  { key: 'fullName', label: 'Full name', type: 'text', required: true, minLength: 2, maxLength: 100 },
  { key: 'phone', label: 'Phone number', type: 'tel', required: false, minLength: undefined, maxLength: 40 },
  { key: 'emergencyContact', label: 'Emergency contact', type: 'tel', required: false, minLength: undefined, maxLength: 80 },
] as const;

// Unsent form answers, kept for this tab only so visiting the privacy page (or reloading) doesn't wipe them.
const DRAFT_KEY = 'cc-registration-draft';
function saveDraft(form: HTMLFormElement) {
  const data = Object.fromEntries(new FormData(form));
  delete data.receipt;
  delete data.termsAccepted; // consent must be given afresh
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(data));
  } catch {}
}
function readDraft(): Record<string, string> | null {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
  } catch {
    return null;
  }
}
function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {}
}

export function Registration({ event, hidden, external }: { event: PublicEvent; hidden: boolean; external?: { key: string } }) {
  const c = event.content.registration;
  const { t, lines } = makeText(event.tokens);
  const available = event.tickets.filter((ticket) => !ticket.soldOut);
  const [ticketId, setTicketId] = useState(available[0]?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState<false | string>(false);
  const [error, setError] = useState('');
  const [verification, setVerification] = useState({ email: '', token: '' });
  const [emailCode, setEmailCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState('');
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState('');
  const [submitted, setSubmitted] = useState<{ firstName: string; email: string; reference?: string; acknowledgmentSent?: boolean } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const analyticsSource = external ? 'EXTERNAL' : 'WEBSITE';
  useEffect(() => { trackAnalytics(event.id, analyticsSource, 'VISIT'); }, [event.id, analyticsSource]);


  // Restore unsent answers once on load; month, day and ticket are React state, the rest are plain inputs.
  useEffect(() => {
    const draft = readDraft();
    const form = formRef.current;
    if (!draft || !form) return;
    for (const [name, value] of Object.entries(draft)) {
      if (name === 'birthMonth' || name === 'birthDay' || name === 'ticketTypeId') continue;
      const field = form.elements.namedItem(name);
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) field.value = value;
    }
    if (!external) setQuantity(Math.min(10, Math.max(1, Number(draft.quantity) || 1)));
    setMonth(draft.birthMonth ?? '');
    setDay(draft.birthDay ?? '');
    if (available.some((x) => x.id === draft.ticketTypeId)) setTicketId(draft.ticketTypeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ticket = event.tickets.find((x) => x.id === ticketId);
  const totalLabel = ticket ? formatMoney(ticket.price * quantity, event.currency) : '';
  const blocked = external ? null : !event.bookingOpen ? 'Booking Opens Soon' : event.closed || !available.length ? 'Registration Closed' : null;
  const blockedMessage = !event.bookingOpen
    ? 'Bookings are not open yet. Contact the organiser for the confirmed venue.'
    : `All ${event.capacity} places are filled.`;

  const maxDay = month ? daysInMonth(Number(month)) : 31;
  // Tribes are assigned privately after payment, so the form never hints at how.
  const birthdayHint = `Your tribe is revealed once your payment goes through. Each tribe has ${event.tokens.tribeCapacity} places.`;

  const closeModal = useCallback(() => {
    setConfirmation(null);
    location.hash = '#home';
  }, []);

  async function verifyEmail(checkCode: boolean) {
    const field = formRef.current?.elements.namedItem('email') as HTMLInputElement;
    if (!field?.reportValidity()) return;
    const email = field.value.trim().toLowerCase();
    setVerificationBusy(true);
    setError('');
    setVerificationMessage('');
    try {
      const response = await fetch('/api/email-verification', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, ...(checkCode ? { code: emailCode } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Email verification failed. Please try again.');
      if (checkCode) {
        setVerification({ email, token: result.token });
        setVerificationMessage('Email verified. You can now continue with your booking.');
      } else {
        setCodeSentTo(email);
        setEmailCode('');
        setVerificationMessage('Code sent. Check your inbox and spam folder. It expires in 10 minutes.');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setVerificationBusy(false);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    trackAnalytics(event.id, analyticsSource, 'ATTEMPT');
    const form = e.currentTarget;
    const nameInput = form.elements.namedItem('fullName') as HTMLInputElement;
    nameInput.setCustomValidity(nameInput.value.trim().length < 2 ? 'Please enter your name.' : '');
    if (!form.reportValidity() || busy) return;

    setError('');
    setBusy('Saving your details…');
    if (!external) void loadPaystack(); // warm up the popup script while the server responds
    try {
      const payload = Object.fromEntries(new FormData(form));
      const guests = Array.from({ length: external ? 0 : quantity - 1 }, (_, i) => Object.fromEntries(
        ['fullName', 'email', 'phone', 'gender', 'birthMonth', 'birthDay', 'emergencyContact', 'instagram'].map((key) => [key, payload[`guest${i}.${key}`] ?? ''])
      ));
      if (String(payload.email).trim().toLowerCase() !== verification.email || !verification.token) {
        throw new Error('Please verify your email address using the code before continuing.');
      }
      const submission = new FormData(form);
      submission.set('emailVerificationToken', verification.token);
      submission.set('visitorId', analyticsVisitorId());
      if (external) {
        submission.set('eventId', event.id);
        submission.set('key', external.key);
        setBusy('Uploading receipt and submitting…');
      }
      const response = await fetch(external ? '/api/external-registrations' : '/api/registrations', {
        method: 'POST',
        ...(external ? { body: submission } : {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, guests, emailVerificationToken: verification.token, visitorId: analyticsVisitorId() }),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'We couldn’t save your registration. Please try again.');

      if (result.kind === 'approval') {
        clearDraft();
        setSubmitted({ firstName: String(payload.fullName).trim().split(/\s+/)[0], email: verification.email, reference: result.reference, acknowledgmentSent: result.acknowledgmentSent });
        return;
      }

      if (result.kind === 'confirmed') {
        form.reset();
        clearDraft();
        setMonth('');
        setDay('');
        setConfirmation(result.confirmation);
        return;
      }

      setBusy('Opening secure payment…');
      const outcome = await payWithPaystack(result.accessCode, result.authorizationUrl);
      if (outcome === 'cancelled') {
        setError('Payment was cancelled. Your details are saved and your place is held for 30 minutes. Press the button again to pay.');
        return;
      }
      setBusy('Confirming your payment…');
      const confirmed = await verifyPayment(result.reference);
      form.reset();
      clearDraft();
      setMonth('');
      setDay('');
      setConfirmation(confirmed);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (submitted) return <SubmissionSuccess {...submitted} eventName={event.name} ticketName={ticket?.name} contactPhone={event.contactPhone} />;

  return (
    <section id="register" className="screen registration" aria-labelledby="registration-title" hidden={hidden}>
      <aside className="registration-intro">
        <a className="back" href="#home">
          Back to the invite
        </a>
        <p className="eyebrow">{t(c.eyebrow)}</p>
        <h2>
          {t(c.title)}
          <br />
          <em>{t(c.titleEmphasis)}</em>
        </h2>
        <p>{lines(c.intro)}</p>
        <div className="registration-photo">
          <img src={c.photo.src} alt={c.photo.alt} width={478} height={569} />
          <span>{t(c.photoCaption)}</span>
        </div>
        <div className="mini-ticket">
          <span className="detail-label">{event.name.toUpperCase()}</span>
          <strong>
            {event.dateLong} · {event.startTime}
          </strong>
          <span>{event.location}</span>
          <div className="ticket-bottom">
            <b>{ticket?.priceLabel ?? event.priceLabel}</b>
            <span>{event.capacity}-person capacity</span>
          </div>
        </div>
        <p className="small-note">{t(c.smallNote)}</p>
      </aside>

      <div className="form-panel">
        <div className="step">
          <span className="step-number">01</span>
          <span>YOUR DETAILS</span>
          <span className="step-next">{t(c.stepNext)}</span>
        </div>
        <h2 id="registration-title" tabIndex={-1}>
          {t(c.formTitle)}
        </h2>
        <p className="form-description">{external ? 'Already paid outside the website? Verify your email and submit your details for organiser approval. Your team and ticket will be issued after approval.' : t(c.formDescription)}</p>

        <form
          ref={formRef}
          id="attendee-form"
          onSubmit={onSubmit}
          onFocusCapture={() => trackAnalytics(event.id, analyticsSource, 'START')}
          onInvalidCapture={() => trackAnalytics(event.id, analyticsSource, 'ATTEMPT')}
          onInput={(e) => {
            setError('');
            saveDraft(e.currentTarget);
          }}
          noValidate={false}
        >
          {!external && <div className="field">
            <label htmlFor="quantity">Number of tickets</label>
            <select id="quantity" name="quantity" value={quantity} disabled={Boolean(busy)} onChange={(e) => setQuantity(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
            </select>
            <p className="field-hint">Your details below are for ticket 1. All tickets will be sent to your verified email.</p>
          </div>}
          <div className="field">
            <label htmlFor="full-name">Full Name</label>
            <input
              id="full-name"
              name="fullName"
              autoComplete="name"
              placeholder="Who’s bringing the good vibes?"
              required
              minLength={2}
              maxLength={100}
              onInput={(e) => e.currentTarget.setCustomValidity('')}
            />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} onChange={() => {
              setVerification({ email: '', token: '' });
              setCodeSentTo('');
              setEmailCode('');
              setVerificationMessage('');
            }} />
            <p className="field-hint">Verify your email before payment so we can send you your ticket.</p>
            {!verification.token && <button type="button" className="button" disabled={verificationBusy || Boolean(busy)} onClick={() => void verifyEmail(false)}>
              {verificationBusy ? 'Please wait…' : codeSentTo ? 'Resend code' : 'Send verification code'}
            </button>}
            {codeSentTo && !verification.token && <div>
              <label htmlFor="email-code">6-digit code sent to {codeSentTo}</label>
              <input id="email-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))} />
              <button type="button" className="button" disabled={verificationBusy || emailCode.length !== 6 || Boolean(busy)} onClick={() => void verifyEmail(true)}>Verify email</button>
            </div>}
            <p role="status" className="field-hint">{verificationMessage}</p>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="phone">
                Phone Number <span>(optional)</span>
              </label>
              <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="e.g. +234 801 234 5678" maxLength={40} />
            </div>
            <div className="field">
              <label htmlFor="gender">Gender</label>
              <select id="gender" name="gender" required defaultValue="">
                <option value="">Select gender</option>
                {GENDERS.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className="birthday-fields">
            <legend>Birthday</legend>
            <p className="field-hint">Month and day only; no birth year is collected.</p>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="birth-month">Birth month</label>
                <select
                  id="birth-month"
                  name="birthMonth"
                  autoComplete="bday-month"
                  required
                  value={month}
                  onChange={(e) => {
                    setMonth(e.target.value);
                    if (Number(day) > daysInMonth(Number(e.target.value))) setDay('');
                  }}
                >
                  <option value="">Select month</option>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="birth-day">Birth day</label>
                <select id="birth-day" name="birthDay" autoComplete="bday-day" required value={day} onChange={(e) => setDay(e.target.value)}>
                  <option value="">Select day</option>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d} disabled={d > maxDay}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p id="birthday-team" className="field-hint" aria-live="polite">
              {birthdayHint}
            </p>
          </fieldset>

          <div className="field">
            <label htmlFor="emergency">
              Emergency Contact <span>(optional)</span>
            </label>
            <input
              id="emergency"
              name="emergencyContact"
              type="tel"
              placeholder="Emergency contact’s phone number"
              maxLength={80}
            />
            <span className="field-hint">Someone we can call if you need help at the event.</span>
          </div>
          <div className="field">
            <label htmlFor="instagram">
              Instagram Handle <span>(optional)</span>
            </label>
            <input
              id="instagram"
              name="instagram"
              placeholder="@your_main_character_energy"
              autoComplete="off"
              maxLength={31}
              pattern="@?[A-Za-z0-9_.]{1,30}"
              title="Use a valid Instagram handle: letters, numbers, periods and underscores."
            />
          </div>

          {!external && Array.from({ length: quantity - 1 }, (_, i) => <GuestFields key={i} index={i} />)}

          {event.tickets.length > 1 ? (
            <fieldset className="ticket-options">
              <legend>Ticket</legend>
              {event.tickets.map((option) => (
                <label key={option.id} className="ticket-option">
                  <input
                    type="radio"
                    name="ticketTypeId"
                    value={option.id}
                    checked={ticketId === option.id}
                    disabled={option.soldOut}
                    onChange={() => setTicketId(option.id)}
                    required
                  />
                  <span className="ticket-option-body">
                    <span className="ticket-option-top">
                      <span>{option.name}</span>
                      <b>{option.priceLabel}</b>
                    </span>
                    {option.description && <small>{option.description}</small>}
                    {option.soldOut && <span className="sold-out">SOLD OUT</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <input type="hidden" name="ticketTypeId" value={ticketId} />
          )}

          {external && <PaymentEvidence currency={event.currency} />}
          <div className="preview-note">
            <strong>Before you book</strong>
            {ticket && (
              <p>
                {external ? ticket.priceLabel : `${quantity} ticket${quantity === 1 ? '' : 's'} · ${totalLabel}`}
                {ticket.description ? ` · ${ticket.name}: ${ticket.description}` : ` · ${ticket.name}`}
              </p>
            )}
            <p>
              {event.dateLong} · {event.timeLabel} · Take-off point: {event.takeOffPoint}. Event destination: {event.destination}.
            </p>
            <p>
              Organiser: <a href={`tel:${event.contactPhone.replace(/\s/g, '')}`}>{event.contactPhone}</a>. {event.refundPolicy}
            </p>
            <p>
              <a href="/privacy">How we use your registration details</a>
            </p>
          </div>
          <div className="field booking-consent">
            <label>
              <input type="checkbox" name="termsAccepted" required /> I understand the no-refund policy and have read how my details will be used.
            </label>
          </div>
          <div className="preview-note">
            <strong>A little heads-up</strong>
            <p>{t(c.headsUp)}</p>
          </div>

          {(error || blocked) && (
            <p id="form-error" role="alert">
              {error || blockedMessage}
            </p>
          )}
          <button className="button primary submit" type="submit" disabled={Boolean(busy || blocked || verificationBusy)}>
            {blocked ?? (busy || (external ? 'Submit for approval' : ticket && ticket.price === 0 ? 'Confirm My Free Place' : `${quantity > 1 ? `Pay for ${quantity} tickets` : t(c.submitLabel)}${ticket ? ` · ${totalLabel}` : ''}`))}
          </button>
          {!external && !blocked && ticket && ticket.price > 0 && <p className="secure-note">🔒 Payments are processed securely by Paystack.</p>}
        </form>
      </div>

      {confirmation && <ConfirmationModal confirmation={confirmation} onClose={closeModal} />}
    </section>
  );
}

function GuestFields({ index }: { index: number }) {
  const [month, setMonth] = useState('');
  const prefix = `guest${index}.`;
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    const draft = readDraft();
    if (!draft) return;
    setMonth(draft[prefix + 'birthMonth'] ?? '');
    // Restore after the birthday options have rendered.
    requestAnimationFrame(() => {
      fieldsetRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((field) => {
        if (draft[field.name] !== undefined) field.value = draft[field.name];
      });
    });
  }, [prefix]);
  return <fieldset ref={fieldsetRef} className="birthday-fields">
    <legend>Guest {index + 2}</legend>
    <p className="field-hint">This guest receives their own ticket and tribe assignment.</p>
    <div className="field">
      <label htmlFor={prefix + 'email'}>Email <span>(optional)</span></label>
      <input id={prefix + 'email'} name={prefix + 'email'} type="email" maxLength={254} placeholder="guest@example.com" />
      <p className="field-hint">We’ll send this guest their own ticket here. No verification needed. You’ll still receive all tickets at your verified email.</p>
    </div>
    {GUEST_TEXT_FIELDS.map(({ key, label, type, required, minLength, maxLength }) => <div className="field" key={key}>
      <label htmlFor={prefix + key}>{label}{!required && <> <span>(optional)</span></>}</label>
      <input id={prefix + key} name={prefix + key} required={required} type={type} minLength={minLength} maxLength={maxLength} />
    </div>)}
    <div className="field"><label htmlFor={prefix + 'gender'}>Gender</label><select id={prefix + 'gender'} name={prefix + 'gender'} required defaultValue=""><option value="">Select gender</option>{GENDERS.map((g) => <option key={g}>{g}</option>)}</select></div>
    <div className="form-grid">
      <div className="field"><label htmlFor={prefix + 'birthMonth'}>Birth month</label><select id={prefix + 'birthMonth'} name={prefix + 'birthMonth'} required value={month} onChange={(e) => setMonth(e.target.value)}><option value="">Select month</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></div>
      <div className="field"><label htmlFor={prefix + 'birthDay'}>Birth day</label><select id={prefix + 'birthDay'} name={prefix + 'birthDay'} required defaultValue=""><option value="">Select day</option>{Array.from({ length: month ? daysInMonth(Number(month)) : 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></div>
    </div>
  </fieldset>;
}

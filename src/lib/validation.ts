import { z } from 'zod';
import { daysInMonth } from './zodiac';

const stripInvisible = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '').replace(/\u00A0/g, ' ').trim()
    : value;

const optionalContact = (max: number, label: string) =>
  z.preprocess(
    stripInvisible,
    z.string().max(max, `${label} must be ${max} characters or fewer.`).optional().default(''),
  );

export const GENDERS = ['Female', 'Male', 'Non-binary', 'Self-described', 'Prefer not to say'] as const;

export const registrationSchema = z
  .object({
    ticketTypeId: z.string().min(1, 'Choose a ticket.'),
    fullName: z.string().trim().min(2, 'Please enter your name.').max(100),
    email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(254)),
    phone: optionalContact(40, 'Phone number'),
    gender: z.enum(GENDERS, { message: 'Select your gender.' }),
    birthMonth: z.coerce.number().int().min(1).max(12),
    birthDay: z.coerce.number().int().min(1).max(31),
    emergencyContact: optionalContact(80, 'Emergency contact'),
    instagram: z
      .string()
      .trim()
      .regex(/^@?[A-Za-z0-9_.]{1,30}$/, 'Use a valid Instagram handle: letters, numbers, periods and underscores.')
      .optional()
      .or(z.literal('').transform(() => undefined)),
    termsAccepted: z.union([z.literal('on'), z.literal(true)], { message: 'Please accept the no-refund policy.' }),
  })
  .refine((v) => v.birthDay <= daysInMonth(v.birthMonth), { message: 'Choose a valid birthday.', path: ['birthDay'] });

export type RegistrationInput = z.infer<typeof registrationSchema>;

// One verified buyer pays for up to ten individually assigned guests.
export const bookingSchema = registrationSchema.safeExtend({
  guests: z.array(z.object(registrationSchema.shape).omit({ ticketTypeId: true, termsAccepted: true }).extend({ email: z.union([registrationSchema.shape.email, z.literal('')]).optional() }).refine((v) => v.birthDay <= daysInMonth(v.birthMonth), { message: 'Choose a valid guest birthday.', path: ['birthDay'] })).max(9).default([]),
});
export type BookingInput = z.infer<typeof bookingSchema>;

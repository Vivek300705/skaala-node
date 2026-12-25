export type BookingStatus = "confirmed" | "pending" | "cancelled" | "no_show" | "completed";

export interface Booking {
  id: string;
  attendee_name: string | null;
  attendee_email: string | null;
  attendee_phone: string | null;
  service_id: string | null;
  service_name: string | null;
  staff_id: string | null;
  staff_name: string | null;
  start_time: string | null;
  end_time: string | null;
  status: BookingStatus | null;
  price: number;
  currency: string;
  payment_status: string | null;
  notes: string | null;
  contact_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface NewBooking {
  service_id: string;
  /** ISO 8601 with a time zone offset, such as "2027-01-15T10:00:00Z". */
  start_time: string;
  /** Worked out from the service when left out. */
  end_time?: string;
  /** Chosen by Skaala when left out. */
  staff_id?: string;
  /** IANA name, such as "Europe/Stockholm". */
  time_zone?: string;
  /** At most 1000 characters. */
  notes?: string;
  /** An existing contact, or use `contact` for a new one. */
  contact_id?: string;
  contact?: { name: string; email?: string; phone?: string };
  attendee_name?: string;
  attendee_email?: string;
  attendee_phone?: string;
}

/** Skaala's API file does not describe these, so only the fields its docs show are named. */
export interface Contact {
  id: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  [field: string]: unknown;
}
export interface NewContact {
  name?: string;
  email?: string;
  phone?: string;
  [field: string]: unknown;
}
export interface Call {
  id: string;
  [field: string]: unknown;
}
export interface Service {
  id: string;
  [field: string]: unknown;
}
export interface Webhook {
  id: string;
  [field: string]: unknown;
}

/** The list the live API gave on 26 December 2026. `webhookEvents()` reads it again. */
export type WebhookEvent =
  | "booking.created" | "booking.updated" | "booking.cancelled" | "booking.completed" | "booking.no_show"
  | "contact.created" | "contact.updated"
  | "call.completed" | "call.action_detected" | "call.question_answered" | "call.question_unanswered"
  | "payment.received" | "payment.failed" | "payment.refunded"
  | "offer.accepted" | "offer.declined"
  | "feedback.received" | "review.created";

export interface ListQuery {
  /** Items in one page, at most 100. */
  per_page?: number;
}

export class SkaalaError extends Error {
  /** HTTP status. Undefined when there was no answer. */
  status?: number;
  /** Skaala's own code, such as "validation_error", or one of: no_answer, unreadable. */
  code?: string;
  /** What is wrong with each field. */
  fields?: Record<string, string>;
  /** True when the change may have been made anyway. */
  unsure?: boolean;
  body?: any;
  /** Seconds. */
  retryAfter?: number;
}

export interface ClientOptions {
  apiKey: string;
  baseUrl?: string;
  /** Milliseconds for one try. */
  timeout?: number;
  maxRetries?: number;
  /** Milliseconds before the first repeat. It doubles each time. */
  retryDelay?: number;
}

export class Skaala {
  constructor(options: ClientOptions);
  /** The team this key belongs to. */
  me(): Promise<any>;

  /** Every booking, page after page. */
  bookings(query?: ListQuery): AsyncGenerator<Booking, void, void>;
  getBooking(id: string): Promise<Booking>;
  /** Never sent twice: after a lost answer the error has `unsure: true`. */
  createBooking(booking: NewBooking): Promise<Booking>;
  updateBooking(id: string, changes: Partial<NewBooking>): Promise<Booking>;
  cancelBooking(id: string): Promise<Booking>;

  /** Every contact, page after page. */
  contacts(query?: ListQuery): AsyncGenerator<Contact, void, void>;
  getContact(id: string): Promise<Contact>;
  createContact(contact: NewContact): Promise<Contact>;
  updateContact(id: string, changes: NewContact): Promise<Contact>;

  /** Every call, page after page. */
  calls(query?: ListQuery): AsyncGenerator<Call, void, void>;
  getCall(id: string): Promise<Call>;

  /** Every service, page after page. */
  services(query?: ListQuery): AsyncGenerator<Service, void, void>;

  /** Every webhook subscription, page after page. */
  webhooks(query?: ListQuery): AsyncGenerator<Webhook, void, void>;
  getWebhook(id: string): Promise<Webhook>;
  createWebhook(webhook: { url: string; events: WebhookEvent[] }): Promise<Webhook>;
  deleteWebhook(id: string): Promise<unknown>;
  /** The events a webhook can ask for. */
  webhookEvents(): Promise<{ id: string; category: string; action: string; label: string }[]>;
}

# Skaala for Node (unofficial sample)

A typed Node client for the [Skaala](https://www.skaala.ai) API: bookings, contacts, calls, services and webhooks. One file, no dependencies, Node 18 or later. Built from the public docs by Vivek Kumar Sulaniya. Not affiliated with Skaala.

```
npm install github:Vivek300705/skaala-node
```

```js
import { Skaala } from "skaala-node";

const skaala = new Skaala({ apiKey: process.env.SKAALA_API_KEY });

const booking = await skaala.createBooking({
  service_id: "svc_abc123",
  start_time: "2027-01-15T10:00:00Z",
  contact: { name: "Anna Svensson", phone: "+46701234567" },
});
console.log(booking.id, booking.status);

for await (const { start_time, attendee_name } of skaala.bookings()) console.log(start_time, attendee_name);
```

`bookings`, `contacts`, `calls`, `services` and `webhooks` walk every page. The other methods are `me`, `getBooking`, `updateBooking`, `cancelBooking`, `getContact`, `createContact`, `updateContact`, `getCall`, `getWebhook`, `createWebhook`, `deleteWebhook` and `webhookEvents`.

## Lost answers

Skaala's docs give no idempotency key, so a change is never sent twice by itself. If the answer is lost, the error says so:

```js
import { Skaala, SkaalaError } from "skaala-node";

const skaala = new Skaala({ apiKey: process.env.SKAALA_API_KEY });
try {
  await skaala.createBooking({ service_id: "svc_abc123", start_time: "2027-01-15T10:00:00Z", contact: { name: "Anna Svensson" } });
} catch (error) {
  if (!(error instanceof SkaalaError)) throw error;
  if (error.unsure) console.log("It may be booked. Look in skaala.bookings() before trying again.");
  else console.log(error.code, error.fields);
}
```

Reads are repeated after a lost answer. A 429 is tried again after the `retry_after` that Skaala sends, for up to a minute.

## Webhooks

```js
import { Skaala } from "skaala-node";

const skaala = new Skaala({ apiKey: process.env.SKAALA_API_KEY });
await skaala.createWebhook({ url: "https://yourcompany.com/webhooks/skaala", events: ["booking.created", "call.completed"] });
```

Skaala's webhook page links to a section on checking signatures that is not there yet, so this client has no signature check.

## What is tested

`npm test` runs against a local stand-in. `SKAALA_LIVE=1 npm test` also reads the public list of webhook events from the real API and checks that it refuses a made-up key. It has not been run with a real key, so no booking was made. Skaala's API file describes bookings only. Contacts, calls, services and webhooks are typed loosely for that reason.

MIT licence.

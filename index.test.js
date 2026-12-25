import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { Skaala } from "./index.js";

/** Runs one test against a local stand-in for Skaala. Each answer is [status, body, headers] or null for a lost one. */
async function skaala(answers, run) {
  const calls = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    calls.push({ method: req.method, url: req.url, headers: req.headers, body: body && JSON.parse(body) });
    const answer = answers.shift();
    if (!answer) return req.socket.destroy();
    const [status, content, headers] = answer;
    res.writeHead(status, { "content-type": "application/json", ...headers }).end(typeof content === "string" ? content : JSON.stringify(content));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try {
    await run(new Skaala({ apiKey: "sk_live_test", baseUrl: `http://127.0.0.1:${server.address().port}`, retryDelay: 1 }), calls);
  } finally {
    server.close();
  }
}
const booking = { service_id: "svc_abc123", start_time: "2027-01-15T10:00:00Z", contact: { name: "Anna Svensson" } };

test("createBooking sends the booking and gives back what is in data", () =>
  skaala([[201, { data: { id: "bk_1", status: "confirmed" } }]], async (client, calls) => {
    assert.deepEqual(await client.createBooking(booking), { id: "bk_1", status: "confirmed" });
    assert.deepEqual([calls[0].method, calls[0].url, calls[0].headers.authorization], ["POST", "/bookings", "Bearer sk_live_test"]);
    assert.deepEqual(calls[0].body, booking);
  }));

test("a booking whose answer was lost is never sent again", async () => {
  for (const answer of [null, [500, { error: "internal", message: "oops" }], [200, "<html>"]])
    await skaala([answer], async (client, calls) => {
      await assert.rejects(client.createBooking(booking), { name: "SkaalaError", unsure: true });
      assert.equal(calls.length, 1);
    });
});

test("no other change is sent again either", async () => {
  for (const change of [(c) => c.updateBooking("bk_1", { notes: "x" }), (c) => c.cancelBooking("bk_1"), (c) => c.createContact({ name: "A" }), (c) => c.updateContact("c1", { name: "A" }), (c) => c.createWebhook({ url: "https://a.example", events: [] }), (c) => c.deleteWebhook("w1")])
    await skaala([null], async (client, calls) => {
      await assert.rejects(change(client), { unsure: true, code: "no_answer" });
      assert.equal(calls.length, 1);
    });
});

test("a booking refused with 429 is sent again after the wait Skaala names", () =>
  skaala([[429, { error: "rate_limit_exceeded", message: "Try again", retry_after: 0.2 }], [201, { data: { id: "bk_1" } }]], async (client, calls) => {
    const start = Date.now();
    assert.equal((await client.createBooking(booking)).id, "bk_1");
    assert.equal(calls.length, 2);
    assert.ok(Date.now() - start >= 190);
  }));

test("a wait of more than a minute is given back as an error", () =>
  skaala([[429, { error: "rate_limit_exceeded", message: "Try again", retry_after: 90 }]], (client) => assert.rejects(client.me(), { status: 429, retryAfter: 90 })));

test("a refusal names the wrong fields", () =>
  skaala([[400, { error: "validation_error", message: "Invalid request parameters", fields: { start_time: "Must be a valid ISO 8601 datetime" } }]], async (client, calls) => {
    await assert.rejects(client.createBooking(booking), { status: 400, code: "validation_error", unsure: false, fields: { start_time: "Must be a valid ISO 8601 datetime" } });
    assert.equal(calls.length, 1);
  }));

test("lists walk every page, repeat a lost one and give an item once", () =>
  skaala([[200, { data: [{ id: "1" }, { id: "2" }], meta: { has_more: true } }], null, [200, { data: [{ id: "2" }, { id: "3" }], meta: { has_more: false } }]], async (client, calls) => {
    const ids = [];
    for await (const { id } of client.bookings()) ids.push(id);
    assert.deepEqual(ids, ["1", "2", "3"]);
    assert.deepEqual(calls.map((c) => c.url), ["/bookings?per_page=100&page=1", "/bookings?per_page=100&page=2", "/bookings?per_page=100&page=2"]);
  }));

test("an id cannot leave its path", () =>
  skaala([[200, { data: {} }]], async (client, calls) => {
    await client.getBooking("a/../b?c");
    assert.equal(calls[0].url, "/bookings/a%2F..%2Fb%3Fc");
    assert.throws(() => client.cancelBooking(".."), TypeError);
    assert.throws(() => client.getCall(undefined), TypeError);
  }));

test("a key that cannot be sent is refused without showing it", () => {
  for (const apiKey of ["sk_live_secret\n", "sk live secret", "sk_live_sécret"]) assert.throws(() => new Skaala({ apiKey }), (error) => error instanceof TypeError && !/s.cret/.test(error.message));
  assert.throws(() => new Skaala(), /needs an apiKey/);
});

test("the live API lists its events and refuses a made-up key", { skip: !process.env.SKAALA_LIVE }, async () => {
  const client = new Skaala({ apiKey: "sk_live_not_a_real_key" });
  assert.ok((await client.webhookEvents()).some((event) => event.id === "booking.created"));
  await assert.rejects(client.me(), { status: 401, code: "unauthorized" });
});

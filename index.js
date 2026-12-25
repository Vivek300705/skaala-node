import { setTimeout as sleep } from "node:timers/promises";

const MAX_WAIT_MS = 60_000;

export class SkaalaError extends Error {
  constructor(message, { status, code, fields, unsure, body, retryAfter, cause } = {}) {
    super(message, { cause });
    this.name = "SkaalaError";
    this.status = status; // undefined when there was no answer
    this.code = code; // Skaala's own code, such as "validation_error"
    this.fields = fields; // what is wrong with each field
    this.unsure = unsure; // true when the change may have been made anyway
    this.body = body;
    this.retryAfter = retryAfter; // seconds
  }
}

const segment = (id) => {
  const text = String(id ?? "");
  if (!text || text === "." || text === "..") throw new TypeError("The id is missing or not usable in a path");
  return encodeURIComponent(text);
};

export class Skaala {
  #key;
  #options;

  constructor({ apiKey, ...options } = {}) {
    if (!apiKey) throw new TypeError("Skaala needs an apiKey");
    // fetch would print a key it cannot send, so it is refused here without showing it.
    if (!/^[\x21-\x7e]+$/.test(apiKey)) throw new TypeError("The Skaala key has a space, line break or other character that cannot be sent");
    this.#key = apiKey;
    this.#options = { baseUrl: "https://www.skaala.ai/api/v1", timeout: 30_000, maxRetries: 3, retryDelay: 1000, ...options };
  }

  /** The team this key belongs to. */
  me() {
    return this.#request("GET", "/me");
  }

  /** Every booking, page after page. */
  bookings(query) {
    return this.#list("/bookings", query);
  }
  getBooking(id) {
    return this.#request("GET", `/bookings/${segment(id)}`);
  }
  /** Never sent twice: after a lost answer the error has `unsure: true`. */
  createBooking(booking) {
    return this.#request("POST", "/bookings", { body: booking });
  }
  updateBooking(id, changes) {
    return this.#request("PUT", `/bookings/${segment(id)}`, { body: changes });
  }
  cancelBooking(id) {
    return this.#request("POST", `/bookings/${segment(id)}/cancel`, { body: {} });
  }

  /** Every contact, page after page. */
  contacts(query) {
    return this.#list("/contacts", query);
  }
  getContact(id) {
    return this.#request("GET", `/contacts/${segment(id)}`);
  }
  createContact(contact) {
    return this.#request("POST", "/contacts", { body: contact });
  }
  updateContact(id, changes) {
    return this.#request("PUT", `/contacts/${segment(id)}`, { body: changes });
  }

  /** Every call, page after page. */
  calls(query) {
    return this.#list("/calls", query);
  }
  getCall(id) {
    return this.#request("GET", `/calls/${segment(id)}`);
  }

  /** Every service, page after page. */
  services(query) {
    return this.#list("/services", query);
  }

  /** Every webhook subscription, page after page. */
  webhooks(query) {
    return this.#list("/webhooks", query);
  }
  getWebhook(id) {
    return this.#request("GET", `/webhooks/${segment(id)}`);
  }
  createWebhook(webhook) {
    return this.#request("POST", "/webhooks", { body: webhook });
  }
  deleteWebhook(id) {
    return this.#request("DELETE", `/webhooks/${segment(id)}`);
  }
  /** The events a webhook can ask for. */
  webhookEvents() {
    return this.#request("GET", "/webhooks/events");
  }

  async *#list(path, query = {}) {
    const seen = new Set(); // something new during the walk moves the others to the next page
    for (let page = 1; ; page++) {
      const { data, meta } = await this.#request("GET", path, { query: { per_page: 100, ...query, page }, whole: true });
      if (!Array.isArray(data)) throw new SkaalaError("Skaala did not answer with a list", { status: 200, code: "unreadable" });
      for (const item of data) if (!seen.has(item.id)) seen.add(item.id), yield item;
      if (!data.length || !meta?.has_more) return;
    }
  }

  async #request(method, path, { query = {}, body, whole } = {}) {
    const { baseUrl, maxRetries, retryDelay } = this.#options;
    const url = new URL(baseUrl + path);
    for (const [name, value] of Object.entries(query)) if (value != null) url.searchParams.set(name, value);
    const headers = { authorization: `Bearer ${this.#key}`, accept: "application/json" };
    if (body !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(body);
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const answer = await this.#once(url, { method, headers, body });
        return whole ? answer ?? {} : answer?.data ?? answer;
      } catch (error) {
        const lost = !error.status || error.status >= 500 || error.code === "unreadable";
        error.unsure = lost && method !== "GET";
        const wait = Math.max(retryDelay * 2 ** attempt * (0.5 + Math.random() / 2), (error.retryAfter ?? 0) * 1000);
        // Skaala has no idempotency key, so only reads are repeated, and what a 429 refused.
        if (!(error.status === 429 || (lost && method === "GET")) || attempt >= maxRetries || wait > MAX_WAIT_MS) throw error;
        await sleep(wait);
      }
    }
  }

  async #once(url, init) {
    let response, text;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(this.#options.timeout) });
      text = await response.text(); // read here, so an answer that breaks off counts as lost
    } catch (cause) {
      throw new SkaalaError(`No answer from Skaala: ${cause.message}`, { code: "no_answer", cause });
    }
    const { status, headers, ok } = response;
    let body = text;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch (cause) {
      if (ok) throw new SkaalaError("Skaala answered with something that is not JSON", { status, code: "unreadable", body, cause });
    }
    if (ok) return body;
    throw new SkaalaError(`Skaala answered ${status}: ${body?.message ?? response.statusText}`, {
      status,
      code: body?.error,
      fields: body?.fields ?? undefined,
      body,
      retryAfter: Number(body?.retry_after ?? headers.get("retry-after")) || undefined,
    });
  }
}

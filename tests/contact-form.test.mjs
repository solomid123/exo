import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../script.js", import.meta.url), "utf8");
const html = await readFile(new URL("../contact.html", import.meta.url), "utf8");
const fn = await readFile(new URL("../supabase/functions/send-contact/index.ts", import.meta.url), "utf8");
const fixture = {
  name: " Équipe fictive ", email: "test@example.invalid", company: "Usine fictive", phone: "poste test",
  industry: "Autre", project: "CAO / plans", message: "Essai local A\nEssai local B", website: ""
};
const response = (body, status = 200) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

function element(props = {}) {
  const listeners = new Map();
  return {
    textContent: "", ...props,
    addEventListener(type, fn) { listeners.set(type, fn); },
    fire(type, event) { return listeners.get(type)?.(event); }
  };
}

// Exercise the real page script without access to the network, mail, console or system clipboard.
function page(reply, options = {}) {
  const h = { values: { ...fixture }, requests: [], logs: 0, navigations: 0, resets: 0, confirmations: 0, valid: true, timers: new Map() };
  const submit = element({ disabled: false, textContent: "Envoyer le message" });
  const status = element();
  const form = element({
    hidden: true,
    querySelector: s => ({ 'button[type="submit"]': submit, "[data-form-status]": status })[s],
    reportValidity: () => h.valid,
    elements: { namedItem: k => ({ focus() { h.focused = k; } }) },
    reset() { h.resets++; h.values = Object.fromEntries(Object.keys(fixture).map(k => [k, ""])); }
  });
  const nodes = { "[data-mail-form]": form };
  const navigate = () => { h.navigations++; };
  const location = { set href(_) { navigate(); }, assign: navigate, replace: navigate };
  let timerID = 0;
  const context = {
    document: { addEventListener() {}, querySelector: s => nodes[s], createElement: () => ({ click: navigate }), location },
    window: { matchMedia: () => ({ matches: true }), open: navigate, location, confirm() { h.confirmations++; return true; } },
    navigator: {},
    console: new Proxy({}, { get: () => () => { h.logs++; } }),
    FormData: class extends Map { constructor() { super(Object.entries(h.values)); } },
    AbortController, setTimeout(fn, ms) { h.timers.set(++timerID, { fn, ms }); return timerID; },
    clearTimeout(id) { h.timers.delete(id); },
    fetch(url, init) { h.requests.push({ url, init }); return reply(init); }, ...options
  };
  vm.runInNewContext(source + "\nwireContactForm();", context);
  return Object.assign(h, {
    form, button: submit, status,
    submit() {
      let prevented = false;
      const task = form.fire("submit", { preventDefault() { prevented = true; } });
      assert.ok(prevented, "native form submission must be stopped");
      return task;
    }
  });
}

function checkIdle(h, requests) {
  assert.equal(h.button.disabled, false);
  assert.equal(h.button.textContent, "Envoyer le message");
  assert.equal(h.timers.size, 0);
  assert.equal(h.requests.length, requests);
  assert.equal(h.navigations, 0);
  assert.equal(h.logs, 0);
  assert.equal(h.confirmations, 0);
}

test("the form needs script, has a honeypot and a no-script address, and the manual e-mail fallback is gone", () => {
  assert.ok(/<form\b[^>]*data-mail-form[^>]*method="post"[^>]*hidden[^>]*>/.test(html));
  assert.ok(!/<form\b[^>]*action="javascript:/.test(html));
  assert.ok(/<\/form>\s*<noscript>[\s\S]*?projets@exomaintenance\.fr[\s\S]*?<\/noscript>/.test(html));
  assert.ok(!html.includes("Envoyer par e-mail") && !html.includes("data-copy-message") && !html.includes("Copier le message"));
  assert.ok(!source.includes("non confirmé") && !source.includes("doublon"));
  assert.ok(!/href="mailto:[^"]*\?/.test(html));
  assert.ok(html.includes('role="status" data-form-status'));
  assert.ok(/aria-hidden="true">\s*Site web[^<]*<input type="text" name="website" tabindex="-1" autocomplete="off"/.test(html));
  const h = page(() => {}, { fetch: undefined });
  assert.ok(h.form.hidden);
  checkIdle(h, 0);
});

test("no private sending key is ever shipped in the site or the repository code", () => {
  for (const text of [source, html, fn]) assert.ok(!/\bre_[A-Za-z0-9_]{20,}/.test(text));
  assert.ok(fn.includes('Deno.env.get("RESEND_API_KEY")'));
});

test("HTTP 200 + ok: true is a success; all fields travel as JSON to the send-contact function", async () => {
  const h = page(() => response({ ok: true, emailed: true, stored: true }));
  h.values.website = "synthetic-trap";
  const before = { ...h.values };
  assert.equal(h.form.hidden, false);
  checkIdle(h, 0);
  await h.submit();
  assert.equal(h.resets, 1);
  assert.match(h.status.textContent, /bien été envoyé/);
  const { url, init } = h.requests[0], target = new URL(url), data = JSON.parse(init.body);
  assert.ok(target.protocol === "https:" && target.hostname === "lkobagmpbemasaknbexw.supabase.co");
  assert.ok(target.pathname === "/functions/v1/send-contact" && !target.search && !target.hash);
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.equal(init.headers["Content-Type"], "application/json");
  assert.match(init.headers.apikey, /^sb_publishable_/);
  for (const k of ["name", "email", "company", "phone", "industry", "project", "message"]) assert.equal(data[k], before[k].trim(), `serialized field: ${k}`);
  assert.equal(data.website, "synthetic-trap");
  checkIdle(h, 1);
});

test("the function never answers a received request with an error field the page would read as a failure", () => {
  const okReplies = fn.match(/json\(\{ ok: true[^}]*\}/g) || [];
  assert.ok(okReplies.length >= 2);
  for (const reply of okReplies) assert.ok(!/\berror\b/.test(reply), reply);
});

test("a request saved but not yet e-mailed still counts as received", async () => {
  const h = page(() => response({ ok: true, emailed: false, stored: true }));
  await h.submit();
  assert.equal(h.resets, 1);
  assert.match(h.status.textContent, /bien été envoyé/);
});

for (const [name, reply] of [
  ["explicit failure", () => response({ ok: false, error: "send_failed" }, 502)],
  ["validation refusal", () => response({ ok: false, error: "invalid_fields" }, 422)],
  ["rate limit", () => response({ ok: false, error: "rate_limited" }, 429)],
  ["positive flag with an error", () => response({ ok: true, error: "private-provider-diagnostic" })],
  ["non-2xx despite positive flag", () => response({ ok: true }, 503)],
  ["missing acknowledgement", () => response({})],
  ["string flag", () => response({ ok: "true" })],
  ["null JSON", () => response(null)],
  ["malformed JSON", () => ({ ok: true, json() { throw SyntaxError("private-provider-diagnostic"); } })],
  ["lost response", () => Promise.reject(TypeError("private-provider-diagnostic"))]
]) {
  test(`${name}: keep the entries, show a short retry message, no disclosure`, async () => {
    const h = page(reply);
    await h.submit();
    assert.equal(h.resets, 0);
    assert.ok(JSON.stringify(h.values) === JSON.stringify(fixture));
    assert.match(h.status.textContent, /n’a pas abouti.*saisie est conservée/);
    assert.ok(!h.status.textContent.includes("private-provider-diagnostic"));
    checkIdle(h, 1);
  });
}

test("native validation and whitespace-only required fields do not make a request", async () => {
  const h = page(() => response({ ok: true }));
  h.valid = false;
  await h.submit();
  h.valid = true;
  h.values.message = " \n ";
  await h.submit();
  assert.equal(h.focused, "message");
  assert.match(h.status.textContent, /Renseignez/);
  assert.equal(h.resets, 0);
  checkIdle(h, 0);
});

test("a second submit while awaiting a response cannot send again or clear newer edits", async () => {
  let resolve;
  const h = page(() => new Promise(r => { resolve = r; }));
  const pending = h.submit();
  assert.ok(h.button.disabled);
  await h.submit();
  assert.equal(h.requests.length, 1);
  h.values.message += " modifié";
  resolve(response({ ok: true }));
  await pending;
  assert.equal(h.resets, 0);
  assert.match(h.status.textContent, /modifications/);
  checkIdle(h, 1);
});

test("a stalled response is cut off after 20 s and the visitor can simply resend", async () => {
  let started;
  const reading = new Promise(r => { started = r; });
  const h = page(({ signal }) => h.requests.length > 1 ? response({ ok: true }) : ({
    ok: true, json() {
      started();
      return new Promise((_, reject) => signal.addEventListener("abort", () => reject(Error()), { once: true }));
    }
  }));
  const pending = h.submit();
  await reading;
  const [cutoff] = h.timers.values();
  assert.equal(cutoff.ms, 20000);
  cutoff.fn();
  await pending;
  assert.ok(h.requests[0].init.signal.aborted);
  assert.match(h.status.textContent, /n’a pas abouti/);
  assert.ok(JSON.stringify(h.values) === JSON.stringify(fixture));
  checkIdle(h, 1);
  await h.submit();
  assert.equal(h.resets, 1);
  assert.match(h.status.textContent, /bien été envoyé/);
  checkIdle(h, 2);
});

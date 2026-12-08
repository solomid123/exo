import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../script.js", import.meta.url), "utf8");
const html = await readFile(new URL("../contact.html", import.meta.url), "utf8");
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
function page(reply, { clipboard = true, copyDenied = false, legacyMarkup = false, ...options } = {}) {
  const h = {
    values: { ...fixture }, requests: [], writes: [], logs: 0, navigations: 0, resets: 0,
    confirmations: 0, consent: false, valid: true, timers: new Map()
  };
  const submit = element({ disabled: false, textContent: "Envoyer le message" });
  const copy = element({ hidden: true });
  const status = element(), copyStatus = element();
  const form = element({
    hidden: true,
    querySelector: s => ({ 'button[type="submit"]': submit, "[data-form-status]": status })[s],
    reportValidity: () => h.valid,
    elements: { namedItem: k => ({ focus() { h.focused = k; } }) },
    reset() { h.resets++; h.values = Object.fromEntries(Object.keys(fixture).map(k => [k, ""])); }
  });
  const nodes = { "[data-mail-form]": form };
  if (!legacyMarkup) Object.assign(nodes, { "[data-copy-message]": copy, "[data-copy-status]": copyStatus });
  const navigate = () => { h.navigations++; };
  const location = { set href(_) { navigate(); }, assign: navigate, replace: navigate };
  let timerID = 0;
  const context = {
    document: { addEventListener() {}, querySelector: s => nodes[s], createElement: () => ({ click: navigate }), location },
    window: { matchMedia: () => ({ matches: true }), open: navigate, location, confirm() { h.confirmations++; return h.consent; } },
    navigator: { clipboard: clipboard && { async writeText(text) { if (copyDenied) throw Error(); h.writes.push(text); } } },
    console: new Proxy({}, { get: () => () => { h.logs++; } }),
    FormData: class extends Map { constructor() { super(Object.entries(h.values)); } },
    AbortController, setTimeout(fn, ms) { h.timers.set(++timerID, { fn, ms }); return timerID; },
    clearTimeout(id) { h.timers.delete(id); },
    fetch(url, init) { h.requests.push({ url, init }); return reply(init); }, ...options
  };
  vm.runInNewContext(source + "\nwireContactForm();", context);
  return Object.assign(h, {
    form, button: submit, copy, status, copyStatus,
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
  assert.equal(h.writes.length, 0);
}

test("the static mail route needs no script, never serializes a draft, and has a visible address", () => {
  assert.ok(/<form\b[^>]*data-mail-form[^>]*method="post"[^>]*hidden[^>]*>/.test(html));
  assert.ok(!/<form\b[^>]*action="javascript:/.test(html));
  assert.ok(/<\/form>[\s\S]*?<h3>Envoyer par e-mail<\/h3>[\s\S]*?<noscript>[\s\S]*?projets@exomaintenance\.fr/.test(html));
  assert.ok(/<a href="mailto:projets@exomaintenance\.fr">Ouvrir ma messagerie<\/a>/.test(html));
  assert.ok(!/href="mailto:[^"]*\?/.test(html));
  assert.ok(/<button type="button" data-copy-message hidden>/.test(html));
  for (const attr of ["data-form-status", "data-copy-status"]) assert.ok(html.includes(`role="status" ${attr}`));
  assert.ok(/aria-hidden="true">\s*Site web[^<]*<input type="text" name="website" tabindex="-1" autocomplete="off"/.test(html));
  const h = page(() => {}, { fetch: undefined });
  assert.ok(h.form.hidden && h.copy.hidden);
  checkIdle(h, 0);
});

test("FormSubmit's string acknowledgement is accepted and its string refusal is reported", async () => {
  const ok = page(() => response({ success: "true", message: "The form was submitted successfully." }));
  await ok.submit();
  assert.equal(ok.resets, 1);
  assert.match(ok.status.textContent, /acceptée par le service/);
  const refused = page(() => response({ success: "false", message: "This form needs Activation." }));
  await refused.submit();
  assert.equal(refused.resets, 0);
  assert.match(refused.status.textContent, /signalé un échec/);
});

for (const flag of ["ok", "success"]) {
  test(`HTTP 2xx + explicit ${flag}: true acknowledges the request; current and legacy fields travel in JSON only`, async () => {
    const h = page(() => response({ [flag]: true, error: null }, 202));
    if (flag === "ok") { h.values.project = ""; h.values.website = "synthetic-trap"; }
    const before = { ...h.values };
    assert.equal(h.form.hidden, false);
    checkIdle(h, 0);
    await h.submit();
    assert.equal(h.resets, 1);
    assert.match(h.status.textContent, /acceptée par le service/);
    const { url, init } = h.requests[0], target = new URL(url), data = JSON.parse(init.body);
    assert.ok(target.protocol === "https:" && target.hostname === "formsubmit.co");
    assert.ok(target.pathname === "/ajax/contact@exomaintenance.fr" && !target.search && !target.hash);
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.ok(JSON.stringify(init.headers) === JSON.stringify({ "Content-Type": "application/json", Accept: "application/json" }));
    const sent = { name: "Nom", email: "email", company: "Entreprise", phone: "Téléphone", industry: "Secteur", project: "Type de projet", message: "Message" };
    for (const [k, label] of Object.entries(sent)) assert.ok(data[label] === before[k].trim(), `serialized field: ${k}`);
    assert.ok(data._honey === before.website);
    assert.ok(data._subject.includes(before.project || "Demande de devis") && data._template === "table" && data._captcha === "false");
    checkIdle(h, 1);
  });
}

for (const [name, reply, rejected] of [
  ["explicit rejection", () => response({ success: false }), true],
  ["HTTP rejection with an error", () => response({ error: "private-provider-diagnostic" }, 422), true],
  ["positive and negative flags", () => response({ ok: true, success: false })],
  ["inverted conflicting flags", () => response({ success: true, ok: false })],
  ["positive flag and explicit error", () => response({ success: true, error: "private-provider-diagnostic" })],
  ["non-2xx despite positive flag", () => response({ ok: true }, 503)],
  ["upstream error after possible processing", () => response({ error: "private-provider-diagnostic" }, 502)],
  ["HTTP timeout", () => response({ ok: false }, 408)],
  ["HTTP conflict", () => response({ error: "private-provider-diagnostic" }, 409)],
  ["missing acknowledgement", () => response({})],
  ["non-boolean flag", () => response({ success: "yes" })],
  ["null JSON", () => response(null)],
  ["malformed JSON", () => ({ ok: true, json() { throw SyntaxError("private-provider-diagnostic"); } })],
  ["lost response", () => Promise.reject(TypeError("private-provider-diagnostic"))]
]) {
  test(`${name}: retain entries without retry, disclosure or mail launch`, async () => {
    const h = page(reply);
    await h.submit();
    assert.equal(h.resets, 0);
    assert.ok(JSON.stringify(h.values) === JSON.stringify(fixture));
    assert.match(h.status.textContent, rejected ? /signalé un échec/ : /non confirmé.*doublon/);
    assert.ok(!h.status.textContent.includes("private-provider-diagnostic"));
    checkIdle(h, 1);
  });
}

test("missing optional copy controls cannot break primary submission during a rollout", async () => {
  const h = page(() => response({ success: true }), { legacyMarkup: true });
  delete h.values.website;
  await h.submit();
  assert.ok(JSON.parse(h.requests[0].init.body)._honey === "");
  assert.equal(h.resets, 1);
  checkIdle(h, 1);
});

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

test("the cutoff includes a stalled response body; resending requires an explicit choice", async () => {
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
  assert.equal(cutoff.ms, 15000);
  cutoff.fn();
  await pending;
  assert.ok(h.requests[0].init.signal.aborted);
  assert.match(h.status.textContent, /non confirmé/);
  assert.ok(JSON.stringify(h.values) === JSON.stringify(fixture));
  checkIdle(h, 1);
  await h.submit();
  assert.equal(h.confirmations, 1);
  checkIdle(h, 1);
  h.consent = true;
  await h.submit();
  assert.equal(h.resets, 1);
  checkIdle(h, 2);
});

test("copy is local and opt-in, uses current visible fields, and does not change the delivery status", async () => {
  const h = page(() => response({ ok: false }));
  await h.submit();
  const deliveryStatus = h.status.textContent;
  checkIdle(h, 1);
  h.values.message += " modifié";
  h.values.website = "synthetic-trap";
  assert.equal(h.copy.hidden, false);
  await h.copy.fire("click");
  assert.equal(h.writes.length, 1);
  assert.ok(Object.entries(h.values).every(([k, v]) => k === "website" ? !h.writes[0].includes(v) : h.writes[0].includes(v.trim())));
  assert.match(h.copyStatus.textContent, /copié/);
  assert.equal(h.status.textContent, deliveryStatus);
  assert.equal(h.requests.length, 1);
  assert.equal(h.logs + h.navigations + h.resets, 0);
});

test("unavailable or denied clipboard does not prevent manual email", async () => {
  const unsupported = page(() => {}, { clipboard: false });
  assert.ok(unsupported.copy.hidden);
  checkIdle(unsupported, 0);
  const denied = page(() => {}, { copyDenied: true });
  await denied.copy.fire("click");
  assert.match(denied.copyStatus.textContent, /manuellement/);
  assert.ok(JSON.stringify(denied.values) === JSON.stringify(fixture));
  checkIdle(denied, 0);
});

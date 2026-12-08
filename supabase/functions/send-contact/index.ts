// ExoMaintenance website contact form -> e-mail to the ExoMaintenance mailbox (via Resend).
// Secrets (set in Supabase > Edge Functions > Secrets, never in the repo):
//   RESEND_API_KEY  required
//   CONTACT_TO      optional, comma-separated recipients (default contact@exomaintenance.fr)
//   CONTACT_FROM    optional sender (default "Site ExoMaintenance <formulaire@exomaintenance.fr>")
import { createClient } from "npm:@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const TO = (Deno.env.get("CONTACT_TO") ?? "contact@exomaintenance.fr").split(",").map((s) => s.trim()).filter(Boolean);
const FROM = Deno.env.get("CONTACT_FROM") ?? "Site ExoMaintenance <formulaire@exomaintenance.fr>";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const db = SUPABASE_URL && SERVICE_KEY ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }) : null;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, accept",
  "Access-Control-Max-Age": "86400",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

const LIMITS: Record<string, number> = {
  name: 200, email: 254, company: 200, phone: 60, industry: 120, project: 120, message: 8000, page: 300,
};
const LABELS: [string, string][] = [
  ["name", "Nom"], ["email", "E-mail"], ["company", "Entreprise"], ["phone", "Téléphone"],
  ["industry", "Secteur"], ["project", "Type de projet"], ["message", "Description du besoin"],
];

// Light per-instance rate limit: 6 requests / 10 minutes / IP.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 600_000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 6;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

function clean(raw: Record<string, unknown>) {
  const out: Record<string, string> = {};
  for (const [k, max] of Object.entries(LIMITS)) {
    const v = raw[k];
    out[k] = typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
  }
  // Single-line fields must not carry line breaks (header safety).
  for (const k of ["name", "email", "company", "phone", "industry", "project", "page"]) out[k] = out[k].replace(/\s+/g, " ");
  return out;
}

function render(f: Record<string, string>) {
  const rows = LABELS.filter(([k]) => f[k]).map(([k, label]) => {
    const value = k === "email"
      ? `<a href="mailto:${esc(f.email)}">${esc(f.email)}</a>`
      : k === "phone"
      ? `<a href="tel:${esc(f.phone.replace(/[^+\d]/g, ""))}">${esc(f.phone)}</a>`
      : esc(f[k]).replace(/\n/g, "<br>");
    return `<tr><th align="left" valign="top" style="padding:10px 14px;background:#f2f5fa;color:#0b2a66;font:600 14px Arial,sans-serif;white-space:nowrap;border-bottom:1px solid #e3e8f0">${label}</th>` +
      `<td style="padding:10px 14px;color:#0e1726;font:14px/1.5 Arial,sans-serif;border-bottom:1px solid #e3e8f0">${value}</td></tr>`;
  }).join("");
  const html = `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#ffffff">` +
    `<h2 style="margin:0 0 6px;color:#0b2a66;font:700 20px Arial,sans-serif">Nouvelle demande depuis le site</h2>` +
    `<p style="margin:0 0 18px;color:#55607a;font:13px Arial,sans-serif">Formulaire de contact exomaintenance.fr${f.page ? ` · ${esc(f.page)}` : ""}. Répondez directement à cet e-mail pour écrire au client.</p>` +
    `<table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%;max-width:680px;border:1px solid #e3e8f0">${rows}</table>` +
    `</body></html>`;
  const text = ["Nouvelle demande depuis le site exomaintenance.fr", "",
    ...LABELS.filter(([k]) => f[k]).map(([k, label]) => `${label} : ${f[k]}`)].join("\n");
  return { html, text };
}

async function sendMail(f: Record<string, string>) {
  const { html, text } = render(f);
  const subject = `Demande site web – ${f.project || "Contact"} – ${f.name}${f.company ? ` (${f.company})` : ""}`.slice(0, 200);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: TO, reply_to: f.email, subject, html, text }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok && body?.id) return { ok: true as const, id: String(body.id) };
  return { ok: false as const, error: `${res.status} ${body?.name ?? ""} ${body?.message ?? ""}`.trim().slice(0, 300) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") {
    // Health check; ?check=domains also lists the sending domains known to the Resend account (names and status only).
    const info: Record<string, unknown> = { service: "send-contact", ready: Boolean(RESEND_API_KEY), to: TO.length };
    if (new URL(req.url).searchParams.get("check") === "domains" && RESEND_API_KEY) {
      const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${RESEND_API_KEY}` } });
      const b = await r.json().catch(() => ({}));
      info.domains = r.ok
        ? (b?.data ?? []).map((d: Record<string, unknown>) => ({ name: d.name, status: d.status, region: d.region }))
        : { status: r.status, message: b?.message ?? null };
    }
    return json(info);
  }
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  let raw: Record<string, unknown>;
  try {
    raw = await req.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error();
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400);
  }

  // Honeypot filled in: pretend success, send nothing.
  if (typeof raw.website === "string" && raw.website.trim()) return json({ ok: true });

  const f = clean(raw);
  if (!f.name || !f.message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) {
    return json({ ok: false, error: "invalid_fields" }, 422);
  }
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return json({ ok: false, error: "rate_limited" }, 429);
  if (!RESEND_API_KEY) return json({ ok: false, error: "not_configured" }, 503);

  const mail = await sendMail(f);
  if (!mail.ok) console.error("send-contact: email failed", mail.error);

  let stored = false;
  if (db) {
    const { error } = await db.from("contact_requests").insert({
      name: f.name, email: f.email, company: f.company || null, phone: f.phone || null,
      industry: f.industry || null, project: f.project || null, message: f.message, page: f.page || null,
      emailed: mail.ok, email_id: mail.ok ? mail.id : null, email_error: mail.ok ? null : mail.error,
    });
    stored = !error;
    if (error) console.error("send-contact: backup insert failed", error.message);
  }

  if (mail.ok) return json({ ok: true, emailed: true, stored });
  // Saved in the backup table: the request is received even if the e-mail could not leave yet.
  if (stored) return json({ ok: true, emailed: false, stored });
  return json({ ok: false, error: "send_failed", detail: mail.error }, 502);
});

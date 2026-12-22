import "server-only";

/**
 * Envio de e-mail transacional via Resend (https://resend.com/docs/api-reference/emails/send-email).
 * Sem RESEND_API_KEY a integração fica desativada e a função devolve `sent: false`:
 * o painel então mostra o link para o administrador copiar e enviar manualmente.
 */
export async function sendEmail(to: string, subject: string, html: string): Promise<{ sent: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return { sent: false, error: "E-mail não configurado" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (!res.ok) return { sent: false, error: `Resend ${res.status}` };
    return { sent: true };
  } catch (err) {
    return { sent: false, error: (err as Error).message };
  }
}

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export function layoutEmail(title: string, body: string, cta?: { label: string; href: string }) {
  return `<!doctype html><html><body style="margin:0;background:#09090B;font-family:Inter,Arial,sans-serif;color:#efe7d8">
  <div style="max-width:520px;margin:0 auto;padding:40px 24px">
    <div style="font-family:Georgia,serif;letter-spacing:.24em;font-size:13px;color:#c8455c">SOCIETY</div>
    <h1 style="font-size:22px;font-weight:600;margin:24px 0 12px">${title}</h1>
    <div style="font-size:15px;line-height:1.6;color:#A1A1AA">${body}</div>
    ${cta ? `<a href="${cta.href}" style="display:inline-block;margin-top:28px;background:#c8455c;color:#09090B;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px">${cta.label}</a>` : ""}
  </div></body></html>`;
}

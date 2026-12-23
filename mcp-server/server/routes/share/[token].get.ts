import { defineHandler } from 'nitro';
import { getSupabaseAdmin } from '../../../lib/supabase-admin.js';

const CV_BUCKET = 'cvs';
/** La URL firmada de Storage es de corta vida: cada visita vuelve a validar caducidad y revocación. */
const SIGNED_URL_TTL_SECONDS = 300;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * GET /share/:token
 * Resuelve un enlace público de CV: verifica que no esté revocado ni caducado y
 * redirige a una URL firmada temporal del PDF (el bucket sigue siendo privado).
 */
export default defineHandler(async (event) => {
  const token = (event.context.params?.['token'] ?? '').trim();
  if (!token || !TOKEN_PATTERN.test(token)) {
    return messageResponse('Enlace no válido.', 404);
  }

  let admin;
  try {
    admin = getSupabaseAdmin();
  } catch {
    return messageResponse('Compartir CV no está configurado en el servidor.', 503);
  }

  const { data, error } = await admin
    .from('cv_share_links')
    .select('id, storage_path, file_name, expires_at, revoked_at')
    .eq('token', token)
    .maybeSingle();

  if (error) {
    console.error('[share]', error);
    return messageResponse('No se pudo resolver el enlace. Intenta de nuevo.', 500);
  }

  const expired =
    !!data?.expires_at && new Date(data.expires_at).getTime() <= Date.now();

  if (!data || data.revoked_at || expired) {
    return messageResponse('Este enlace expiró o fue revocado.', 410);
  }

  const { data: signed, error: signError } = await admin.storage
    .from(CV_BUCKET)
    .createSignedUrl(data.storage_path, SIGNED_URL_TTL_SECONDS, {
      download: data.file_name,
    });

  if (signError || !signed?.signedUrl) {
    console.error('[share] signed url', signError);
    return messageResponse('No se pudo abrir el CV. Intenta de nuevo.', 502);
  }

  await admin
    .from('cv_share_links')
    .update({ last_accessed_at: new Date().toISOString() })
    .eq('id', data.id);

  return new Response(null, {
    status: 302,
    headers: { Location: signed.signedUrl, 'Cache-Control': 'no-store' },
  });
});

function messageResponse(message: string, status: number): Response {
  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#FFFFFF" />
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0D1117" />
  <title>CV AI Generator</title>
  <style>
    :root { color-scheme: light dark; --bg: #ffffff; --text: #1f2328; }
    @media (prefers-color-scheme: dark) { :root { --bg: #0d1117; --text: #e6edf3; } }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; background: var(--bg); color: var(--text); }
  </style>
</head>
<body>
  <main style="max-width:28rem;padding:2rem;text-align:center">
    <h1 style="font-size:1.4rem;margin:0 0 0.75rem">CV AI Generator</h1>
    <p style="margin:0;line-height:1.5">${escapeHtml(message)}</p>
  </main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

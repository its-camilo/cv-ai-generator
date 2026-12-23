# CV AI Generator

Generador de CVs con IA que personaliza tu currículum para cada oferta de trabajo. Guardás un perfil maestro, pegás la descripción del puesto y obtenés un CV en español o inglés con vista previa y descarga en PDF.

Construido con **Angular 21**, autenticación en **Supabase** y **Gemini** (con fallback a OpenRouter) mediante Edge Function para generar y ajustar cada sección. Incluye edición manual, regeneración selectiva con instrucciones y layout optimizado para móvil y carta US Letter.

**Producción:** [cv-ai-generator-rho.vercel.app](https://cv-ai-generator-rho.vercel.app)

## Stack

- Angular 21 (standalone, signals, reactive forms)
- Supabase Auth
- Gemini API con fallback a OpenRouter (Supabase Edge Function)
- html2canvas + jsPDF (exportación PDF)
- Playwright (e2e)

## Desarrollo

```bash
npm install
npm start
```

Abre [http://localhost:4200](http://localhost:4200).

Variables de entorno en `src/environments/environment.ts` (no versionado). Las claves de Gemini y OpenRouter se configuran únicamente como secrets de la Edge Function de Supabase; nunca se exponen en el frontend. La generación prueba modelos gratuitos de Gemini en este orden: `gemini-helium` (Gemini 4), `gemini-4-hydrogen` (Gemini 4) y `gemini-3.5-flash-lite`; si todos fallan, usa el modelo gratuito `openrouter/free` de OpenRouter (endpoint: `https://openrouter.ai/api/v1/chat/completions`). La cadena por defecto es `gemini-helium,gemini-4-hydrogen,gemini-3.5-flash-lite`, y el dashboard deja que cada usuario elija el modelo (`auto`, Helium, Hydrogen o Flash-Lite). También se usa **Gemini Decision 2** (`gemini-decision-2`, free tier, 0 tokens de salida) vía Decisions API para detectar el idioma del borrador antes de localizar. Para configurar las claves, agrega las claves en `.env` local (copia `.env.example`) y ejecuta `npm run secrets:ai`; basta con tener configurada al menos una clave. Luego publica la Edge Function actualizada con `npm run deploy:ai` (requiere sesión de Supabase CLI).

## MCP remoto (agentes de IA)

Cualquier usuario autenticado puede crear **su propia** clave MCP en la app:

1. Inicia sesión en el [dashboard](https://cv-ai-generator-rho.vercel.app/dashboard).
2. Abre **Clave MCP** (`/dashboard/settings`) desde la tarjeta del inicio del dashboard.
3. Pulsa **Generar clave MCP** (etiqueta opcional). La clave completa se muestra **una sola vez**; guárdala en tu gestor de secretos.

**Endpoint (Streamable HTTP):** `https://cv-ai-generator-rho.vercel.app/api/mcp`  
**Autenticación:** cabecera `Authorization: Bearer <tu_clave_personal>` (prefijo típico `cvai_…`).

Ejemplo en Cursor / cliente MCP:

```json
{
  "mcpServers": {
    "cv-ai-generator": {
      "url": "https://cv-ai-generator-rho.vercel.app/api/mcp",
      "headers": {
        "Authorization": "Bearer TU_CLAVE_AQUI"
      }
    }
  }
}
```

### Herramientas

| Tool | Entrada principal | Salida |
|------|-------------------|--------|
| `generate_cv` | `ofertaTexto` (texto **completo** de la oferta), opcional `language` (`es` \| `en`), `empresaSlugOverride` | Respuesta inmediata `{ runId, status, requestedAt }`; la generación corre en segundo plano |
| `list_recent_cvs` | opcional `limit` (1–25) | Lista de CVs de los últimos 30 días con enlaces firmados |
| `get_base_profile` | — | Perfil maestro, experiencia y educación |

`generate_cv` es asíncrono: inicia un [Vercel Workflow](https://vercel.com/docs/workflows) (`mcp-server/workflows/generate-cv.ts`) cuyos pasos (perfil, empresa, sobre mí, habilidades, idioma, HTML, PDF, subida) se ejecutan cada uno con su propio presupuesto de duración. Para saber cuándo terminó, consulta `list_recent_cvs`: el CV listo aparece con `createdAt` posterior a `requestedAt` y trae su `downloadUrl`.

El historial de CVs se conserva **30 días** desde `created_at`. Después se borran la fila del CV, su PDF en Storage y los enlaces para compartir asociados. La limpieza corre cuando el usuario abre el historial o llama a `list_recent_cvs`, y solo toca las filas de ese usuario. Los usuarios que no vuelven conservan sus datos vencidos hasta su próxima visita.

Las generaciones se serializan **una por usuario**; si la IA está saturada, el servidor reintenta con backoff.

El servidor MCP se compila con [Nitro](https://nitro.build) (`nitro.config.ts`, módulo `workflow/nitro`) a `.vercel/output` junto con la app Angular. En Vercel debe estar activado **Settings → Environment Variables → Enable access to System Environment Variables**; sin `VERCEL_DEPLOYMENT_ID` los workflows caen al Local World y fallan.

### Variables de entorno del servidor (Vercel)

| Variable | Uso |
|----------|-----|
| `SUPABASE_URL` | Proyecto Supabase |
| `SUPABASE_ANON_KEY` | Invocar Edge Function `gemini-generate` |
| `SUPABASE_SERVICE_ROLE_KEY` | Resolver claves MCP, leer perfil y subir PDFs como el usuario |

Pruebas locales: `npm run test:mcp` y `npm run test:mcp:endpoint` (sin clave debe responder **401**).

## Scripts

| Comando | Descripción |
|---------|-------------|
| `npm start` | Servidor de desarrollo |
| `npm run build` | Build de producción (Angular + Nitro → `.vercel/output`) |
| `npm run typecheck` | Typecheck de la app y del servidor MCP |
| `npm test` | Tests unitarios (Vitest) |
| `npm run test:mcp` | Tests de auth MCP |
| `npm run test:mcp:endpoint` | Smoke test HTTP del endpoint |
| `npm run test:e2e:layout` | E2E de layout del CV (Playwright) |

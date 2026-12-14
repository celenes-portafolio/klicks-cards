# Klicks Digital Cards

Builder de tarjetas digitales + pagos + panel de administración + publicación automática en GitHub Pages.
**Principio:** cada tarjeta es un JSON de configuración; el HTML siempre se genera con `app/shared/card-renderer.js`
(el mismo archivo en la vista previa del builder y en la función que publica).

## Estructura

```
app/                      → se sirve en card-digital.klickscreatives.co.uk/app/
  index.html              builder (cliente nuevo · ?token= enlace de edición · ?admin= modo admin)
  builder/                builder.js, assistant.js (asistente por reglas, sin IA), i18n.js (EN/ES)
  admin/                  panel (pedidos, clientes, productos, configuración, registro)
  shared/
    design-tokens.json    ← TODAS las medidas, límites y layouts del Design System (un solo sitio)
    card-renderer.js      config + tokens → HTML de la tarjeta (+ vCard)
    icons.js              iconos Duotone (glifos PROVISIONALES: sustituir por el set final)
    colors.js             contraste + reglas de color de Klicks
    config.js             valores PÚBLICOS (URL de Supabase + anon key). Nunca claves secretas.
  legal/privacy.html      borrador EN/ES de la política de privacidad (revisar con un profesional)
supabase/
  migrations/…_init.sql   tablas, RLS, storage, registro de acciones, retención, ajustes iniciales
  functions/              create-checkout · stripe-webhook · publish-card · edit-order · admin-tools
scripts/                  serve.mjs (servidor local) · sync-shared.mjs · render-sample.mjs
```

Las tarjetas publicadas quedan en `/<slug>/` (index.html, img/, contact.vcf, qr.svg) del mismo repositorio.
Nombres de carpeta reservados: `app`, `supabase`, `scripts`, `test`, `admin`…

## Probar en local (sin backend)

```
npm run serve        # http://localhost:8080/app/   (modo demo: todo funciona salvo el pago)
npm run sample       # genera test/samples/ con los 9 layouts → http://localhost:8080/test/samples/
```

## Puesta en marcha

1. **Repositorio:** copiar estas carpetas a la raíz del repositorio de tarjetas (el que sirve
   `card-digital.klickscreatives.co.uk`, junto a `personal.html`). GitHub Pages: rama `main`, carpeta `/`.
2. **Base de datos** (proyecto `klicks-cards`): Dashboard → SQL Editor → pegar y ejecutar
   `supabase/migrations/20261214000000_init.sql`. También se puede usar `supabase link` y luego `supabase db push`.
3. **Administradoras:** Authentication → Users → *Add user* (una por persona, con contraseña fuerte). Después, en el SQL Editor:
   `insert into admins (user_id, email) select id, email from auth.users where email in ('…','…');`
4. **Secretos** (nunca en el repositorio):
   ```
   supabase secrets set STRIPE_SECRET_KEY=sk_test_… STRIPE_WEBHOOK_SECRET=whsec_… \
     RESEND_API_KEY=re_… EMAIL_FROM="Klicks Creatives <cards@klickscreatives.co.uk>" \
     GITHUB_TOKEN=github_pat_… APP_URL=https://card-digital.klickscreatives.co.uk/app/
   ```
   `GITHUB_TOKEN`: token *fine-grained* de la cuenta de Klicks, con acceso a todos los repositorios y estos permisos:
   Contents RW, Pages RW, Administration RW (para crear el repositorio de cada dominio propio), Metadata R.
5. **Funciones:** `npm run sync` y después `supabase functions deploy` (lee `supabase/config.toml`).
6. **Stripe** (modo prueba): Developers → Webhooks → endpoint `https://<ref>.supabase.co/functions/v1/stripe-webhook`,
   eventos `checkout.session.completed` y `checkout.session.async_payment_succeeded`.
7. **Resend:** verificar el dominio `klickscreatives.co.uk` (registros DNS que indica Resend).
8. **Front-end:** rellenar `SUPABASE_URL` y `SUPABASE_ANON_KEY` en `app/shared/config.js`.
9. **Panel → Configuración:** `github` = `{"owner":"<cuenta>","cards_repo":"<repo>","branch":"main","pages_host":"<cuenta>.github.io"}`,
   la URL de los términos, la cuota por cambio y las zonas de envío.
10. **Limpieza automática (UK GDPR):** activar la extensión `pg_cron` y programar
    `select cron.schedule('klicks-purge','30 3 * * *','select public.purge_expired_data()');`
    Las imágenes huérfanas se borran con *Configuración → Ejecutar limpieza ahora*.

## Dominio propio del cliente (opción elegida)

GitHub Pages admite un solo dominio por repositorio. Por eso, al publicar, `publish-card` crea automáticamente
un repositorio `card-<slug>` con su archivo `CNAME` y activa Pages. El cliente añade **un** registro DNS:
- subdominio (`tarjeta.sunegocio.com`): `CNAME tarjeta → <cuenta>.github.io`
- dominio raíz (`sunegocio.com`): 4 registros `A` → 185.199.108–111.153

El panel muestra los registros y el botón *Comprobar dominio* (estado DNS/HTTPS); el email de publicación también los incluye.
Se descartó la redirección: depende del proveedor del cliente y la barra de direcciones mostraría la URL de Klicks.

## Seguridad (resumen)

- RLS en todas las tablas. El público solo lee productos activos, zonas activas y ajustes públicos. Las administradoras lo leen todo mediante `is_admin()`, que exige `aal2` si está activada la 2FA.
- El cliente nunca accede a las tablas: su enlace de edición es un token de 256 bits del que solo se guarda el hash SHA-256. Es revocable y se renueva en cada publicación.
- Los precios se recalculan en el servidor. Las imágenes van a un bucket privado y solo se hacen públicas al publicar.
- Registro automático de todas las acciones del panel (tabla `audit_log`), sin copiar datos personales.
- Pendiente fuera del código: 2FA en GitHub, Supabase, Stripe y Resend; plan Pro de Supabase (copias de seguridad); revisión legal (ICO).

## Pendientes de decisión

Transportista y tarifas de envío · precio de la cuota por cambio (`change_fee` = null bloquea los cambios de pago) ·
precios de los accesorios · texto legal y URL de los términos · set final de iconos Duotone ·
medidas definitivas (los valores "por definir" están en `design-tokens.json` con valores provisionales).
Las tipografías se cargan desde Google Fonts: valorar alojarlas en el propio repositorio (privacidad).

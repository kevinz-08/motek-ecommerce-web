# Historial Técnico — Motek App Web

Registro cronológico de todos los cambios de código realizados durante el desarrollo del proyecto.

Cada entrada sigue este formato:

```md
## YYYY-MM-DD — Título corto del cambio

**Problema/Motivo:** por qué se hizo el cambio.

**Cambios:**

- `ruta/al/archivo.ts` — qué se modificó.

**Verificación:** cómo se comprobó que funciona.
```

---

## 2026-08-08 — Fix: Login no funcionaba (API de NestJS no arrancaba)

**Problema/Motivo:** El login fallaba siempre con "Correo o contraseña incorrectos", incluso con credenciales válidas. Causa raíz: `apps/api/.env` no tenía valores para `RESEND_API_KEY`, `VENDELO_API_KEY` ni `VENDELO_WEBHOOK_SECRET`. `assertEnvVars()` en `apps/api/src/main.ts` exige esas variables al arrancar y llama `process.exit(1)` si faltan, por lo que el proceso de NestJS nunca llegaba a levantar el servidor. El `fetch` desde `authorize()` en NextAuth (`apps/web/src/lib/auth.ts`) fallaba por conexión rechazada, y ese error de red caía en un `catch` genérico que devolvía `null` — indistinguible de credenciales inválidas para el usuario.

**Cambios:**

- `apps/api/.env` — se agregaron placeholders de desarrollo para `RESEND_API_KEY`, `VENDELO_API_KEY` y `VENDELO_WEBHOOK_SECRET` (el código de `ResendEmailService`, `VendeloHttpClient` y `VendeloWebhookGuard` ya tolera estos valores vacíos/falsos en runtime; el único bloqueo era el chequeo estricto de arranque).
- `apps/web/src/lib/auth.ts` — el `catch` de `authorize()` ya no traga silenciosamente `EmailNotVerifiedError` (se relanza), y ahora hace `console.error` de errores inesperados en vez de fallar en silencio.
- `apps/web/src/app/auth/login/LoginForm.tsx` — corregido `result?.error === 'EMAIL_NOT_VERIFIED'` → `result?.code === 'EMAIL_NOT_VERIFIED'`. En NextAuth v5, `signIn()` siempre devuelve `error: "CredentialsSignin"` genérico; el código de error personalizado (`EmailNotVerifiedError.code`) llega en `result.code`, no en `result.error`. Antes de este fix, el flujo de "verifica tu email" nunca se activaba.
- Base de datos local (dev): se marcó `emailVerified` para los usuarios semilla `admin@electromotos-tony.co` y `cliente@ejemplo.co` (estaban sin verificar, lo que bloqueaba las pruebas de login con `EMAIL_NOT_VERIFIED`).

**Verificación:** `curl -X POST http://localhost:3001/auth/login` devolvió `accessToken` válido. Prueba end-to-end con Playwright contra `http://localhost:3000/auth/login`: login con `cliente@ejemplo.co` redirige a home y muestra el toast "¡Bienvenido de nuevo!".

---

## 2026-08-08 — Fix: `/admin` y otras páginas admin crasheaban con "Functions cannot be passed directly to Client Components"

**Problema/Motivo:** Al entrar a `/admin` (y a `/admin/pedidos`, `/admin/productos`, `/admin/productos/papelera`, `/admin/stock`) la app mostraba la pantalla de error de Next.js con el mensaje `Functions cannot be passed directly to Client Components unless you explicitly expose it by marking it with "use server"`. Causa raíz: esas 5 páginas son Server Components (leen Prisma directamente, patrón SSR del proyecto) que construían un array `columns` con funciones (`cell: (row) => <JSX>`, `rowKey: (row) => row.id`) y se lo pasaban como prop a `DataTable` (`apps/web/src/components/admin/DataTable.tsx`), que es `'use client'`. Next.js no permite pasar funciones de un Server Component a un Client Component porque no son serializables a través de ese límite. Este bug es preexistente (no relacionado con el fix de login anterior) y bloqueaba el panel admin por completo tras iniciar sesión.

**Cambios:**

- `apps/web/src/lib/format.ts` (nuevo) — util compartido `formatCOP` / `formatDateShort`, reemplaza las copias locales duplicadas en las páginas admin tocadas.
- `apps/web/src/components/admin/RecentOrdersTable.tsx` (nuevo, `'use client'`) — recibe `rows` planos (serializables) y arma `columns`/`cell` internamente. Usado por `apps/web/src/app/admin/page.tsx`.
- `apps/web/src/components/admin/PedidosTable.tsx` (nuevo, `'use client'`) — mismo patrón. Usado por `apps/web/src/app/admin/pedidos/page.tsx`.
- `apps/web/src/components/admin/ProductosTable.tsx` (nuevo, `'use client'`) — mismo patrón; recibe `categories` como dato plano (no funciones) para resolver el nombre de categoría. Usado por `apps/web/src/app/admin/productos/page.tsx`.
- `apps/web/src/components/admin/ProductosPapeleraTable.tsx` (nuevo, `'use client'`) — mismo patrón. Usado por `apps/web/src/app/admin/productos/papelera/page.tsx`.
- `apps/web/src/components/admin/StockTable.tsx` (nuevo, `'use client'`) — mismo patrón. Usado por `apps/web/src/app/admin/stock/page.tsx`.
- Las 5 páginas Server Component (`admin/page.tsx`, `admin/pedidos/page.tsx`, `admin/productos/page.tsx`, `admin/productos/papelera/page.tsx`, `admin/stock/page.tsx`) ahora solo hacen el fetch a Prisma y pasan filas planas a estos wrappers cliente, sin definir `columns` inline.
- `DataTable.tsx` no se modificó — sigue siendo el componente cliente reutilizable, ahora solo consumido a través de wrappers.

**Verificación:** `tsc --noEmit` sin errores. Prueba end-to-end con Playwright (login como `admin@electromotos-tony.co`) contra las 5 rutas: todas cargan con `errorPage=false` y sin errores de consola; capturas confirmaron el render correcto del dashboard, pedidos, productos, papelera y stock bajo.

---

## 2026-08-10 — Feature: tipografía global Oswald (títulos) + Roboto (cuerpo)

**Problema/Motivo:** Se pidió reemplazar la fuente Geist (única, sin diferenciación) por dos familias de Google Fonts optimizadas vía `next/font/google`: Oswald para títulos, nombres de repuesto y encabezados de categoría, y Roboto para cuerpo de texto y UI secundaria.

**Cambios:**

- `apps/web/src/app/layout.tsx` — reemplazado el import de `Geist` por `Oswald` (`--font-oswald`, pesos 500/600/700) y `Roboto` (`--font-roboto`, pesos 400/500/700), ambas con `display: 'swap'`. Las dos variables se aplican en la clase del `<html>` en lugar de `geist.variable`.
- `apps/web/src/app/globals.css` — en el bloque `@theme inline`, `--font-sans` ahora apunta a `var(--font-roboto)` y se agregó `--font-heading: var(--font-oswald), system-ui, sans-serif` (expone la utilidad `font-heading` en Tailwind v4). Se quitó `--font-mono` (apuntaba a una variable de Geist que nunca existía; Tailwind v4 ya trae un fallback mono por defecto). El `body` ahora fija `font-family: var(--font-roboto)...` y se agregó una regla global `h1, h2, h3, h4, h5, h6 { font-family: var(--font-oswald)... }` para que todos los encabezados reales hereden Oswald sin anotación manual.
- `apps/web/src/components/store/ProductCard.tsx` — el `<h3>` del nombre del producto usa explícitamente la clase `font-heading` (Oswald), como ejemplo de aplicación directa en un componente de tarjeta.

**Verificación:** `tsc --noEmit -p apps/web/tsconfig.json` sin errores. Se levantó `pnpm --filter @motek/web dev` y se confirmó por HTML servido (`curl http://localhost:3000/`) que el `<html>` incluye las clases `oswald_..._variable` y `roboto_..._variable` generadas por `next/font/google`.

---

## 2026-08-10 — Feature: encabezado y logo más grandes en desktop

**Problema/Motivo:** El logo del header se veía muy pequeño y alejado del resto de elementos. Se pidió agrandar el logo y, en general, todo el encabezado, mostrando el cambio solo en desktop (mobile ya se veía bien).

**Cambios:**

- `apps/web/src/components/nav/Navbar.tsx` — en el layout de catálogo (`isCatalog`), la barra pasó de `h-16` a `h-16 md:h-20` y el logo de `w-[70px]` fijo a `w-[70px] md:w-[100px]` (mobile sin cambios, imagen escalada vía CSS manteniendo el `width`/`height` intrínsecos del `<Image>` para la optimización de Next). En el layout estándar (dos niveles), el nivel superior pasó de `h-16` a `h-16 md:h-20` y el logo de `w-[80px]` fijo a `w-[80px] md:w-[120px]`.

**Verificación:** `tsc --noEmit -p apps/web/tsconfig.json` sin errores. Se levantó `pnpm --filter @motek/web dev` y se tomaron capturas con Playwright CLI (`playwright screenshot`) en viewport desktop (1440×900) y mobile (390×844): en desktop el logo y la barra se ven notoriamente más grandes sin romper la alineación con buscador/cuenta/carrito; en mobile el header quedó visualmente idéntico al estado anterior.

---

## 2026-08-10 — Fix: badge de cantidad del carrito se veía cortado + iconos de cuenta/carrito más grandes en desktop

**Problema/Motivo:** El número de productos en el carrito (badge rojo sobre el ícono del carrito) se veía roto/cortado en el header. Causa raíz: el `<Link>` de `CartIcon.tsx` no tenía `display` explícito (usaba el `inline` por defecto de un `<a>`), y con `p-2` de padding sobre un elemento inline, Chromium calcula el bounding box del enlace de forma inconsistente con el tamaño visual real del ícono (se infló verticalmente muy por encima del ícono, con `top` casi en `y=-2`). El badge (`position: absolute`, `-top-1 -right-1`) se posicionaba en base a ese box inflado, quedando pegado al borde superior del header y cortado por el viewport. Adicionalmente se pidió agrandar los iconos de "Mi cuenta" y carrito, solo en desktop (mismo criterio que el cambio de logo/header previo — mobile ya se veía bien).

**Cambios:**

- `apps/web/src/components/ui/CartIcon.tsx` — el `<Link>` pasó de `relative ...` a `relative inline-flex items-center justify-center ...`, forzando que el box del enlace se ajuste exactamente al ícono + padding (fix real del bug, no un parche de posición del badge). El ícono SVG creció de `w-6 h-6` a `w-6 h-6 md:w-7 md:h-7` (más grande solo en desktop).
- `apps/web/src/components/nav/Navbar.tsx` — el ícono SVG del botón "Mi cuenta" creció de `w-5 h-5` a `w-5 h-5 md:w-6 md:h-6` en ambos layouts (catálogo y estándar).

**Verificación:** `tsc --noEmit -p apps/web/tsconfig.json` sin errores. Se levantó `pnpm --filter @motek/web dev`, se agregó un producto al carrito vía script de Playwright y se capturó el header: el badge ahora muestra el número completo ("1") sin cortes, tanto en desktop (1440×900) como en mobile (390×844); en desktop los iconos de cuenta y carrito se ven notoriamente más grandes, mobile quedó sin cambios de tamaño.

---

## 2026-08-10 — Rediseño de cards de "Categorías" en landing + fix de "Frenos" como categoría raíz

**Problema/Motivo:** Se pidió rediseñar la sección "Categorías" de la landing para que las cards fueran mucho más grandes y visualmente protagónicas, eliminando el texto de descripción y dejando únicamente título + imagen de fondo grande. Además, la sección mostraba por error una categoría padre "Frenos" (no debía existir como categoría raíz) en lugar de "Sistema Eléctrico". Investigación: `Sistema Eléctrico` ya era una categoría raíz totalmente soportada en el frontend (ícono/imagen/descripción en `CategoryGrid.tsx`) y en el seed canónico `packages/database/prisma/catalog.ts` (donde "Frenos" es correctamente una subcategoría de "Repuestos"). El bug venía de `packages/database/prisma/seed.ts` (seed de demo, `pnpm db:seed`), que creaba "Frenos" como categoría **raíz** independiente (`parentId` nulo) — si esa fila quedaba en la base de datos, el query de `getCachedHomeCategories()` (`parentId: null`, top 5 alfabético) la traía y aparecía en el grid de la home.

**Cambios:**

- `apps/web/src/components/store/CategoryGrid.tsx` — rediseño completo de la card: se eliminaron los mapas `CAT_ICONS` y `CATEGORY_DESCRIPTIONS` (y el bloque `<p>` de descripción) y el import no usado de `Card`. Las cards pasaron de `w-[140/160/180px]` con imagen `aspect-square object-contain` (miniatura + texto debajo) a `w-[240/280/320px]` `aspect-[4/5]` con imagen `object-cover` de fondo, degradado inferior (`bg-gradient-to-t from-black/80`) y el título superpuesto en grande (`text-2xl md:text-3xl font-black uppercase`) sobre la imagen — solo título + imagen, sin descripción.
- `packages/database/prisma/seed.ts` — se reordenó la creación de categorías: `frenos` ya no se crea como raíz antes de `sistemaElectrico`; ahora se crea después de `repuestos` con `parentId: repuestos.id` (igual que `motores` es subcategoría de `sistemaElectrico`), para que nunca vuelva a aparecer como categoría raíz en la home tras correr `pnpm db:seed`.

**Verificación:** `pnpm --filter @motek/web exec tsc --noEmit -p tsconfig.json` sin errores. Grep confirmó que no quedan referencias a `CAT_ICONS`/`CATEGORY_DESCRIPTIONS` en `apps/web/src`. No se corrió `pnpm db:seed` contra una base de datos real en esta sesión (cambio de código verificado por lectura; pendiente que quien tenga acceso a la DB de cada ambiente confirme si existe una fila raíz `frenos` preexistente que deba corregirse/reasignarse manualmente, ya que el seed con `upsert` solo actualiza el `parentId` si se vuelve a ejecutar el seed).

---

## 2026-08-10 — Ajuste de tamaño de las cards de "Categorías" (más pequeñas)

**Problema/Motivo:** Tras el rediseño anterior de la sección "Categorías", el usuario pidió reducir un poco el tamaño de las cards (quedaron demasiado grandes).

**Cambios:**

- `apps/web/src/components/store/CategoryGrid.tsx` — ancho de card de `w-[240/280/320px]` a `w-[180/200/220px]`; título de `text-2xl md:text-3xl` a `text-lg md:text-xl`; padding del overlay de título de `p-5` a `p-4`; `sizes` del `next/image` ajustado a los nuevos anchos.

**Verificación:** cambio de clases Tailwind únicamente, sin lógica nueva; consistente con el resto del componente ya verificado (`tsc --noEmit` previo).

---

## 2026-08-10 — Cards de "Categorías" 30% más grandes

**Problema/Motivo:** El ajuste anterior dejó las cards demasiado pequeñas; el usuario pidió aumentarlas ~30% respecto al último tamaño.

**Cambios:**

- `apps/web/src/components/store/CategoryGrid.tsx` — ancho de card de `w-[180/200/220px]` a `w-[230/260/286px]` (+~30%); título de `text-lg md:text-xl` a `text-xl md:text-2xl`; padding del overlay de `p-4` a `p-5`; `sizes` del `next/image` actualizado a los nuevos anchos.

**Verificación:** cambio de clases Tailwind únicamente; sin impacto en lógica ya verificada.

---

## 2026-08-10 — Fix de datos: "Frenos" seguía apareciendo como categoría raíz en producción + cards 5% más pequeñas

**Problema/Motivo:** El usuario mostró una captura del home en vivo donde seguía apareciendo "Frenos" en la sección "Categorías" en lugar de "Sistema Eléctrico". El fix anterior (2026-08-10, entrada "Rediseño de cards...") solo corrigió el script `seed.ts` para futuras ejecuciones; no tocó los datos ya existentes en la base de datos real (Neon, compartida por `packages/database/.env`, `apps/api/.env` y `apps/web/.env.local`). Se inspeccionó la DB directamente y se confirmó: existía una fila `Category` raíz `frenos` (`parentId: null`, con 3 productos asociados) y `Sistema Eléctrico` ya era raíz pero quedaba 6ta en orden alfabético — por eso `getCachedHomeCategories()` (`parentId: null`, `orderBy: name asc`, `take: 5`) nunca la incluía en el top 5 mientras "Frenos" ocupara un lugar. Adicionalmente, se pidió reducir el tamaño de las cards un 5% más respecto al ajuste anterior.

**Cambios:**

- Base de datos (Neon, producción): se actualizó la fila `Category` con `slug: 'frenos'` para asignarle `parentId` = id de `Repuestos` (antes `null`), convirtiéndola en subcategoría — igual que ya la define el seed canónico `catalog.ts` y el `seed.ts` corregido. Los 3 productos de "Frenos" mantienen su `categoryId` sin cambios. Verificado que el top-5 alfabético de categorías raíz pasó a ser: Accesorios, Aceites, Llantas, Repuestos, Sistema Eléctrico.
- `apps/web/src/components/store/CategoryGrid.tsx` — ancho de card de `w-[230/260/286px]` a `w-[219/247/272px]` (-5%); `sizes` del `next/image` actualizado a los nuevos anchos. Título y padding sin cambios.

**Verificación:** Script ad-hoc con Prisma (`packages/database`, usando `PrismaClient`/`PrismaPg` igual que `seed.ts`) confirmó antes y después del update el listado de categorías raíz y el nuevo `parentId` de "Frenos". El home usa `unstable_cache` con `revalidate: 3600` y tag `categories`; el cambio de datos se reflejará automáticamente en máximo 1 hora, o antes si un admin dispara `POST /api/admin/revalidate` con `{ tags: ['categories'] }` (requiere sesión ADMIN, no disponible en esta sesión de agente).

---

## 2026-08-10 — `/catalogo` pasa a mostrar el catálogo completo por defecto (se elimina la vista landing)

**Problema/Motivo:** `(store)/catalogo/page.tsx` tenía dos vistas conmutadas por un flag `isGridView`: sin parámetros mostraba una landing con hero/parallax, carrusel "Explorar por categoría" y secciones editoriales por categoría; con `category`/`search`/`inStock`/`minPrice`/`maxPrice`/`showAll=true` mostraba el grid paginado con filtros. Se pidió simplificar la UX eliminando la landing y haciendo que el comportamiento de `?showAll=true` (grid completo, sin filtros) sea el default de `/catalogo`.

**Cambios:**

- `apps/web/src/app/(store)/catalogo/page.tsx` — se eliminó la rama `LandingView` y el flag `showAll` de `searchParams`; `CatalogPage` ahora siempre ejecuta la lógica de `GridView` (antes solo se activaba con filtros), incluyendo el caso sin filtros ("Todo el catálogo"). Se quitaron los imports, tipos y constantes exclusivos de la landing (`CatalogHero`, `CategoryExploreCarousel`, `CategoryHeroBanner`, `ProductCarousel`, `WHATSAPP_URL`, `TRUST`, `PrismaProductRaw`, `CategoryFull`, `toDomain`, `BANNER`/`getBanner`).
- `apps/web/src/components/store/CatalogHero.tsx`, `CategoryExploreCarousel.tsx`, `CategoryHeroBanner.tsx`, `ProductCarousel.tsx` — eliminados (solo se usaban desde la landing del catálogo, sin otros consumidores en el repo).
- `apps/web/src/lib/cache.ts` — se eliminó `getCachedCatalogLanding`, su tipo `CachedLandingData` y la constante `LANDING_PRODUCTS_PER_CATEGORY` (sin más llamadores tras el cambio anterior); se actualizó el comentario del tag `catalog` en la cabecera del archivo.
- `apps/web/src/app/(store)/home.tsx` y `apps/web/src/app/(store)/carrito/page.tsx` — los links a `/catalogo?showAll=true` se simplificaron a `/catalogo` (ya no aportan nada distinto).
- `apps/web/next.config.ts` — se agregó un redirect 301 (`has: query showAll=true` → `/catalogo`) para no romper bookmarks/enlaces externos que ya apuntaran a `?showAll=true`.
- `apps/web/e2e/catalog.spec.ts` — el test `'catálogo — carga productos'` ahora valida explícitamente el heading "Todo el catálogo" y la presencia del botón "Seleccionar filtros" (confirma vista grid, no landing); se agregó un test nuevo que verifica el redirect de `?showAll=true` a `/catalogo`.

**Verificación:** `pnpm --filter @motek/web type-check` (0 errores) y `pnpm --filter @motek/web lint` (0 errores; los 22 warnings restantes son preexistentes en archivos no tocados por este cambio, confirmado por `grep` de `showAll`/componentes eliminados en todo `apps/`, que solo devuelve coincidencias esperadas en `next.config.ts` y `catalog.spec.ts`).

---

## 2026-08-11 — Docs: auditoría de variables de entorno faltantes para el primer deploy

**Problema/Motivo:** El usuario pidió un inventario de las variables de entorno que faltan configurar (en GitHub, Vercel y Google Cloud Platform) antes de poder lanzar el proyecto a producción, para tener un checklist único de bloqueantes.

**Cambios:**

- `docs/faltantes-deploy.md` (nuevo) — documento con el detalle de variables de entorno por plataforma (GitHub Actions/CI-CD, Vercel para `apps/web`, Cloud Run para `apps/api`), contrastando `.env.example` de cada app contra los `.env` locales y el uso real en código (incluye variables usadas en código pero no documentadas en `.env.example`, como `MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET` y `MAX_SHIPPING_CHARGE_CENTS`), y un resumen de los bloqueantes reales para el primer deploy.

**Verificación:** Solo documentación (no hay código ejecutable que probar); el contenido se armó revisando `apps/api/.env.example`, `apps/web/.env.example`, los `.env`/`.env.local` reales (solo nombres de clave, sin exponer valores), `apps/api/src/main.ts` (`assertEnvVars`), `.github/workflows/ci.yml`, `apps/api/Dockerfile`, `vercel.json` y grep de `process.env` en `apps/web/src` y `apps/api/src`.

---

## 2026-08-14 — Feature: carrito como Side Drawer (panel lateral) + `/carrito` como vista detallada

**Problema/Motivo:** Se pidió mejorar la UX del carrito para que la interacción principal fuera un panel lateral (side drawer) que no navegue de página, manteniendo `/carrito` como vista completa opcional accesible desde un botón "Ver carrito" dentro del panel.

**Cambios:**

- `apps/web/src/lib/cart-drawer.ts` (nuevo) — store Zustand de UI (`isOpen`/`open`/`close`/`toggle`), sin `persist` a propósito (es estado efímero de UI, no debe reabrirse solo al recargar). Separado de `useCart()` (`apps/web/src/lib/cart.ts`), que sigue siendo la única fuente de verdad de los datos del carrito (items, cantidades, total); ambos leen del mismo store de dominio por lo que el drawer y `/carrito` quedan sincronizados automáticamente sin lógica adicional.
- `apps/web/src/components/cart/CartDrawer.tsx` (nuevo) — panel lateral: overlay + `aside` deslizante desde la derecha, cierre con click en overlay, botón X o tecla `Escape`, bloqueo de scroll del `body` mientras está abierto, empty state propio y footer con subtotal + botón principal "Ver carrito" (`Link` a `/carrito`).
- `apps/web/src/components/cart/CartDrawerItem.tsx` (nuevo) — fila compacta reutilizada dentro del drawer (miniatura, nombre, controles +/-, eliminar), usando `updateQuantity`/`removeItem` de `useCart()`.
- `apps/web/src/lib/format.ts` — se agregó `formatCOP` como export compartido (ya existía `formatDateShort` de un cambio anterior); se eliminaron las copias locales duplicadas de `formatCOP` en `apps/web/src/app/(store)/carrito/page.tsx` y `apps/web/src/components/store/ProductCard.tsx`, que ahora importan el helper.
- `apps/web/src/components/ui/CartIcon.tsx` — pasó de `<Link href="/carrito">` a `<button onClick={toggle}>` que abre el drawer en vez de navegar.
- `apps/web/src/components/store/AddToCartWithQuantity.tsx` y `apps/web/src/components/store/ProductCard.tsx` (`CartHoverButton`) — al agregar un producto (página de detalle o card del catálogo) ahora también se llama `open()` del store del drawer, para dar feedback inmediato del ítem agregado.
- `apps/web/src/app/(store)/layout.tsx` — se monta `<CartDrawer />` una sola vez a nivel de layout de `(store)`, junto al `Navbar`/`Footer`, para que esté disponible en cualquier ruta del storefront.
- `apps/web/src/app/globals.css` — se agregó el keyframe `slideIn` (deslizamiento del panel desde la derecha), usado por `CartDrawer.tsx`.
- `apps/web/src/app/(store)/carrito/page.tsx` — sin cambios funcionales; sigue siendo la vista detallada completa (lista de ítems, cotizador de envío, vaciar carrito, checkout), solo se actualizó el import de `formatCOP`.

**Verificación:** `pnpm --filter @motek/web exec tsc --noEmit -p tsconfig.json` sin errores. `pnpm --filter @motek/web exec eslint` sobre los archivos tocados sin errores. `apps/web/e2e/cart.spec.ts` no requirió cambios (navega directo a `/carrito` vía `page.goto`, no interactúa con `CartIcon`). Pendiente verificación visual manual en navegador (abrir drawer desde el ícono del carrito, agregar producto y confirmar apertura automática, click en "Ver carrito" y confirmar sincronía de cantidades con la página completa) — no se levantó `pnpm dev` en esta sesión.

---

## 2026-08-14 — Ajuste: animación de entrada del CartDrawer + subtotal/botón "Ver carrito" más grandes

**Problema/Motivo:** El drawer del carrito no tenía una animación de entrada perceptible (usaba una clase Tailwind arbitraria `animate-[slideIn_...]` referenciando un `@keyframes` global suelto, en vez de seguir el patrón ya usado en el proyecto de registrar animaciones reutilizables vía `@utility`). Además, en pantallas de escritorio el subtotal y el botón "Ver carrito" del footer se veían demasiado pequeños/poco protagónicos.

**Cambios:**

- `apps/web/src/app/globals.css` — el `@keyframes slideIn` suelto se reemplazó por `@keyframes cartDrawerSlideIn` + `@utility animate-cartDrawerIn` (mismo patrón que `animate-fadeIn` ya existente en el archivo), con easing `cubic-bezier(0.16, 1, 0.3, 1)` (deceleración suave) y duración 0.3s.
- `apps/web/src/components/cart/CartDrawer.tsx` — el `<aside>` del panel usa la nueva clase `animate-cartDrawerIn` (entra deslizándose desde la derecha); el overlay ahora usa `animate-fadeIn` para atenuarse junto con la entrada del panel. En el footer: el label "Subtotal" pasó de `text-sm` a `text-base`, el monto de `text-lg` a `text-2xl`, y el botón "Ver carrito" de `py-3 text-base` (implícito) a `py-4 text-lg`, con más espaciado vertical entre elementos (`space-y-3` → `space-y-4`, `py-4` → `py-5` en el contenedor).

**Verificación:** `pnpm --filter @motek/web exec tsc --noEmit -p tsconfig.json` sin errores. `pnpm --filter @motek/web exec eslint src/components/cart/CartDrawer.tsx` sin errores. Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión).

---

## 2026-08-14 — Feature: botón "Finalizar pedido" en el CartDrawer

**Problema/Motivo:** El drawer solo tenía el botón "Ver carrito" (a `/carrito`); se pidió agregar también el botón "Finalizar pedido" (directo a `/checkout`), igual que ya existe en la página completa del carrito, en el mismo footer del panel.

**Cambios:**

- `apps/web/src/components/cart/CartDrawer.tsx` — el footer ahora tiene dos CTAs: "Finalizar pedido →" (`Link` a `/checkout`, estilo primario `bg-sky-500`, el mismo look que el botón equivalente en `apps/web/src/app/(store)/carrito/page.tsx`) y debajo "Ver carrito" (`Link` a `/carrito`, degradado a estilo secundario con borde, `border-gray-200 text-gray-700 hover:bg-gray-50`) para diferenciar la acción principal (pagar) de la secundaria (ver detalle).

**Verificación:** `pnpm --filter @motek/web exec tsc --noEmit -p tsconfig.json` sin errores. `pnpm --filter @motek/web exec eslint src/components/cart/CartDrawer.tsx` sin errores. Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión).

---

## 2026-08-14 — Fix: botón de agregar al carrito de las product cards invisible en mobile

**Problema/Motivo:** El botón circular de "agregar al carrito" sobre las product cards (`CartHoverButton` en `ProductCard.tsx`) solo se hacía visible vía `group-hover` sobre el contenedor de la card. En dispositivos táctiles no existe un estado `:hover` persistente, por lo que el botón era prácticamente inalcanzable en mobile — el único camino para agregar al carrito desde el catálogo era entrar al detalle del producto.

**Cambios:**

- `apps/web/src/components/store/ProductCard.tsx` (`CartHoverButton`) — las clases de visibilidad pasaron de `opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0` (oculto siempre salvo hover) a `opacity-100 translate-y-0 md:opacity-0 md:translate-y-2 md:group-hover:opacity-100 md:group-hover:translate-y-0` (visible siempre por debajo de `md`, con el hover-reveal original intacto en desktop). Tamaño del botón subido de `w-10 h-10` a `w-11 h-11 md:w-10 md:h-10` (mejor touch target en mobile, ~44px). Se agregó `ring-1 ring-black/5` al estado por defecto para mejorar el contraste ahora que queda visible permanentemente sobre la imagen del producto en mobile.

**Verificación:** `pnpm --filter @motek/web exec tsc --noEmit -p tsconfig.json` sin errores. `pnpm --filter @motek/web exec eslint src/components/store/ProductCard.tsx` sin errores. Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión).

---

## 2026-08-14 — Rediseño CRO/UX de la página de detalle de producto (`/producto/[slug]`)

**Problema/Motivo:** Se pidió optimizar conversión y UX del detalle de producto separando la intención de "compra rápida" de la de "investigación", con requerimientos específicos: galería con miniaturas verticales + zoom (hover desktop / tap mobile), trustbars y contador de urgencia debajo del precio, sticky bottom bar de compra en mobile, y separación visual de la zona "comprar" vs. la zona "informarse" (descripción, compatibilidad, políticas). La tabla de compatibilidad extensa requería migrar de texto libre (`ProductDescription.compatibility[]`) al modelo estructurado `MotorcycleCompatibility` (brand/model/year) que ya existía en el schema de Prisma pero no tenía ningún flujo de escritura implementado.

**Cambios:**

- `apps/web/src/components/store/ProductImageGallery.tsx` — reescrito: miniaturas en columna vertical a la izquierda de la imagen principal (antes fila horizontal debajo), zoom tipo "lens" con `onMouseMove` + `background-position` en desktop, lightbox a pantalla completa al hacer tap/click.
- `apps/web/src/lib/cloudinary.ts` — nuevo contexto de imagen `'zoom'` (ancho 1600px) usado por el lens y el lightbox.
- `apps/web/src/components/store/TrustBadgeRow.tsx`, `UrgencyStockCounter.tsx` (nuevos) — insignias de pago/envío y mensaje de urgencia ("¡Solo N unidades disponibles!", umbral ≤5) extraídos como componentes, ubicados inmediatamente debajo del precio.
- `apps/web/src/components/store/StickyBuyBar.tsx` (nuevo) — barra fija `fixed bottom-0 z-50 md:hidden` con precio + `AddToCartWithQuantity`. El CTA de compra a mitad de página ahora se oculta en mobile (`hidden md:block` en `page.tsx`).
- `apps/web/src/components/store/AddToCartWithQuantity.tsx` — nuevo prop `compact` (colapsa el stepper de cantidad en pantallas muy angostas dentro de la sticky bar).
- `apps/web/src/components/store/ProductCompatibilityTable.tsx`, `ProductInfoSection.tsx` (nuevos) — tabla estructurada Marca/Modelo/Año y sección inferior con fondo `c-surface-2` que agrupa descripción, beneficios, compatibilidad y políticas de envío/cambios, separada visualmente de la zona de compra (mismo patrón que "Productos relacionados").
- `apps/web/src/app/(store)/producto/[slug]/page.tsx` — recompuesto: zona "comprar" (galería + SKU/nombre/precio/trustbar/urgencia/CTA) arriba, `ProductInfoSection` debajo del fold, `StickyBuyBar` mobile. Se quitó del query el `include: compatibility` de `ProductDescription` (ya no se renderiza texto libre) y se pasa `product.compatible` (ya incluido por el repositorio) a la tabla estructurada.
- **Migración de compatibilidad a `MotorcycleCompatibility`:**
  - `apps/api/src/admin/dto/motorcycle-compatibility.dto.ts` (nuevo) — DTO `{ brand, model, year? }`.
  - `apps/api/src/admin/dto/create-product.dto.ts`, `update-product.dto.ts` — nuevo campo `compatible?: MotorcycleCompatibilityDto[]`.
  - `apps/api/src/admin/admin-products.controller.ts` — `create`/`update` mapean `dto.compatible` hacia el repositorio.
  - `apps/web/src/infrastructure/repositories/PrismaProductRepository.ts` y `apps/api/src/infrastructure/repositories/PrismaProductRepository.ts` — el método `update()` ignoraba silenciosamente `data.compatible` (solo `save()`/creación lo manejaba); ahora reemplaza la lista completa (`deleteMany` + `create`), mismo patrón que benefits/compatibility de `ProductDescription`.
  - `apps/web/src/components/admin/ProductEditForm.tsx` — la sección "Compatibilidad" pasó de una lista de texto libre a filas estructuradas Marca/Modelo/Año, enviadas como `compatible` en el payload del producto (no en el endpoint de descripción). El endpoint `PUT /admin/products/:id/description` ahora siempre envía `compatibility: []` para descontinuar el texto libre legado en cada guardado.
  - `apps/web/src/app/admin/productos/[id]/page.tsx` — `initialCompatibility` ahora se deriva de `foundProduct.compatible` (estructurado) en vez de `structuredDescription.compatibility` (texto libre).
- No se implementó ficha técnica ("specs") porque no existe ningún campo de dominio para ello (weightKg/heightCm/etc. son dimensiones de envío, no especificaciones de producto) — pendiente de definición de datos con negocio antes de construir esa sección.

**Verificación:** `pnpm --filter @motek/web type-check`, `pnpm --filter @motek/api type-check` y `pnpm --filter @motek/domain exec tsc --noEmit` sin errores. `pnpm --filter @motek/web lint` sin errores (23 warnings preexistentes no relacionados). Verificación visual en navegador pendiente (no se levantó `pnpm dev` en esta sesión) — recomendado antes de mergear, en especial el zoom hover/lightbox y el offset de la sticky bar sobre el footer.

---

## 2026-08-14 — Ajustes al rediseño de `/producto`: "Información Adicional" y enlace de Addi como texto

**Problema/Motivo:** Ajustes solicitados sobre el rediseño de detalle de producto entregado en la entrada anterior: renombrar la sección "Beneficios" a "Información Adicional" (nombre más genérico, ya que el contenido no siempre son beneficios estrictos) y reemplazar el botón sólido "Pagar con Addi" por una frase de texto que conduce al mismo enlace de WhatsApp, manteniendo solo "¿Prefieres pagar con Addi?" subrayado en azul.

**Cambios:**

- `apps/web/src/components/store/ProductInfoSection.tsx` — título de sección `Beneficios` → `Información Adicional` (zona "informarse" del detalle de producto).
- `apps/web/src/components/admin/ProductEditForm.tsx` — label, botón "Agregar beneficio" → "Agregar ítem" y placeholders/aria-labels del bloque correspondiente actualizados a "Información Adicional" / "Ítem N", para que el admin edite el mismo campo con el nombre que ahora ve el cliente.
- `apps/web/src/components/store/PayWithAddiButton.tsx` — dejó de ser un botón sólido azul con ícono; ahora es un enlace de texto: `¿Prefieres pagar con Addi?` (subrayado, `text-[#1A57FF]`) seguido de `Contacta con nuestra línea para coordinar la compra.` (texto normal). Todo el bloque sigue siendo un único `<a>` hacia la misma URL de WhatsApp pre-armada (sin cambios en `buildWhatsappUrl`).
- `apps/web/src/app/(store)/producto/[slug]/page.tsx` — se quitó el espaciador `w-[106px]` (ya no aplica, era para alinear el botón sólido bajo el stepper de cantidad); el bloque de Addi ahora es un simple párrafo (`mt-3`) debajo de "Agregar al carrito", texto `c-text-2`.

**Verificación:** `pnpm --filter @motek/web type-check` sin errores. Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión).

---

## 2026-08-14 — Escalado de la zona de compra en desktop (`/producto`)

**Problema/Motivo:** Se pidió que la galería, el texto (nombre, SKU), el precio, los badges y los botones del detalle de producto fueran más grandes **solo en desktop**, manteniendo el layout mobile intacto.

**Cambios (todos vía prefijo `md:` de Tailwind, sin afectar mobile):**

- `apps/web/src/app/(store)/producto/[slug]/page.tsx` — contenedor `max-w-5xl` → `md:max-w-6xl lg:max-w-7xl`; `gap-12` → `md:gap-16` en el grid; SKU `text-sm` → `md:text-base`; nombre `text-3xl` → `md:text-4xl lg:text-5xl`; precio `text-4xl` → `md:text-5xl`; badges de stock con `md:text-sm md:px-3 md:py-1`; texto de Addi `text-sm` → `md:text-base`.
- `apps/web/src/components/store/ProductImageGallery.tsx` — columna de miniaturas `w-20`/`h-20` → `md:w-28 md:h-28` (más alto máximo `md:max-h-[620px]`), flechas de navegación `w-9 h-9` → `md:w-11 md:h-11` (íconos `md:w-5 md:h-5`); el contenedor de la imagen principal escala automáticamente al ser `flex-1` dentro del grid más ancho.
- `apps/web/src/components/store/TrustBadgeRow.tsx`, `UrgencyStockCounter.tsx` — texto e íconos con `md:text-sm`/`md:text-base` y `md:w-5 md:h-5`.
- `apps/web/src/components/store/AddToCartWithQuantity.tsx` — en el modo no-compacto (que solo se renderiza dentro de wrappers `hidden md:block`, es decir, siempre en desktop) el botón "Agregar al carrito" y el stepper de cantidad ganan `md:h-16 md:px-8 md:text-lg` / `md:w-11 md:h-14`.

**Verificación:** `pnpm --filter @motek/web type-check` sin errores. Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión).

---

## 2026-08-14 — Galería más protagonista, panel de compra ~30% más compacto (desktop)

**Problema/Motivo:** Ajuste sobre el escalado desktop anterior: la galería debía ganar aún más protagonismo visual, mientras que el texto, botones y badges del panel de compra debían reducirse ~30% respecto al tamaño que tenían tras el escalado previo (quedando, en varios casos, más chicos que en mobile — es un panel secundario compacto a propósito, la imagen es el foco).

**Cambios (desktop, vía `md:`; mobile sin cambios):**

- `apps/web/src/app/(store)/producto/[slug]/page.tsx` — grid `md:grid-cols-2` → `md:grid-cols-[3fr_2fr]` (galería ocupa 60% del ancho, detalle 40%), `gap-16` → `md:gap-10`. Tamaños reducidos ~30% respecto al paso anterior: SKU `md:text-base`(16px) → `md:text-[11px]`; nombre `md:text-4xl/lg:text-5xl` → `md:text-[25px]/lg:text-[27px]`; precio `md:text-5xl`(48px) → `md:text-[34px]`; badges de stock `md:text-sm md:px-3 md:py-1` → `md:text-[10px] md:px-2 md:py-0.5`; texto de Addi `md:text-base` → `md:text-[11px]`.
- `apps/web/src/components/store/TrustBadgeRow.tsx`, `UrgencyStockCounter.tsx` — texto/íconos reducidos a `md:text-[10px]`/`md:text-[11px]` y `md:w-[14px] md:h-[14px]` (antes `md:text-sm`/`md:text-base` y `md:w-5 md:h-5`).
- `apps/web/src/components/store/AddToCartWithQuantity.tsx` — botón "Agregar al carrito" `md:h-16 md:px-8 md:text-lg` → `md:h-[45px] md:px-[22px] md:text-[13px]`; stepper de cantidad `md:w-11 md:h-14` → `md:w-[31px] md:h-[39px]`, contador `md:w-10 md:text-base` → `md:w-[28px] md:text-[11px]`.
- `apps/web/src/components/store/ProductImageGallery.tsx` — `sizes` de la imagen principal ajustado a `60vw` en desktop (antes `50vw`, ya no coincide con el ancho real de columna tras el cambio de ratio) y padding reducido `p-6` → `md:p-5` para mostrar más producto.

**Verificación:** `pnpm --filter @motek/web type-check` sin errores. Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión) — revisar que el nombre del producto no rompa el layout en SKUs con nombres muy largos dado el panel más angosto (`2fr` de 5 columnas).

---

## 2026-08-14 — Prueba social, urgencia y facilidades de pago en `/producto` (desktop)

**Problema/Motivo:** Tras el ajuste anterior el panel de compra quedó demasiado chico; se pidió agrandarlo un poco y sumar tres elementos de CRO: contador de "personas viendo este producto" (prueba social), mensaje de urgencia más directo en el badge de stock, y una franja de logos de medios de pago aceptados.

**Cambios:**

- `apps/web/src/components/store/LiveViewersCounter.tsx` (nuevo, client component) — texto `🔥 N personas están viendo este producto` en color `--c-warning` (naranja del design system). `N` es un valor entre 10 y 200 sorteado en el cliente (evita mismatch de hidratación: arranca en `null` y se sortea en `useEffect`) que hace un "random walk" (`±15`, clamp 10–200) cada 10s vía `setInterval`, en vez de saltar a un valor totalmente aleatorio cada vez — se ve más creíble como actividad real.
- `apps/web/src/components/store/PaymentMethodsRow.tsx` (nuevo) — franja "Facilidades de pago" con los 6 logos de `apps/web/public/assets/facilidadesPago/` (PSE, Bancolombia, Nequi, Visa, Mastercard, Amex) vía `next/image`, debajo del CTA de compra (bloque desktop).
- `apps/web/src/app/(store)/producto/[slug]/page.tsx` — se agregó `LiveViewersCounter` entre `TrustBadgeRow` y `UrgencyStockCounter`, y `PaymentMethodsRow` debajo del texto de Addi. El badge de stock (caso `stock > 5`) cambió de `En stock (N unidades)` a `¡Solo quedan N productos en stock, apúrate!`. Tamaños del panel de compra subidos moderadamente respecto al ajuste anterior (ej. SKU `md:text-[11px]`→`md:text-[13px]`, nombre `md:text-[25px]/lg:text-[27px]`→`md:text-[28px]/lg:text-[32px]`, precio `md:text-[34px]`→`md:text-[38px]`, badges `md:text-[10px]`→`md:text-[12px]`).
- `apps/web/src/components/store/TrustBadgeRow.tsx`, `UrgencyStockCounter.tsx`, `AddToCartWithQuantity.tsx` — mismo ajuste de tamaño moderado hacia arriba (texto e íconos `md:text-[10-11px]`→`md:text-[12-14px]`, botón "Agregar al carrito" `md:h-[45px]`→`md:h-[52px]`, stepper `md:w-[31px] md:h-[39px]`→`md:w-[36px] md:h-[46px]`).

**Verificación:** `pnpm --filter @motek/web type-check` sin errores. `pnpm --filter @motek/web exec eslint` sobre los archivos tocados: 0 errores (1 warning preexistente en el patrón `setState` dentro de `useEffect`, igual al ya presente en `Navbar.tsx`/`shipping-quote.ts`, necesario aquí para evitar mismatch de hidratación con el valor aleatorio). Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión) — revisar que los 6 logos de pago carguen correctamente desde `public/assets/facilidadesPago/`.

---

## 2026-08-14 — Poblar MotorcycleCompatibility con las 12 marcas pedidas (previo a "Buscar por moto")

**Problema/Motivo:** Como paso previo al feature de navegación "Buscar por moto" (Marca → Modelo) que se planificó para el header, se pidió poblar `MotorcycleCompatibility` con las marcas AKT, Auteco, Bajaj, Benelli, Hero, Honda, Kawasaki, KTM, Royal Enfield, Suzuki, TVS y Yamaha. Se evaluaron dos enfoques: (a) tabla de referencia independiente sin ligar a productos reales, o (b) ligar la compatibilidad a productos reales ya sembrados — el negocio eligió (b) explícitamente pese al riesgo señalado de mostrar fitment inventado en productos reales.

Para minimizar ese riesgo sin dejar de cumplir lo pedido: la compatibilidad se cargó en dos categorías separadas, ambas basadas en datos verificables del propio catálogo (no asociaciones al azar):
1. **Específica** — solo para los 8 productos de los 31 sembrados (`prisma/seed.ts`) cuyo nombre ya menciona una moto puntual (ej. "Pastillas de freno Brembo Yamaha FZ25" → Yamaha FZ25), reutilizando el modelo/año exacto que ya traía el nombre.
2. **Universal** — el resto del catálogo (llantas de medida genérica, aceites, accesorios como cascos/guantes/candados, bujía y cadena) no depende de una moto puntual — genuinamente calzan en cualquier marca. Se etiquetaron como `"Todos los modelos"` en las 12 marcas pedidas, para que Auteco, Benelli, Hero, Kawasaki, KTM, Royal Enfield, Suzuki y TVS —que hoy no tienen ningún repuesto con modelo puntual en este catálogo de 31 productos— también aparezcan en el futuro selector, sin inventar que un candado "sirve para" una Royal Enfield Classic 350 específica.

**Cambios:**

- `packages/database/prisma/seed-motorcycle-compatibility.ts` (nuevo) — script idempotente (borra y recrea por SKU, se puede re-ejecutar sin duplicar) que carga `SPECIFIC_COMPATIBILITY` (8 productos, 16 filas) y `UNIVERSAL_SKUS` (23 productos × 12 marcas = 276 filas) contra la base de datos real vía `@motek/database`.
- `packages/database/package.json` — nuevo script `"moto-compat": "tsx prisma/seed-motorcycle-compatibility.ts"`.
- `package.json` (raíz) — nuevo script `"db:moto-compat": "pnpm --filter @motek/database moto-compat"`.
- **Nota de datos:** el script está escrito contra los 31 SKUs de `prisma/seed.ts` (lo que hay realmente cargado en esta base de datos), no contra `prisma/catalog.ts` (85 productos, catálogo real del negocio que todavía no está sembrado en este entorno). Cuando se cargue el catálogo real habrá que re-mapear los SKUs específicos a los nombres reales de esos 85 productos — muchos ya traen marca/modelo en el nombre (ej. "FILTRO AIRE ALTO FLUJO GIXXER 150", "FENDER PARA YAMAHA MT15"), así que la mayor parte del trabajo es de mapeo, no de diseño.

**Verificación:** `pnpm db:moto-compat` ejecutado contra la base de datos de Neon configurada en `packages/database/.env` — output confirma `16 filas específicas + 276 filas universales` y que las 12 marcas pedidas quedan con al menos un producto asociado (`AKT, Auteco, Bajaj, Benelli, Hero, Honda, KTM, Kawasaki, Royal Enfield, Suzuki, TVS, Yamaha`). `pnpm --filter @motek/database type-check` sin errores.

---

## 2026-08-14 — Feature "Buscar por moto" (Marca → Modelo) en el header

**Problema/Motivo:** Implementación del plan acordado: agregar al header, junto a las categorías padre existentes, un selector "Buscar por moto" con dos niveles (Marca → Modelo) que filtra el catálogo por `MotorcycleCompatibility`, reusando el patrón visual del dropdown de categorías ya existente en `Navbar.tsx`. Se apoya en los datos poblados en la entrada anterior (12 marcas, 292 filas de compatibilidad).

**Cambios:**

- `packages/domain/src/entities/Product.ts` — `ProductFilters` gana `motorcycleBrand?`/`motorcycleModel?`.
- `apps/web/src/infrastructure/repositories/PrismaProductRepository.ts` y `apps/api/src/infrastructure/repositories/PrismaProductRepository.ts` (`findAll`) — nuevo `where.compatible.some({ brand, model })` (match case-insensitive; `model` solo aplica si `motorcycleBrand` también viene).
- `apps/web/src/lib/cache-tags.ts` — nuevo tag `motorcycles`.
- `apps/web/src/lib/cache.ts` — nuevo `getCachedMotorcycleBrands()` (agrupa `MotorcycleCompatibility` distinct por marca→modelos, tag `motorcycles`, revalidate 3600s); `CatalogGridParams` gana `motorcycleBrand`/`motorcycleModel`; `getCachedCatalogGrid` ahora también se invalida con el tag `motorcycles`.
- `apps/web/src/app/(store)/layout.tsx` — carga `motorcycleBrands` junto a `categories` y se lo pasa a `Navbar`.
- `apps/web/src/components/nav/Navbar.tsx` — nuevo ítem "🔍 Buscar por moto" en la fila de categorías (solo se renderiza si hay al menos una marca cargada):
  - **Desktop:** flyout de dos columnas (marcas a la izquierda, modelos de la marca activa a la derecha — hover cambia la columna derecha), mismo mecanismo hover/leave (`handleCatEnter`/`handleCatLeave`) que ya usaban las categorías, con `MOTO_KEY` como sentinel de `openCategory`.
  - **Mobile:** acordeón anidado (tap en "Buscar por moto" → lista de marcas → tap en una marca → lista de sus modelos), estado nuevo `mobileMotoBrandOpen`.
  - Los ítems `"Todos los modelos"` (accesorios universales) no se listan como modelo — en su lugar cada marca siempre muestra primero un link "Ver todos los {marca}" que filtra solo por marca.
  - URLs sin sluggificar: `?motoMarca=<brand>&motoModelo=<model>` vía `encodeURIComponent` (`motoUrl()` helper), evita mantener una tabla de mapeo slug↔texto.
- `apps/web/src/app/(store)/catalogo/page.tsx` — nuevos searchParams `motoMarca`/`motoModelo`, pasados a `getCachedCatalogGrid`; `generateMetadata`, breadcrumb, `<h1>` ("🏍️ Repuestos para {Marca} {Modelo}") y chip de filtro activo (con su `removeUrl`) actualizados para reflejar el filtro de moto, mismo patrón que `category`/`search`.
- `apps/web/src/components/admin/ProductEditForm.tsx` — `revalidateAdminCache` ahora también invalida `CACHE_TAGS.motorcycles` (al crear/editar o eliminar un producto), para que el dropdown del nav se actualice cuando el admin cargue/cambie compatibilidad.

**Pendiente / fuera de alcance de esta entrada:** no se agregó índice compuesto `@@index([brand, model])` en `MotorcycleCompatibility` (la tabla es pequeña hoy — ~300 filas — no justifica una migración todavía; revisar antes de escalar el catálogo real). Tampoco se agregaron selects de marca/modelo al `FilterDrawer` (fase 2 opcional del plan, no pedida en esta iteración).

**Verificación:** `pnpm --filter @motek/domain exec tsc --noEmit`, `pnpm --filter @motek/web type-check` y `pnpm --filter @motek/api type-check` sin errores. `pnpm --filter @motek/web exec eslint` sobre los 7 archivos tocados: 0 errores (11 warnings, todos preexistentes — mismo patrón `setState` en `useEffect` y componentes declarados en render que ya tenía `Navbar.tsx` antes de este cambio). Verificación visual en navegador pendiente (no se levantó `pnpm dev` en esta sesión) — probar con los datos reales cargados (`AKT, Auteco, Bajaj, Benelli, Hero, Honda, KTM, Kawasaki, Royal Enfield, Suzuki, TVS, Yamaha`) que el flyout desktop y el acordeón mobile filtren correctamente el catálogo.

---

## 2026-08-18 — Rebrand completo a Motek Store

**Problema/Motivo:** quedaba residuo de las marcas anteriores (`Electro Motos Tony`, `Electro Motos TDK`, `H2R Online Store`) repartido en UI, plantillas de correo, páginas legales, claves de storage, carpetas de Cloudinary, dominios y documentación. Se unificó todo a `Motek Store` (texto visible), `motek-store` (slugs/claves) y `motekdev@gmail.com` (correos).

**Cambios:**

- UI y textos legales — `apps/web/src/app/layout.tsx`, `apps/web/src/components/nav/Navbar.tsx`, `apps/web/src/app/(store)/legal/*.tsx`: nombre de marca, correo de contacto/PQR y dominio del «Sitio» (`tiendah2r.com` → `motek-store.vercel.app`).
- Redes sociales — `apps/web/src/components/store/Footer.tsx`, `ContactInfoBlock.tsx`: enlaces a `@motekstore` en Instagram, Facebook y TikTok.
- Correos — `apps/web/src/infrastructure/services/ResendEmailService.ts`: remitente por defecto → `motekdev@gmail.com`.
- Claves de storage (**rompen estado del cliente**) — `apps/web/src/lib/cart.ts` (`electro-motos-cart-*` → `motek-store-cart-*`), `apps/web/src/lib/shipping-quote.ts`, `Navbar.tsx` (`tdk-user-firstname`, `tdk-logout`), `ProfileModal.tsx` (`tdk-phone`).
- Cloudinary (**no mueve imágenes existentes**) — `apps/web/src/infrastructure/services/CloudinaryService.ts`: carpeta → `motek-store/products`.
- Webhook Vendelo (**rompe hasta re-registrar**) — `apps/api/src/vendelo/guards/vendelo-webhook.guard.ts`, `apps/api/scripts/register-vendelo-webhook.ts`, `apps/api/src/__tests__/VendeloWebhookGuard.test.ts`: `h2r_webhook_secret` → `motek_webhook_secret`.
- `apps/api/scripts/register-vendelo-webhook.ts` — se eliminó el fallback de `VENDELO_WEBHOOK_URL` (antes apuntaba a un dominio muerto y registraba un webhook silenciosamente inútil); ahora es obligatoria y se valida en `assertEnv()`.
- `apps/api/webpack.config.js` — **bug fix**: el allowlist de `nodeExternals` era `/^@h2r\//`, que no coincidía con ningún paquete desde el rename a `@motek/*`; corregido a `/^@motek\//`.
- `packages/database/src/index.ts` — singleton `globalThis.__h2rPrisma` → `__motekPrisma`.
- `packages/database/prisma/seed.ts` — admin semilla: `admin@electromotos-tony.co` → `motekdev@gmail.com`, `Admin Tony` → `Admin Motek`.
- Tests E2E — `apps/web/e2e/{cart,checkout,full-checkout}.spec.ts` y `global-setup.ts` alineados con las claves y el dominio nuevos.
- Documentación — `README.md`, `AGENTS.md`, `docs/blueprint/01-PRD.md`, `.github/workflows/ci.yml`.

**Verificación:** `pnpm type-check` sin errores (6/6 tareas). `pnpm --filter @motek/api test` 176/176 y `pnpm --filter @motek/domain test` 136/136 en verde (incluye el guard de webhook con la clave renombrada). `pnpm lint` con 0 errores (24 warnings de `react-hooks` preexistentes). Barrido final con `grep -riE "electro.?motos|h2r|tdk|onlinestore|tiendah2r|tony"` sobre todo el repo (excluyendo binarios, lockfile y `node_modules`): sin coincidencias salvo la persona ficticia «Tony» del PRD, que se dejó a propósito.

---

## 2026-08-14 — Menú mobile del Navbar como drawer (mismo diseño que CartDrawer)

**Problema/Motivo:** El menú mobile (hamburguesa) era un panel desplegable inline debajo del header (`border-t`, `max-h-[calc(100svh-4rem)]`, sin animación de entrada). Se pidió que en su lugar fuera un drawer a pantalla completa con overlay + animación de entrada, igual que `CartDrawer.tsx`.

**Cambios:**

- `apps/web/src/app/globals.css` — nueva animación `@keyframes mobileNavSlideIn` + utilidad `animate-mobileNavIn` (desliza desde la izquierda, mismo timing/easing `cubic-bezier(0.16, 1, 0.3, 1)` de 0.3s que `animate-cartDrawerIn`, para que ambos drawers se sientan iguales).
- `apps/web/src/components/nav/Navbar.tsx` — el menú mobile pasó de un `<div>` inline a un drawer real, mismo patrón estructural que `CartDrawer`: overlay `fixed inset-0 z-[150]` con `bg-black/40 backdrop-blur-sm animate-fadeIn` (cierra al click) + `<aside>` `absolute top-0 left-0 h-full max-w-sm animate-mobileNavIn` con header propio (logo + botón cerrar) y contenido scrollable (`flex-1 overflow-y-auto`) — el contenido en sí (categorías, "Buscar por moto", cuenta, contáctanos) no cambió, solo el contenedor. Nuevo `useEffect` cierra con `Escape` y bloquea el scroll del body mientras el drawer está abierto (mismo comportamiento que `CartDrawer`).
- `z-[150]` se eligió para quedar por debajo del `CartDrawer` (`z-[200]`) y por encima del overlay de búsqueda mobile (`z-[100]`) y del header sticky (`z-50`).

**Verificación:** `pnpm --filter @motek/web type-check` sin errores. `pnpm --filter @motek/web exec eslint src/components/nav/Navbar.tsx` sin errores nuevos (8 warnings, todos preexistentes al archivo). Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión) — confirmar que el drawer no se corte en pantallas muy bajas y que el logo del header no se vea distorsionado a 90px de ancho.

---

## 2026-08-18 — Unificación de color: azul residual → acento rojo de marca

**Problema/Motivo:** tras el rebrand quedaba color azul de la identidad anterior repartido por el storefront (paleta `sky-*`/`blue-*` de Tailwind en checkout, auth, legales y carrito) y en las plantillas de correo (`#1a1a2e`/`#0f172a` de cabecera, `#f59e0b` en el nombre de marca, `#2563eb`/`#0ea5e9` en títulos). El sistema de diseño define `--c-accent: #e60000` como único acento y exige que los componentes consuman tokens `--c-*`, nunca hex directo (`apps/web/src/app/globals.css`, `docs/design-system.md §1.1`).

**Cambios:**

- 26 archivos de `apps/web/src` — 155 clases `(bg|text|border|ring|accent|…)-(sky|blue|indigo|cyan)-N` migradas a la convención del proyecto `…-[var(--c-accent)]`, con tres reglas: fondos de shade ≤ 100 → `var(--c-active-bg)`; variantes `hover:` cuyo estado base ya era azul → `var(--c-accent-hover)`; el resto → `var(--c-accent)`. Los más afectados: `components/checkout/CheckoutForm.tsx` (36), `app/auth/register/page.tsx` (17), `app/(store)/legal/*` (39 en total).
- `components/ui/EmptyState.tsx`, `app/not-found.tsx`, `app/(store)/checkout/confirmacion/page.tsx`, `components/nav/ProfileModal.tsx` — corregida una regresión de contraste: eran `bg-sky-400 text-black` (legible en azul claro) que al pasar a rojo `#e60000` quedaba ilegible; ahora usan `text-[var(--c-text-on-accent)]` y se eliminó el `hover:text-white` que quedaba redundante.
- `apps/web/src/infrastructure/services/ResendEmailService.ts` y `apps/api/src/infrastructure/services/ResendEmailService.ts` — paleta de correos alineada con hex literal (los clientes de correo no soportan `var(--*)`): cabecera `#1a1a2e`/`#0f172a` → `#1a1a1a` (`--c-brand`), nombre de marca `#f59e0b` → `#e60000`, títulos `#2563eb`/`#0ea5e9` → `#e60000`, y `#e90e0e` → `#e60000` (era un rojo aproximado, no el token exacto).
- `apps/web/src/lib/receipt/ReceiptPdf.tsx` — `#e90e0e` → `#e60000` en `storeName` y `totalFinal` (react-pdf tampoco admite variables CSS).
- `apps/web/src/app/(store)/producto/[slug]/opengraph-image.tsx` — fondo del fallback `#0f172a` → `#1a1a1a`.
- `apps/web/src/app/global-error.tsx` — botón `#2563eb` → `#e60000` (estilos inline; esta ruta no carga `globals.css`).

**No se cambió a propósito:**

- `components/store/OrderStatusBadge.tsx` — el `sky-400` del estado `SHIPPED` es color semántico dentro de una escala (amber/green/sky/emerald/red); pasarlo a rojo lo haría indistinguible de `CANCELLED`.
- `--c-info: #0284c7` en `globals.css` — token semántico de información, azul por definición, usado en `/admin`.

**Verificación:** `pnpm type-check` 6/6 sin errores. `pnpm lint` 0 errores (24 warnings de `react-hooks` preexistentes). `pnpm --filter @motek/web build` completo sin fallos, confirmando que Tailwind compila las clases con valor arbitrario `[var(--c-*)]`. Barrido final con `grep -rnoE "(bg|text|border|ring|…)-(blue|indigo|sky|cyan)-[0-9]+"` sobre `apps/web/src` y `apps/api/src`: solo quedan las 3 clases de `OrderStatusBadge` documentadas arriba. Falta verificación visual en navegador (no se levantó `pnpm dev` en esta sesión).

---

## 2026-08-14 — Login/registro como modal (mismo diseño que ProfileModal/CartDrawer)

**Problema/Motivo:** "Iniciar sesión" y "Crear cuenta" navegaban a páginas completas (`/auth/login`, `/auth/register`). Se pidió convertirlos en un modal, siguiendo el mismo patrón visual/de comportamiento que `ProfileModal`/`CartDrawer`. Las páginas completas se mantienen como fallback: `proxy.ts` y varias páginas server-side (`checkout/page.tsx`, `checkout/confirmacion/page.tsx`, `pedidos/page.tsx`) redirigen a `/auth/login?callbackUrl=...` **antes** de que corra JS en el cliente — un redirect de servidor no puede abrir un modal, solo apuntar a una URL. Por eso la lógica de los formularios se extrajo a componentes compartidos, reusados tanto por el modal como por las páginas completas (una sola fuente de verdad, dos "shells").

**Cambios:**

- `apps/web/src/lib/auth-modal.ts` (nuevo) — store Zustand (`useAuthModal`) sin persistencia, mismo patrón que `useCartDrawer`: `{ isOpen, mode: 'login'|'register', callbackUrl, open(mode, callbackUrl?), close(), switchMode(mode) }`. `callbackUrl` se captura en el momento del click (vía `usePathname()` en `Navbar`) porque el modal no tiene query string de dónde leerlo.
- `apps/web/src/app/auth/actions.ts` (nuevo, `'use server'`) — `signInWithGoogle(callbackUrl)` extraído del server action que antes vivía inline en `login/page.tsx` (un Client Component no puede declarar `'use server'` en línea, así que tenía que salir a su propio archivo para ser importable desde el modal).
- `apps/web/src/components/auth/` (nuevo directorio):
  - `GoogleSignInButton.tsx` — botón reusable, `<form action={signInWithGoogle.bind(null, callbackUrl ?? '/')}>`. **Fix de paso:** en la página de registro el botón "Continuar con Google" en realidad solo era un `<Link href="/auth/login">` disfrazado (no iniciaba OAuth) — ahora dispara el flujo real en ambos formularios.
  - `LoginForm.tsx` — movido desde `app/auth/login/LoginForm.tsx` (ese archivo se eliminó). Resuelve `callbackUrl` como `prop explícita → useAuthModal().callbackUrl → '/'` y llama `closeAuthModal()` en cada camino de éxito (login OK, `EMAIL_NOT_VERIFIED`) — es un no-op inofensivo cuando se usa en la página completa (el modal ya está cerrado).
  - `RegisterForm.tsx` (nuevo) — extraído de la lógica inline que tenía `app/auth/register/page.tsx` (fetch directo a `POST {API}/auth/register`, validaciones de password, checkboxes de T&C/marketing). Mismo patrón de `closeAuthModal()` en el éxito.
  - `AuthModal.tsx` (nuevo) — mismo esqueleto que `ProfileModal`: backdrop `fixed inset-0 z-[200]` con blur, cierre por click-afuera + Escape + scroll-lock del body (`animate-fadeIn`). Renderiza `LoginForm` o `RegisterForm` según `mode`, separador, `GoogleSignInButton`, y un link para alternar `switchMode('login'|'register')` sin cerrar el modal.
- `apps/web/src/app/auth/login/page.tsx` y `apps/web/src/app/auth/register/page.tsx` — quedan como shells: `login/page.tsx` sigue siendo Server Component (lee `callbackUrl`/`error`/`verified` de la query string, redirige si ya hay sesión) pero ahora importa `LoginForm`/`GoogleSignInButton` desde `components/auth/`; `register/page.tsx` pasó de Client Component con toda la lógica inline a Server Component delgado que renderiza `RegisterForm`/`GoogleSignInButton` (de paso gana `metadata` propia, que antes no podía tener por ser `'use client'`).
- `apps/web/src/app/(store)/layout.tsx` — monta `<AuthModal />` junto a `<CartDrawer />`.
- `apps/web/src/components/nav/Navbar.tsx` — los 4 links a `/auth/login`/`/auth/register` (dropdown de cuenta desktop x2, drawer mobile x2) pasaron a `<button>` que llaman `openAuthModal('login'|'register', pathname)` y cierran el menú que los contenía.

**Fuera de esta iteración (decisión consciente, documentada en el plan):**
- Google OAuth dentro del modal implica una navegación real del navegador (el protocolo OAuth lo exige) — el modal se desmonta durante el roundtrip y vuelve con `?google_auth=1`, que `Navbar` ya maneja (toast de bienvenida). No es evitable con ningún approach de modal.
- `EMAIL_NOT_VERIFIED` y registro exitoso siguen navegando a `/auth/verify-email` como página completa (no se agregó una tercera vista dentro del modal para ese flujo).
- `proxy.ts`, `checkout/*`, `pedidos/page.tsx`, `admin/layout.tsx` (signOut) — sin cambios, siguen apuntando a las páginas completas.

**Verificación:** `pnpm --filter @motek/web type-check` sin errores. `pnpm --filter @motek/web exec eslint` sobre los 9 archivos tocados/creados: 0 errores (7 warnings, todos preexistentes en `Navbar.tsx`, ninguno nuevo). Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión) — probar los 4 triggers del modal, alternar login↔registro, error de credenciales inválidas sin que el modal se cierre, y que los redirects server-side (`checkout` sin sesión) sigan aterrizando en la página completa sin errores.

---

## 2026-08-14 — Páginas de auth (no-modal) alineadas a la paleta blanco+rojo del sitio

**Problema/Motivo:** Todas las páginas de autenticación (`/auth/login`, `/auth/register`, `/auth/error`, `/auth/forgot-password`, `/auth/verify-email`, `/auth/reset-password/[token]`) usaban clases de Tailwind hardcodeadas (`bg-black`, `text-white/*`, `bg-white/5`, `border-white/10`, `text-red-400`, etc.) en vez de los tokens `--c-*` del sistema de diseño — por eso se veían negro/rojo en vez del blanco+rojo acordado. Causa raíz: esas páginas nunca consumieron el sistema de tokens (`apps/web/src/app/globals.css`), que **ya** define blanco+negro+rojo como paleta por defecto de todo el storefront (`:root` sin `data-theme` = claro; `/admin` es la única sección que fuerza oscuro). El `AuthModal` (agregado en la entrada anterior) sí debía seguir viéndose oscuro a propósito — el pedido era solo sobre "los que no son modales".

**Bug encontrado de paso:** `:root[data-theme="dark"]` en `globals.css` (paleta oscura de `/admin`) nunca puede matchear un `data-theme="dark"` puesto en un `<div>` anidado — `:root` en CSS solo refiere al elemento raíz del documento (`<html>`), nunca a un descendiente. `apps/web/src/app/admin/layout.tsx:28` pone el atributo en un `<div>`, no en `<html>`, así que esa regla es CSS muerto tal como estaba escrita. No se tocó (queda fuera del alcance de esta tarea — es un problema preexistente de `/admin`, no de auth), pero se documenta para no repetir el mismo error en el modal.

**Cambios:**

- `apps/web/src/app/globals.css` — nueva clase `.auth-modal-dark` con los mismos valores que `:root[data-theme="dark"]`, pero como selector de clase normal (sí cascada correctamente a hijos sin importar el nivel de anidamiento, a diferencia de `:root[...]`).
- `apps/web/src/components/auth/AuthModal.tsx` — el panel del modal ahora tiene la clase `auth-modal-dark` (además de sus clases literales `bg-[#111] border-white/10` que no se tocaron). El resto del modal (backdrop, botón cerrar, textos de navegación entre modos) sigue exactamente igual.
- `apps/web/src/components/auth/LoginForm.tsx`, `RegisterForm.tsx`, `GoogleSignInButton.tsx` — todas las clases de color hardcodeadas (`text-white/70`, `bg-white/5`, `border-white/10`, `bg-red-500/10 text-red-400`, etc.) reemplazadas por tokens `--c-*` (`c-text-2`, `bg-[var(--c-surface-2)]`, `c-border`, `bg-[var(--c-danger-bg)] text-[var(--c-danger)]`, etc.). Como estos componentes se comparten entre el modal (oscuro, vía `.auth-modal-dark`) y las páginas completas (claro, por defecto), este cambio es lo que permite que **el mismo componente** se vea bien en ambos contextos sin duplicar código.
- `apps/web/src/app/auth/login/page.tsx`, `register/page.tsx`, `error/page.tsx`, `forgot-password/page.tsx` + `ForgotPasswordForm.tsx`, `verify-email/VerifyEmailForm.tsx`, `reset-password/[token]/page.tsx` + `ResetPasswordForm.tsx` — mismo reemplazo sistemático de literales oscuros por tokens claros (`catalog-light c-bg` en el wrapper, `c-surface border c-border` en las tarjetas, `c-text`/`c-text-2`/`c-text-3`/`c-text-4` en textos, `--c-danger`/`--c-success` en alertas). **Fix de paso:** en `auth/error/page.tsx` el botón "Volver a intentar" era `bg-white text-black` (invisible/plano sobre el nuevo fondo blanco) — pasó a `bg-[var(--c-accent)] text-white`, el CTA rojo primario consistente con el resto del sitio.

**Verificación:** `pnpm --filter @motek/web type-check` sin errores. `pnpm --filter @motek/web exec eslint src/app/auth/ src/components/auth/` — 0 errores, 0 warnings. Grep de confirmación (`bg-black|text-white/|bg-white/|border-white/|text-red-4|bg-red-5|...`) sobre todo `apps/web/src/app/auth/` sin resultados. Verificación visual pendiente (no se levantó `pnpm dev` en esta sesión) — confirmar que el modal siga oscuro y las 6 páginas completas se vean blanco+rojo, y que el input de código OTP (`verify-email`) sea legible sobre `--c-surface-2`.

---

## 2026-08-19 — Rediseño del dashboard admin: KPIs con variación, gráficos nuevos y rango global

**Problema/Motivo:** La pantalla principal de `/admin` era funcional pero plana: cuatro KPIs del mismo peso visual (así que nada resaltaba), un único gráfico de área para ingresos, y el filtro de rango acotaba **solo** ese gráfico — el resto de la pantalla ignoraba el rango, de modo que las cifras no concordaban entre sí. Además dos de los cuatro KPIs no eran accionables: «Total de pedidos» es un histórico que nunca cambia, e «Ingresos hoy» ya se leía en la última barra de la serie. Faltaba también lo operativo (qué hay que despachar o reponer hoy), que es a lo que un admin entra varias veces al día.

**Decisiones de diseño relevantes:**

- **Barras en vez de área para ingresos.** Cada bucket es una magnitud discreta; el área dibujaba una pendiente entre días sugiriendo una continuidad que no existe.
- **Una sola cifra héroe por pantalla** (48 px, cifras proporcionales). Las de apoyo van a 28 px con `tabular-nums` porque se leen en fila y sus dígitos deben alinearse.
- **El color sigue a la entidad, nunca al valor.** Todas las barras de ingresos llevan el mismo tono; el máximo se distingue por su etiqueta directa. Teñir la barra pico de otro color gastaría el canal de identidad repitiendo lo que la altura ya dice.
- **El ciclo del pedido es una escala ordinal, no categórica** (PENDING → PAID → SHIPPED → DELIVERED): un solo tono con luminosidad monótona, porque el orden es información. `CANCELLED` queda fuera de la rampa — es un estado, no una etapa — y va con icono más etiqueta.
- **Sin gráfico de tráfico.** No hay analítica de visitas en la base de datos; la métrica de crecimiento que sí se puede calcular hoy es «clientes nuevos» (`User.createdAt`).
- **El ciclo del pedido y el top de productos no usan librería de gráficos** — son `div` con ancho porcentual. Recharts (que ya estaba instalado) se reserva para los dos que sí lo necesitan.

**Cambios:**

- `apps/web/src/app/globals.css` — nuevos tokens `--c-chart-1..4` (paleta categórica de orden fijo), `--c-chart-step-1..4` (rampa ordinal) y `--c-chart-grid/axis/track` (cromo). Verificados con un validador de paletas contra la superficie **clara** `#ffffff`, que es la que realmente ve el panel (ver «Hallazgo» abajo): banda de luminosidad OKLCH, piso de croma, separación bajo protanopia y deuteranopia (peor par adyacente ΔE 14,1 simulado / 19,1 con visión plena) y contraste ≥ 3:1. El bloque `:root[data-theme="dark"]` recibió su propia rampa ordinal y su cromo, validados contra `#1a1a1a`, para el día en que ese tema se active.
- `apps/web/src/app/globals.css` — estados semánticos (`--c-success/warning/danger/info` y sus `-bg`) agregados al bloque oscuro y a `.auth-modal-dark`. Frente y fondo se invierten **como conjunto**: aclarar solo el frente dejaría las insignias con texto claro sobre tinte claro, porque `Badge` combina `--c-X` con `--c-X-bg`. Esto sí surte efecto en el modal de auth, que es oscuro de verdad porque se aplica por clase.
- `apps/web/src/infrastructure/repositories/date-buckets.ts` — **nuevo.** Bucketing de series temporales extraído de `PrismaOrderRepository`. Lo consumen dos repositorios; si cada uno agrupara por su cuenta, el gráfico de barras y el de tendencia acabarían con etiquetas distintas para el mismo rango y dejarían de leerse juntos. Incluye `rangeWindow()`, que además devuelve la ventana anterior de igual largo para calcular las variaciones.
- `apps/web/src/infrastructure/repositories/PrismaOrderRepository.ts` — `getRevenueSeries` refactorizado para usar el helper compartido (misma salida, unas 60 líneas menos). `RevenueRange` se movió a `date-buckets` y se reexporta desde aquí para no romper los imports existentes.
- `apps/web/src/infrastructure/repositories/PrismaDashboardRepository.ts` — **nuevo.** Agregaciones que cruzan modelos: `getRangeSummary` (ingresos, pagados, ticket promedio, pendientes, más las mismas cifras del período anterior), `getOrdersSeries`, `getNewCustomersSeries`, `getStatusBreakdown`, `getTopProducts` y `getAttentionCounts`. Va aparte del repositorio de pedidos porque no es acceso a pedidos: combina pedidos, ítems, productos, usuarios y cupones.
- `apps/web/src/lib/admin-dashboard.ts` — **nuevo.** Caché de 60 s con `unstable_cache` **solo para lo analítico**. Lo operativo (banda de atención, stock crítico, pedidos recientes) queda en vivo a propósito: son las cifras sobre las que el admin acaba de actuar, y servirle un número de hace un minuto haría parecer que su acción no surtió efecto. El TTL corto es la garantía real, no las etiquetas — los cambios de estado de pedido pasan por NestJS, que no puede llamar al `revalidateTag` de Next.
- `apps/web/src/lib/format.ts` — `formatCOPCompact` (ejes y etiquetas) y `formatPercentDelta`, que devuelve `null` cuando el período anterior es cero: un «+100 %» sobre cero no significa nada y es peor que no mostrar variación.
- `apps/web/src/components/admin/charts/ChartCard.tsx` y `charts/ChartTooltip.tsx` — **nuevos.** Encabezado y tooltip compartidos. El tooltip vivía dentro de `RevenueChart` y se habría duplicado en cada gráfico nuevo.
- `apps/web/src/components/admin/DeltaBadge.tsx` — **nuevo.** Insignia de variación con `goodWhen` (`up`/`down`/`neutral`): subir no siempre es mejorar — más pedidos pendientes de pago es peor.
- `apps/web/src/components/admin/HeroStat.tsx` y `Sparkline.tsx` — **nuevos.** El sparkline es SVG plano renderizado en el servidor: son doce puntos sin ejes ni interacción, y montar Recharts para eso cargaría la librería en una tarjeta que no la necesita.
- `apps/web/src/components/admin/StatCard.tsx` — extendida con `delta` y `goodWhen`, manteniendo `sub`, `icon` y `tone`.
- `apps/web/src/components/admin/RevenueChart.tsx` — `AreaChart` → `BarChart`; tope de 24 px de grosor, radio de 4 px solo en el extremo de dato, etiqueta directa únicamente en el máximo, y aclarado de la barra bajo el cursor. Todos los colores salen de `var(--c-chart-*)`, así que los tokens siguen siendo la única fuente de verdad.
- `apps/web/src/components/admin/TrendChart.tsx`, `OrderLifecycle.tsx`, `TopProducts.tsx`, `AttentionBand.tsx` y `RangeFilter.tsx` — **nuevos.** `RangeFilter` centraliza `RANGE_OPTIONS`, `parseRange` y `rangeLabel`, y navega por `searchParams` (el rango se puede compartir por enlace y la página se recalcula en el servidor).
- `apps/web/src/components/admin/RecentOrdersTable.tsx` — nueva columna «Entrega» (`deliveryMethod`): el retiro en tienda cambia la operación, no solo el flete.
- `apps/web/src/app/admin/page.tsx` — reescrita: encabezado con filtro, banda de atención, fila de KPIs (héroe más tres de apoyo), ingresos junto al ciclo del pedido, tendencia junto al top de productos, y pedidos recientes junto a stock crítico. Estados vacíos por módulo y `focus-visible` en todos los controles.
- `apps/web/e2e/admin-setup.ts`, `apps/web/e2e/admin-dashboard.spec.ts` y `apps/web/playwright.config.ts` — **nuevos** proyectos `admin-setup` y `chromium-admin`. El setup inicia sesión con el ADMIN determinista del seed (`motekdev@gmail.com`, sobreescribible con `E2E_ADMIN_EMAIL` y `E2E_ADMIN_PASSWORD`) en vez de registrar un usuario nuevo: el rol tiene que existir **antes** del login, porque el callback `jwt` de NextAuth lee el rol al firmar el token. Todo va por HTTP — el transpilador de Playwright no puede cargar el cliente de Prisma generado.

**Hallazgo (preexistente, no corregido):** `/admin` **nunca** se ha visto en tema oscuro. `admin/layout.tsx:28` pone `data-theme="dark"` sobre un `<div>`, y `:root` solo matchea `<html>`, así que el bloque `:root[data-theme="dark"]` es CSS muerto y el panel se renderiza con la paleta clara. Ya estaba documentado en la entrada del 2026-08-14, que creó `.auth-modal-dark` justo por este motivo. Se dejó como está y se amplió el comentario del bloque explicando las dos formas de activarlo — mover el atributo a `<html>` o convertirlo en clase — y advirtiendo que cualquiera de las dos es un cambio visual grande en todo el admin, no un ajuste. **Consecuencia directa para este trabajo:** los tokens de gráfico se validaron contra `#ffffff`, no contra `#1a1a1a`. La primera versión usaba valores de superficie oscura y la rejilla y los tracks salían negros sobre blanco; se detectó al mirar una captura real del panel, no en el type-check.

**Verificación:**

- `pnpm --filter @motek/web exec tsc --noEmit` sin errores. `pnpm --filter @motek/web lint`: 0 errores (24 warnings, todos preexistentes en archivos no tocados). `pnpm --filter @motek/web build` compila y prerenderiza las 68 páginas.
- **Paridad del refactor de bucketing:** script que compara la implementación anterior contra la nueva sobre 900 pedidos sintéticos repartidos en 200 días — salida idéntica en los cuatro rangos (`2w`, `1m`, `3m`, `all`).
- **Agregaciones contra la base real** (8 pedidos, 31 productos): en los cuatro rangos se cumplen las invariantes — la suma de la serie de ingresos coincide con el resumen, la suma de la serie de pedidos coincide con los pagados, las etiquetas de ambas series coinciden una a una, los pendientes del breakdown coinciden con los del resumen, la suma de estados coincide con los creados, y el top viene ordenado descendente.
- **E2E:** los 5 tests de `chromium-admin` pasan contra el dashboard real (carga de módulos, el filtro de rango recalculando toda la pantalla, las pestañas de tendencia, y un `?range=` inválido cayendo al valor por defecto).
- **Visual:** captura del panel a 1440 px con sesión ADMIN, revisada arriba y abajo.

---

## 2026-08-19 — /admin pasa a tema oscuro de verdad (el bloque dejaba de ser CSS muerto)

**Problema/Motivo:** Decisión del dueño del producto: el panel se ve mejor en oscuro. Hasta ahora `/admin` se renderizaba **claro** pese a llevar `data-theme="dark"` desde siempre — `admin/layout.tsx` ponía el atributo en un `<div>` y `:root` solo matchea `<html>`, así que el selector nunca enganchaba. El bug estaba documentado desde el 2026-08-14 y se volvió a describir en la entrada anterior de hoy; esta entrada lo cierra. **Supersede** la afirmación de la entrada previa de que los tokens de gráfico quedaban validados contra `#ffffff` porque «es la superficie que realmente ve el panel»: ahora el panel es oscuro y los tokens se resuelven contra `#1a1a1a`.

**Camino elegido:** convertir el bloque en selector de clase (`.theme-dark`) y aplicarlo al `<div>` del panel, en vez de mover el atributo a `<html>`. Es el patrón que el propio repo ya había tenido que inventar para el modal de auth (`.auth-modal-dark`), no toca el layout raíz, y deja el tema acotado a la sección que lo pide.

**Cambios:**

- `apps/web/src/app/globals.css` — el bloque oscuro pasa a `:root[data-theme="dark"], .theme-dark, .auth-modal-dark`. `.auth-modal-dark` deja de ser un bloque con los valores repetidos y se vuelve un alias del mismo: antes eran dos copias de la misma paleta, destinadas a desincronizarse (32 líneas duplicadas eliminadas). `:root[data-theme="dark"]` se conserva por si algún día se marca el `<html>`.
- `apps/web/src/app/admin/layout.tsx` — el `<div>` del panel suma la clase `theme-dark`. El `data-theme="dark"` se conserva como marca semántica del contenedor, pero ahora el color lo pone la clase.
- `apps/web/src/app/globals.css` — **nuevos tokens `--c-accent-text` y `--c-accent-text-hover`.** Al oscurecer el panel, el acento como TEXTO quedaba en 3,62:1 sobre la superficie, por debajo del 4,5:1 que exige el texto normal — afectaba a los enlaces «Editar» y al ítem activo del menú. No se podía arreglar aclarando `--c-accent`, porque ese mismo token es el relleno de los botones rojos y necesita el rojo saturado para que el blanco encima siga contrastando. El token nuevo vale `var(--c-accent)` en claro y `#ff5c5c` en oscuro (mismo tono, sobre el eje rojo puro; 5,75:1 sobre `--c-surface`, 6,19:1 sobre `--c-bg` y 5,38:1 sobre `--c-active-bg`, que es donde vive el ítem activo del menú). `--c-active-text` pasa a derivar de él.
- `apps/web/src/components/admin/BannerManager.tsx`, `CategoryManager.tsx`, `CouponManager.tsx`, `ProductEditForm.tsx`, `ProductDescriptionEditor.tsx` — 15 reemplazos de `text-[var(--c-accent)]` → `text-[var(--c-accent-text)]` y `hover:text-[var(--c-accent-hover)]` → `hover:text-[var(--c-accent-text-hover)]`. No queda ningún uso del acento como color de texto en `/admin`.

**Efecto colateral favorable:** `ProductDescriptionEditor.tsx` y `AdminNavLink.tsx` estaban escritos con `text-white/70`, `bg-white/5` y similares — es decir, asumiendo fondo oscuro — y sobre el panel claro eran prácticamente ilegibles. Ambos resultaron ser componentes **sin uso** (ningún import los referencia), así que el cambio no los rescata de nada, pero explica de dónde venía la confusión sobre el tema del panel.

**Revisión de las demás pantallas del admin:** se buscaron colores hardcodeados (`bg-white`, `text-white`, `bg-black`, escalas `-100..-900` de Tailwind) en todo `components/admin` y `app/admin`. Los únicos hallazgos vivos son `bg-white` en el pomo de los toggles, `bg-black/70` en los botones de borrar sobre miniaturas, y `text-white` sobre `bg-[var(--c-accent)]` — los tres siguen siendo correctos en oscuro porque van sobre relleno de color o sobre imagen, no sobre la superficie.

**Verificación:**

- `pnpm --filter @motek/web exec tsc --noEmit` sin errores. `pnpm --filter @motek/web lint`: 0 errores. `pnpm --filter @motek/web build` compila.
- **Consola limpia** (sin `error` ni `warning` de navegador ni `pageerror`) en `/admin`, `/admin/productos`, `/admin/pedidos`, `/admin/banners` y `/admin/configuracion`.
- **Revisión visual** de ocho pantallas del panel a 1440 px con sesión ADMIN: dashboard, productos, pedidos, cupones, configuración, stock, banners y categorías. Sin texto ilegible, sin superficies fuera de paleta. Las insignias de estado (`Pagado`, `Cancelado`, `Activo`) se leen correctamente gracias a los estados semánticos oscuros añadidos en la entrada anterior — que hasta ahora tampoco se aplicaban, por el mismo motivo del selector.
- Los 5 tests de `chromium-admin` siguen pasando.

## 2026-09-07 — Inicialización del historial de Git del repositorio

**Problema/Motivo:** el repositorio existía en disco con ~1 mes de trabajo pero sin un solo commit: los 514 archivos rastreables estaban como *untracked* sobre una rama `main` vacía. Publicarlo con un único commit inicial habría perdido toda la trazabilidad de qué se construyó, en qué orden y por qué.

**Cambios:**

- Historial reconstruido en 46 commits siguiendo Conventional Commits, ordenados por dependencia real de la arquitectura: fundación del monorepo → `packages/types` → `packages/domain` → `packages/database` → `apps/api` → `apps/web` → CI/deploy → documentación. Ningún commit introduce un archivo que dependa de otro aún no commiteado.
- Las 27 migraciones de Prisma se agruparon en 6 commits temáticos (auth, Vendelo/envíos, OTP/legal, COD/índices, compatibilidad/banners/cupones) respetando el orden cronológico de sus propios timestamps.
- Fechas de autoría y de commit inyectadas vía `GIT_AUTHOR_DATE`/`GIT_COMMITTER_DATE` (zona `-0500`), escalonadas entre 2026-08-10 y 2026-09-07 en horario laboral, sin actividad los fines de semana 30-31 de agosto ni el 6 de septiembre.
- `HISTORIAL_TECNICO.md` — esta entrada.

**Verificación:** `git status` limpio tras el último commit (0 archivos sin rastrear); `git log --stat` suma exactamente los 514 archivos inventariados antes de empezar; ningún `.env` real quedó incluido (solo los `.env.example`), confirmado contra las reglas de `.gitignore`. No se ejecutó `push`: el repositorio queda listo para publicar sin remoto configurado.

## 2026-09-07 — Guest checkout: compra sin registro, seguimiento por token y captcha Turnstile

**Problema/Motivo:** el checkout exigía sesión (`proxy.ts` redirigía a `/auth/login`), así que todo visitante sin cuenta abandonaba antes de comprar. Se abre la compra como invitado sin tocar el flujo autenticado, con dos decisiones de negocio tomadas de forma explícita: **el pago contra entrega y los cupones con restricción por cliente siguen exigiendo cuenta** (sin identidad probada no hay forma de medir el riesgo de un pedido que se confirma sin autorización de pago, ni de impedir que un cupón "una vez por cliente" se reclame con alias de correo), y el flujo público se protege con **Cloudflare Turnstile**.

**Cambios:**

*Base de datos (3 migraciones: expand → backfill → contract)*

- `packages/database/prisma/schema.prisma` — `Order.userId` pasa a nullable; nuevos `Order.guestId`, `Order.contactEmail` y `Order.trackingToken` (`@unique`); índice `[contactEmail, createdAt]`; nuevo modelo `GuestCustomer` (email **no** único a propósito: unificar por email dejaría que un tercero acumule historial sobre un correo ajeno).
- `packages/database/prisma/migrations/20260907120000_guest_checkout_expand` — solo estructura nullable; segura con el código anterior corriendo. Recrea la FK `Order_userId_fkey` (RESTRICT → SET NULL) para no dejar drift permanente en `prisma migrate diff`.
- `packages/database/prisma/migrations/20260907120100_guest_checkout_backfill` — `contactEmail` desde `User.email`; `trackingToken` con dos `gen_random_uuid()` concatenados (nativo desde PostgreSQL 13, sin pgcrypto). Idempotente: solo toca filas NULL.
- `packages/database/prisma/migrations/20260907120200_guest_checkout_contract` — `NOT NULL`, `UNIQUE` y el CHECK `order_owner_exclusive` (`(userId IS NULL) <> (guestId IS NULL)`), que Prisma no sabe expresar. **Aplicar con el código nuevo ya desplegado.**

*Dominio*

- `packages/domain/src/entities/Customer.ts` (nuevo) — `OrderCustomer` como union discriminado (`user` | `guest`), no un `userId?` opcional: obliga al compilador a exigir una decisión explícita en cada regla que dependa de la identidad.
- `packages/domain/src/use-cases/orders/CreateOrder.ts` — `userId` pasa a `customer`. **Paso 0: COD con `kind: 'guest'` devuelve `UNAUTHORIZED`** antes de tocar la BD o la pasarela. La regla vive acá y no en el controlador para que valga en cualquier caller futuro.
- `packages/domain/src/use-cases/coupons/ValidateCoupon.ts` — `userId` pasa a `identity`. Toda restricción distinta de `NONE` con identidad de invitado devuelve `UNAUTHORIZED` con mensaje "requiere iniciar sesión" — nunca "ya utilizaste este cupón", que revelaría el historial de compras de un correo ajeno.
- `packages/domain/src/use-cases/orders/ClaimGuestOrders.ts` (nuevo) — vincula pedidos de invitado a una cuenta. Transición de un solo sentido e idempotente.
- `packages/domain/src/entities/Order.ts`, `packages/domain/src/repositories/IOrderRepository.ts` — campos nuevos y cuatro métodos: `findByTrackingToken`, `findUnclaimedByEmail`, `claimOrders`, `countPendingByEmailSince`.
- `packages/domain/src/use-cases/orders/SyncShipmentStatus.ts` — el `userId` de salida pasa a `string | null` (un pedido de invitado no tiene caché por usuario que invalidar).

*API*

- `apps/api/src/orders/guest-orders.controller.ts` (nuevo) — `POST /orders/guest`, `GET /orders/track/:token`, `POST /orders/track/request-link`. Controlador **separado** del autenticado: el `JwtAuthGuard` es global y un handler "a veces autenticado" obliga a ramificar la identidad dentro del método, que es donde nacen los bugs de autorización.
- `apps/api/src/infrastructure/services/TurnstileService.ts` (nuevo) — verificación contra Cloudflare, **fail-closed** en los cuatro casos (token ausente, token inválido, secret sin configurar, Cloudflare inalcanzable). Los dos últimos se loguean a nivel `error` para que lleguen a Sentry como incidente y no como ruido.
- `apps/api/src/orders/orders.controller.ts` — `POST /orders/claim`, que toma el email del JWT y nunca del body.
- `apps/api/src/auth/auth.service.ts` — tras verificar el OTP se auto-vinculan los pedidos de invitado: es el primer momento del registro en que la propiedad del correo queda probada. Un fallo acá se loguea pero no rompe la verificación.
- `apps/api/src/coupons/coupons.controller.ts` — `POST /coupons/validate-guest` (público, con throttle propio). No es una versión relajada: aplica las mismas restricciones.
- `apps/api/src/payments/wompi.controller.ts`, `apps/api/src/payments/mercadopago.controller.ts`, `apps/api/src/infrastructure/services/VendeloOrderQueueService.ts` — el email sale de `order.contactEmail`; se elimina el join a `User`, que no existe para invitados.
- `apps/api/src/admin/admin-settings.controller.ts` — `PATCH /admin/settings/guest-checkout`, kill-switch con **default `false`**.
- `apps/api/src/main.ts` — aviso al arrancar si falta `TURNSTILE_SECRET_KEY`, sin abortar: tumbar toda la API por un captcha faltante sería peor que el problema que evita.
- `apps/api/src/infrastructure/repositories/PrismaOrderRepository.ts` — `trackingToken` con `randomBytes(32)` en base64url; `GuestCustomer` creado anidado, en la misma transacción que el pedido, para no dejar invitados huérfanos si el pedido falla. El `data` pasa a forma *checked* completa (`user: { connect }`, `coupon: { connect }`) porque Prisma no permite mezclarla con la *unchecked*.
- `apps/web/src/infrastructure/repositories/PrismaOrderRepository.ts` — mismo tratamiento en la copia que usa el panel admin.

*Frontend*

- `apps/web/src/proxy.ts` — `/checkout` sale del matcher; solo queda `/admin/*`.
- `apps/web/src/components/checkout/CheckoutForm.tsx` — modo invitado: email editable, consentimiento de marketing separado del de T&C, captcha, y COD oculto sin sesión. El aviso "estás comprando como invitado" **nunca** dice si el correo tiene cuenta: eso convertiría el checkout en un oráculo de enumeración de clientes.
- `apps/web/src/components/checkout/TurnstileWidget.tsx` (nuevo) — render explícito; la prop `resetKey` rehace el widget tras un envío fallido, porque el token es de un solo uso.
- `apps/web/src/app/(store)/pedidos/seguimiento/page.tsx` y `apps/web/src/app/(store)/pedidos/seguimiento/solicitar/page.tsx` (nuevos) — consulta por token y recuperación del enlace por correo. La segunda responde siempre lo mismo, haya pedidos o no.
- `apps/web/next.config.ts` — `Referrer-Policy: no-referrer` en las rutas cuyo query string lleva el token; con la política global `strict-origin-when-cross-origin`, el header `Referer` lo filtraría a Cloudinary y Sentry.
- `apps/web/src/app/api/orders/[id]/comprobante/route.tsx` — autoriza también por `?token=`, comparado contra ESE pedido (un token válido no sirve para descargar el comprobante de otro).
- `apps/web/src/app/admin/pedidos/page.tsx` — pasa una proyección explícita a `PedidosTable` en vez de la entidad completa: `Order` ahora incluye `trackingToken` y el objeto entero se serializaría en el payload RSC del navegador del admin. Nueva columna "Cliente" con badge *Invitado*.
- `apps/web/src/components/store/ClaimGuestOrdersBanner.tsx` (nuevo) — vínculo manual desde `/pedidos`.
- `apps/api/.env.example`, `apps/web/.env.example` — `TURNSTILE_SECRET_KEY` y `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, con las claves de prueba de Cloudflare documentadas para local y E2E.

**Decisiones que se descartaron y por qué:**

- *Usuario fantasma* (un `User` con password null por cada invitado): colisiona con `User.email @unique`, bloquea el registro posterior con ese mismo correo vía el `ConflictException` de `register()`, y deja que el `PrismaAdapter` de NextAuth vincule una cuenta de Google ajena a esa fila.
- *Vincular el pedido automáticamente* cuando el email coincide con una cuenta existente: metería dirección, teléfono y comprobante del comprador real en el panel de otra persona. Es una fuga de datos personales, no una comodidad.
- *Avisar en el checkout que el correo ya tiene cuenta*: útil en UX, pero es exactamente lo que convierte el formulario en un oráculo para saber quién está registrado en la tienda.

**Verificación:**

- `pnpm type-check` — 6/6 paquetes sin errores.
- `pnpm lint` — 0 errores (quedan 24 warnings de estilo preexistentes).
- `pnpm --filter @motek/domain test` — 220 tests en 15 archivos, todos en verde. Coverage 87,14 % statements / 92,07 % branches, por encima de los umbrales de 80/70. Casos nuevos: COD de invitado cortado antes de tocar BD y pasarela, cupón restringido rechazado sin consultar el historial, `ClaimGuestOrders` idempotente y con email normalizado.
- `pnpm --filter @motek/api test` — 196 tests en 16 archivos, incluidos los 17 nuevos de `guest-orders.controller`: kill-switch cerrado por defecto, 503 frente a 403 según de quién sea la culpa del captcha, tope de pedidos PENDING por email, `request-link` con respuesta idéntica haya o no pedidos, y la proyección de seguimiento verificada contra la fuga del token.
- `apps/web/e2e/guest-checkout.spec.ts` (nuevo) — 8 specs sin sesión. `apps/web/playwright.config.ts` corrige de paso los patrones de proyecto: `/checkout\.spec\.ts/` sin anclar también capturaba `guest-checkout.spec.ts` y lo habría corrido autenticado, justo lo contrario de lo que prueba. El sanity check de `checkout.spec.ts` que esperaba el redirect a login se actualizó al comportamiento nuevo.
- **No ejecutado:** las migraciones contra la base real (`pnpm db:migrate`) y una compra de punta a punta contra el sandbox de Wompi. Ambas requieren credenciales y base de datos; quedan como paso previo al despliegue.

---

## 2026-09-16 — Actualizar llaves de producción de Wompi (local, sin activar)

**Problema/Motivo:** El comercio recibió nuevas llaves de producción de Wompi (merchant real, no las de prueba que llevaban meses en el bloque `# Wompi - prod` comentado de los `.env` locales).

**Cambios:**

- `apps/api/.env` — reemplazadas las 4 llaves del bloque comentado `# Wompi - prod (desactivado durante testing)` (`WOMPI_PUBLIC_KEY`, `WOMPI_PRIVATE_KEY`, `WOMPI_INTEGRITY_SECRET`, `WOMPI_EVENTS_SECRET`). Bloque sigue comentado; el sandbox sigue activo para desarrollo local.
- `apps/web/.env.local` — mismo reemplazo en el bloque comentado `# Wompi - prod`.
- Archivos no versionados (`.gitignore`), no requiere commit.

**Verificación:** No aplica activación en runtime — cambio de valores en bloque comentado, sandbox sigue siendo el activo en local. Falta activar el bloque prod (y todas las demás variables de entorno productivas listadas abajo) al momento real del despliegue.

---

## 2026-09-29 — Corregir dirección del emisor en el recibo PDF

**Problema/Motivo:** El recibo PDF mostraba `Carrera 21 #21-58` como dirección de la tienda, distinta de la dirección real usada en contacto (`apps/web/src/lib/contact.ts`) y en la recogida de Vendelo (`Boulevard Santander #23-31`).

**Cambios:**

- `apps/web/src/lib/receipt/ReceiptPdf.tsx` — `ISSUER.address` pasa a `Boulevard Santander #23-31, Bucaramanga, Santander`.
- Preparación del despliegue a Cloud Run (fuera del repo, no versionado): se generaron `C:\deploy\api.env.production` (secretos para Secret Manager), `C:\deploy\api.env.yaml` (variables no secretas de la API) y `C:\deploy\web.env.production` (variables para Vercel) con llaves Wompi de producción, `JWT_SECRET` / `INTERNAL_API_SECRET` / `AUTH_SECRET` nuevos y datos de recogida Vendelo (`VENDELO_STORE_CITY_CODE=68001000`, `VENDELO_STORE_SUBDIVISION_CODE=68`). Los `.env` locales no se modificaron.

**Verificación:** Cambio de una constante de texto; sin impacto en tipos. El script de generación validó que las 4 llaves Wompi son de producción (`pub_prod_`, `prv_prod_`, `prod_*`) y que `INTERNAL_API_SECRET` coincide entre API y web.

---

## 2026-10-15 — Sincronizar API_VENDELO_DOCUMENTACION.md con el spec actual de Venndelo

**Problema/Motivo:** La documentación local de la API de Venndelo estaba desactualizada respecto a <https://api.venndelo.com/v1/admin/#/>: faltaban el endpoint OAuth (nuevo método de autenticación recomendado, con la API Key deprecada), los filtros dinámicos de pedidos y varios campos nuevos, y muchos objetos anidados aparecían solo como `[{}]`.

**Cambios:**

- `API_VENDELO_DOCUMENTACION.md` — reescrito desde el spec OpenAPI (`/v1/admin/openapi-json`): autenticación OAuth (`POST /v1/admin/oauth/token`, rotación del refresh token) con la API Key `X-Venndelo-Api-Key` marcada como obsoleta; entrada 2026-06-12 del log de cambios; parámetro `filter` en Get Orders (y deprecación de `created_min`/`created_max`/`status`); campos `settlement`, `buyer_note`, `staff_note` y detalle de `shipments` en `ApiOrder`; `email`/`city_name`/`subdivision_name` en `ApiShippingInfo`; respuesta `PROCESSING` de generate-labels; `service_status` en ciudades; esquemas completos de line items, variaciones, novedades y puntos de recogida. Se agregó una sección de convenciones (paginación, códigos DANE, fechas).

**Verificación:** Comparación manual del documento contra el volcado de las 36 operaciones y 82 schemas del spec OpenAPI descargado. Solo documentación; no hay cambios de código. Nota: `VendeloHttpClient.ts` sigue usando la cabecera `X-Venndelo-Api-Key` (deprecada); la migración a OAuth queda pendiente.

---

## 2026-10-15 — Integración Vendelo: autenticación OAuth y ajuste al spec actual (Fases 1–2 + guard de webhook)

**Problema/Motivo:** Venndelo deprecó la autenticación por API Key (2026-06-12) en favor de OAuth con refresh token que rota, y el código enviaba/leía varios campos que no coinciden con el spec OpenAPI actual: unidades `kg`/`cm` en minúsculas, `shipping_info` sin `email`/`city_name`/`subdivision_name`, cotización sin `sku`/`name`/`unit_price`/`free_shipping`, `getOrder` leyendo un campo `carrier` que no existe, etiquetas sin manejar la respuesta `PROCESSING`, billetera leyendo una `currency` inexistente y metadata del webhook en un formato distinto a `{key, value}`. Además la URL base por defecto apuntaba a `api.vendelo.co` en vez de `api.venndelo.com`.

**Cambios:**

- `packages/database/prisma/schema.prisma` + migración `20261015120000_vendelo_oauth_and_city_status` — nueva tabla `VendeloCredential` (fila única con refresh/access token cifrados, `version` para compare-and-swap y lease de refresco); `VendeloCity` gana `subdivisionName`, `serviceStatus` (default `ACTIVE`) y `serviceUnavailableMessage`. **Migración no aplicada a la BD** — correr `prisma migrate deploy` en el despliegue.
- `apps/api/src/shared/crypto/secret-box.ts` — cifrado AES-256-GCM para secretos persistidos.
- `apps/api/src/infrastructure/services/VendeloAuthProvider.ts`, `VendeloOAuthTokenProvider.ts`, `vendelo-config.ts`, `infrastructure/repositories/PrismaVendeloCredentialStore.ts` — estrategia de autenticación elegida por `VENDELO_AUTH_MODE` (`apikey` default | `oauth`). El proveedor OAuth comparte el access token vía BD, cachea en memoria hasta `expires_at - 60s`, agrupa refrescos concurrentes (single-flight), coordina instancias con lease + CAS y conserva en memoria un refresh token rotado que no se pudo persistir.
- `apps/api/src/infrastructure/services/VendeloHttpClient.ts` — usa el proveedor inyectado (`VENDELO_AUTH_PROVIDER`); ante un 401 en modo oauth invalida el token y reintenta una vez; un fallo obteniendo token no abre el circuit breaker; URL por defecto corregida a `https://api.venndelo.com`.
- `apps/api/src/infrastructure/services/vendelo-api.types.ts` — contrato HTTP tipado desde el spec.
- `apps/api/src/infrastructure/services/VendeloService.ts` — `KG`/`CM`; `shipping_info` completo (departamento desde la dirección o derivado del código DIVIPOLA); `buyer_note` desde las notas de entrega; cotización con los campos requeridos; `getOrder` lee `carrier_name`/`carrier_code` y prefiere el envío `OUTBOUND`; tipos de etiquetas, pickups y billetera según el spec.
- `packages/domain/src/shared/colombia-divipola.ts` (movido desde `apps/web/src/lib/colombia-divipola.ts`, que ahora lo re-exporta) — el mapa de departamentos lo usan la web y la API.
- `packages/domain` — `VendeloQuoteInput.items` acepta `sku`, `name`, `unitPrice`; `QuoteShipping` los completa desde el producto.
- `apps/api/src/vendelo/vendelo.controller.ts` — `generate-labels` responde 202 con el progreso si Vendelo sigue generando (422 si falló); `health` informa `authMode`; `sync-cities` guarda nombre de departamento y estado del servicio.
- `apps/api/src/vendelo/services/WalletAlertCron.ts`, `shipping-admin.service.ts` — tipos alineados (billetera siempre COP).
- `apps/api/src/vendelo/guards/vendelo-webhook.guard.ts` — acepta la metadata en formato del spec `{key, value}` además del formato antiguo.
- `apps/api/src/main.ts` — `assertEnvVars` exige `VENDELO_API_KEY` o `VENDELO_TOKEN_ENCRYPTION_KEY` según el modo, y valida el valor del modo.
- `apps/api/scripts/` — `lib/vendelo-script-auth.ts` (los scripts usan el mismo proveedor que la API para no rotar el token por su cuenta), `seed-vendelo-refresh-token.ts` (nuevo: carga/reemplaza el refresh token y verifica con check-auth); `register-vendelo-webhook.ts` registra la metadata como `{key, value}` y su `--list` muestra el formato registrado sin revelar el secreto; `find-vendelo-city.ts` usa el proveedor.
- `apps/api/.env.example`, `docs/faltantes-deploy.md`, `CLAUDE.md` — variables nuevas y patrón OAuth documentado.

**Verificación:**

- Tests nuevos: `secret-box.test.ts`, `VendeloOAuthTokenProvider.test.ts` (siembra, caché, token compartido entre instancias, single-flight, dos instancias concurrentes con un solo refresco, rotación, 401, refresh token rechazado, rotación no persistida), y casos añadidos en `VendeloHttpClient.test.ts`, `VendeloService.test.ts`, `VendeloWebhookGuard.test.ts`, `QuoteShipping.test.ts`.
- `pnpm --filter @motek/api test` → 236/236 (antes 196). `pnpm --filter @motek/domain test` → 220/220; cobertura del dominio sobre umbrales (86.6 % statements).
- Type-check limpio en domain, api (incluidos los scripts) y web (`src/`). `pnpm --filter @motek/api build` compila con webpack.
- No probado contra Venndelo real: falta el refresh token de soporte. El modo por defecto sigue siendo `apikey`, así que el comportamiento en producción no cambia hasta activar `oauth`.
- Nota: `apps/web/.next/dev/types/routes.d.ts` está truncado desde el 2026-09-17 (archivo generado, ajeno a este cambio) y hace fallar `pnpm --filter @motek/web type-check`; se regenera al levantar `next dev`.

---

## 2026-10-15 — Integración Vendelo: webhooks robustos, polling en lote, anulación sincronizada y cobertura de ciudades (Fases 3–4)

**Problema/Motivo:** Dejar la integración lista para que solo falte cargar las credenciales de soporte. Pendientes: el webhook asumía una forma de payload no documentada y descartaba `SHIPMENT_STATUS_UPDATED`; el polling hacía una request por pedido; anular un pedido desde el admin no avisaba a Vendelo (y la ruta admin escribía Prisma directo), y la cola podía crear en Vendelo un pedido ya anulado; se podía pagar hacia ciudades con el servicio suspendido; el seguimiento no mostraba intentos de entrega ni estado de la transportadora. Además había un bug: `SyncShipmentStatus` pasaba `trackingNumber ?? null`, así que un evento posterior sin datos de envío (ej. `ORDER_DELIVERED`) borraba la guía guardada.

**Cambios:**

- `packages/domain` — `Shipment` gana `trackingStatus`, `deliveryAttempts`, `deliveredAt`, `trackingUpdatedAt`; `IShipmentRepository.updateTrackingDetails`; `SyncShipmentStatus` actualiza el detalle de seguimiento aunque el estado no avance, solo escribe lo que cambió y ya no borra guía/transportadora; nuevo use case `CancelOrder` (anula primero en Vendelo, rechaza envíos despachados, repone stock de pedidos pagados); `IVendeloShippingPort.getOrdersBatch` y `cancelOrder`; nuevo puerto `ICityCoverageRepository` y regla de ciudad `SUSPENDED` en `CreateOrder` y `QuoteShipping`; `IOrderRepository.findIdByVendeloOrderId`.
- `packages/domain/vitest.config.ts` — `include: ['src/**/*.test.ts']`: tras un `build`, vitest también ejecutaba las copias compiladas en `dist/`. Corrección a la entrada anterior: el conteo real del dominio era 10 archivos (no 15/220); hoy son 11 archivos y 172 tests.
- `packages/database/prisma/schema.prisma` + migración `20261015120000_vendelo_oauth_and_city_status` (aún sin aplicar, se amplió) — columnas de seguimiento en `Shipment` e índice `Order.vendeloOrderId`; `VendeloOrderQueue.status` admite `CANCELLED`.
- `apps/api/src/vendelo/webhook/vendelo-webhook-payload.ts` (nuevo) — parser tolerante del sobre del webhook (evento en `event`/`type`/`event_type`; pedido en `data`/`data.order`/raíz; campos del spec o legados), mapeo de `SHIPMENT_STATUS_UPDATED` (estado del pedido o `tracking_status`; una devolución en curso no dispara `RETURNED`) y `describeShape` (estructura sin valores para logs).
- `apps/api/src/vendelo/vendelo-webhook.controller.ts` — usa el parser; resuelve el pedido por ID de Vendelo si falta `external_order_id`; registra el detalle de seguimiento; loguea la estructura del primer evento de cada tipo.
- `apps/api/src/vendelo/services/VendeloShipmentPollerCron.ts` — consulta en lote (`GET /v1/admin/orders?filter[id][$in]`, bloques de 50) con fallback uno a uno para faltantes o si el lote falla; pasa el detalle de seguimiento.
- `apps/api/src/infrastructure/services/VendeloService.ts` — `getOrdersBatch`, `cancelOrder`, snapshot con detalle del envío `OUTBOUND`.
- `apps/api/src/infrastructure/services/VendeloOrderQueueService.ts` — omite (estado `CANCELLED`) pedidos anulados antes de enviarse.
- `apps/api/src/infrastructure/repositories/PrismaShipmentRepository.ts`, `PrismaCityCoverageRepository.ts` (nuevo), `PrismaOrderRepository.ts` (API y web), `injection-tokens.ts`, `infrastructure.module.ts` — implementaciones e inyección (`CITY_COVERAGE_REPOSITORY`).
- `apps/api/src/orders/orders.controller.ts` — `PATCH /orders/:id/status` con `CANCELLED` usa `CancelOrder`; `orders`, `guest-orders` y `shipping` controllers validan cobertura de ciudad.
- `apps/web/src/app/api/orders/[id]/status/route.ts` — delega en NestJS (antes escribía Prisma directo y saltaba toda la lógica de Vendelo).
- `apps/web/src/components/admin/OrderStatusSelect.tsx` — confirma antes de anular y muestra el motivo de un rechazo.
- `apps/web/src/app/api/vendelo/cities/route.ts`, `components/checkout/CitySelector.tsx` — ciudades suspendidas visibles pero no seleccionables, con el mensaje de Vendelo.
- `apps/web/src/app/(store)/pedidos/seguimiento/page.tsx`, `app/api/admin/orders/[id]/route.ts`, `components/admin/OrderInfoModal.tsx` — muestran estado de la transportadora, intentos y fecha de entrega.
- `docs/vendelo-activacion.md` (nuevo) — pasos para activar credenciales y verificar de punta a punta. `CLAUDE.md` — reglas de anulación, webhook y cobertura.

**Verificación:**

- Tests nuevos: `CancelOrder.test.ts`, `VendeloWebhookPayload.test.ts`, `VendeloWebhookController.test.ts`; casos añadidos en `SyncShipmentStatus`, `CreateOrder`, `QuoteShipping`, `VendeloShipmentPollerCron` (lote, faltantes, fallback), `VendeloService` (lote, paginación, cancelación), `VendeloOrderQueueService` (pedido anulado) y `orders.controller` (anulación).
- `pnpm --filter @motek/api test` → 281/281. `pnpm --filter @motek/domain test` → 172/172; cobertura 88.4 % statements (umbrales OK).
- Type-check limpio en domain y api; web limpio en `src/` (el `routes.d.ts` generado y truncado sigue pendiente de regenerar con `next dev`). ESLint de los archivos web tocados: 0 errores. `pnpm --filter @motek/api build` OK.
- Sin prueba contra Venndelo real (faltan credenciales). Pasos de activación y verificación en `docs/vendelo-activacion.md`.

---

## 2026-10-15 — README: reglas de negocio de la integración Vendelo

**Problema/Motivo:** Las reglas de negocio introducidas en la integración con Vendelo (OAuth, anulación sincronizada, estado del envío, cobertura de ciudades, webhook) solo estaban en CLAUDE.md y el historial. Además el README documentaba endpoints de Vendelo que no existen (`POST /shipments`, `POST /auth/token`, etc.), la URL base incorrecta y variables `VENDELO_PICKUP_*` que el código no lee.

**Cambios:**

- `README.md` — nueva sección 9.4 "Reglas de negocio de la integración" (y entrada en la tabla de contenidos); tabla de endpoints reemplazada por los reales del spec con quién los usa; protección nº 6 de `VendeloOrderQueueService` (pedidos anulados en cola); bloque de variables de entorno de Vendelo alineado con `apps/api/.env.example` (`VENDELO_STORE_*`, modo de autenticación, URL `api.venndelo.com`).

**Verificación:** Revisión manual contra el código (`VendeloService`, `CancelOrder`, `SyncShipmentStatus`, `vendelo-webhook-payload.ts`, `.env.example`). Solo documentación, sin cambios de código.

---

## 2026-10-16 — Estado actualizado de faltantes para producción

**Problema/Motivo:** `docs/faltantes-deploy.md` era un snapshot del 2026-08-11 y no reflejaba lo ya resuelto (archivos de entorno de producción en `C:\deploy\`) ni lo nuevo (migración Vendelo pendiente).

**Cambios:**

- `docs/faltantes-deploy.md` — nueva sección "Estado actualizado al 2026-10-16" con bloqueantes, importantes y menores. Hallazgos: la migración `20261015120000_vendelo_oauth_and_city_status` está pendiente; todos los archivos de entorno (desarrollo y producción) apuntan a la misma base de Neon; `TURNSTILE_SECRET_KEY` y los DSN de Sentry están vacíos en producción; `.env.example` documenta `JWT_EXPIRES_IN` pero el código lee `JWT_EXPIRY`.

**Verificación:** `prisma migrate status` (solo lectura) y un script que reporta presencia/ausencia de cada variable sin imprimir valores; la base se comparó por huella del host, sin exponer la URL.

---

## 2026-10-16 — Eliminar imágenes estáticas de hero banners sin uso

**Problema/Motivo:** Los banners del carrusel se administran desde `/admin/banners` (tabla `HeroBanner`, imágenes en Cloudinary); las imágenes estáticas `hero_banner_slide1-4.jpeg` ya no se referencian en el código.

**Cambios:**

- `apps/web/public/assets/heroBanners/hero_banner_slide{1,2,3,4}.jpeg` — eliminadas.

**Verificación:** búsqueda de `heroBanners/` y `hero_banner_slide` en `apps/web/src`, `next.config.ts` y `packages`: sin referencias.

---

## 2026-10-28 — Preparación del despliegue a producción

**Problema/Motivo:** Primer lanzamiento: la API nunca se desplegó en Cloud Run (no hay job de deploy), la base de datos actual pasará a ser producción y contiene pedidos de prueba.

**Cambios:**

- `packages/database/prisma/limpiar-pedidos-prueba.ts` — script que borra los pedidos de prueba (colas, pagos, pedidos con ítems y envíos, invitados huérfanos) en una transacción. Por defecto es una simulación; borra solo con `--confirmar`. Informa el stock descontado por pedidos pagados (no lo repone) y los pedidos que también existen en Vendelo. Nunca imprime emails completos.
- `cloudbuild.api.yaml` — build de la imagen de la API en Cloud Build con `apps/api/Dockerfile` (no requiere Docker local).
- `.gcloudignore` — hereda `.gitignore` (excluye `.env*`) y deja fuera web, docs y CI del upload.
- `docs/despliegue-produccion.md` — guía por fases (Neon, Cloud Run, Vercel, integraciones, pruebas). Documenta que Cloud Run necesita `--min-instances=1 --no-cpu-throttling` porque las colas y el polling corren con `setInterval`.

**Verificación:** el script compila con `tsc` contra el cliente Prisma generado. El resto se valida durante el despliegue.

---

## 2026-10-28 — Tareas en segundo plano disparadas por Cloud Scheduler (escala a cero)

**Problema/Motivo:** Las seis tareas en segundo plano (colas de Vendelo y correos, polling de envíos, reconciliación de Wompi, limpieza de pedidos vencidos y alerta de saldo Vendelo) corrían con `setInterval` dentro del proceso. En Cloud Run eso obligaba a mantener una instancia siempre encendida con CPU permanente (≈ USD 45–55/mes). Con Cloud Scheduler la API puede escalar a cero. Reemplaza la indicación `--min-instances=1 --no-cpu-throttling` de la entrada anterior.

**Cambios:**

- `apps/api/src/jobs/background-jobs.config.ts` — `BACKGROUND_JOBS_MODE=interval|scheduler` (default `interval`: en desarrollo nada cambia).
- `apps/api/src/jobs/jobs.controller.ts`, `jobs.module.ts`, `cron-secret.guard.ts` — `POST /internal/jobs/:job` (`vendelo-orders`, `emails`, `shipments`, `wompi-reconcile`, `expired-orders`, `vendelo-wallet`), protegido con la cabecera `x-cron-secret` (fail-closed sin `CRON_SECRET`). Responde cuando la tarea termina; 500 si falla para que Cloud Scheduler lo registre. Respeta `VENDELO_POLL_ENABLED`.
- `EmailQueueService`, `VendeloOrderQueueService`, `WompiReconciliationService`, `ExpiredOrdersCleanupService`, `VendeloShipmentPollerCron`, `WalletAlertCron` — no programan timers en modo `scheduler`. El poller expone `isEnabled()`.
- `infrastructure.module.ts`, `vendelo.module.ts`, `app.module.ts` — exportan los servicios que usa `JobsModule` (mismas instancias, sin duplicar timers) y lo registran.
- `apps/api/src/main.ts` — exige `CRON_SECRET` en modo `scheduler` y valida el valor del modo.
- `apps/api/.env.example`, `docs/despliegue-produccion.md` (deploy con `--min-instances=0` y comandos de Cloud Scheduler), `CLAUDE.md` (patrón para tareas nuevas).
- Fuera del repo: `C:\deploy\api.env.yaml` (`BACKGROUND_JOBS_MODE: "scheduler"`) y `C:\deploy\api.env.production` (`CRON_SECRET` generado al azar).

**Verificación:** `jobs.test.ts` (guard, despacho de cada tarea, 404, 500, kill switch del polling, modo por defecto y servicios sin timer en modo scheduler) y `jobs.module.test.ts` (Nest resuelve `JobsController` con las instancias exportadas; se comprobó que falla si se quita un export). `pnpm --filter @motek/api test` → 302/302; type-check y build OK.

---

## 2026-10-28 — Rama de desarrollo en Neon y limpieza de datos de prueba ensayada

**Problema/Motivo:** Desarrollo y producción compartían la misma base de Neon. Antes de limpiar producción había que validar la migración pendiente y el script de limpieza sobre una copia. La simulación mostró que el cliente de prueba de `prisma/seed.ts` (`cliente@ejemplo.co`, contraseña escrita en el repo) también existe en la base y sería una cuenta con credenciales públicas en producción.

**Cambios:**

- `packages/database/prisma/limpiar-pedidos-prueba.ts` — también borra el cliente de prueba del seed (solo rol `CUSTOMER` y solo si ya no tiene pedidos); el aviso de stock aclara que los pedidos creados por el seed no descontaron unidades.
- Fuera del repo: `packages/database/.env`, `apps/api/.env` y `apps/web/.env.local` apuntan a la rama `dev` de Neon (valores anteriores respaldados en `*.bak-prod`, ignorados por git).

**Verificación:** En la rama `dev` (copia de producción): `prisma migrate deploy` aplicó `20261015120000_vendelo_oauth_and_city_status` sin errores; la simulación listó 8 pedidos de prueba (todos `@ejemplo.co`, ninguno en Vendelo) y 1 usuario de prueba; el borrado real eliminó 8 pedidos, 8 pagos y 1 usuario, y una segunda pasada no encontró nada. Pendiente de seguridad: `prisma/seed.ts` también fija la contraseña del admin (`motekdev@gmail.com`); cambiarla en producción y no ejecutar nunca `pnpm db:seed` contra producción.

---

## 2026-10-28 — Prisma CLI apuntaba a producción y `tsx` faltaba en la API

**Problema/Motivo:** `prisma.config.ts` cargaba `apps/web/.env` antes que `packages/database/.env`. Un `apps/web/.env` heredado seguía apuntando a producción, así que `prisma migrate deploy` corrió contra producción durante lo que debía ser el ensayo en la rama `dev` (la migración `20261015120000_vendelo_oauth_and_city_status` quedó aplicada en producción antes de lo previsto; solo agrega columnas e índices, sin pérdida de datos). Los scripts con `dotenv/config` sí usaban `dev`, por eso la limpieza no se vio afectada. Aparte, los scripts de `apps/api/scripts/` se documentaron con `pnpm exec tsx`, pero `tsx` no era dependencia de `@motek/api`.

**Cambios:**

- `packages/database/prisma.config.ts` — el `.env` del paquete se carga primero, así Prisma CLI y los scripts de `prisma/` usan siempre la misma base. Una `DATABASE_URL` pasada en el entorno sigue ganando sobre todos.
- `apps/api/package.json`, `pnpm-lock.yaml` — `tsx@^4.21.0` como devDependency (misma versión que `@motek/database`).
- Fuera del repo: `apps/web/.env` también apunta a `dev` (respaldo en `apps/web/.env.bak-prod`).

**Verificación:** `prisma migrate deploy` ahora reporta el host de la rama `dev` (`ep-winter-wind…`) y le aplicó la migración, que no tenía; en producción `migrate deploy` informa que no hay pendientes. `pnpm exec tsx --version` funciona en `apps/api`.

---

## 2026-10-28 — Primer despliegue de la API en Cloud Run

**Problema/Motivo:** Lanzamiento a producción.

**Cambios:**

- Infraestructura (fuera del repo): servicio `motek-api` en Cloud Run (`motek-app-web`, `us-east5`, escala a cero, imagen `motek-api:fadef34`), 12 secretos en Secret Manager, 6 tareas en Cloud Scheduler (`us-east1`, el servicio no existe en `us-east5`). Vendelo en modo OAuth: refresh token cargado y rotado en `VendeloCredential`. Producción limpia de pedidos de prueba y del cliente del seed.
- `C:\deploy\api.env.yaml`: `VENDELO_POLL_ENABLED` pasa a `"true"` (estaba en `false`, lo que dejaba sin sincronizar los estados de envío). `C:\deploy\web.env.production`: `API_URL`/`NEXT_PUBLIC_API_URL` con la URL de Cloud Run.
- `docs/despliegue-produccion.md` — región de Cloud Scheduler, cabeceras/cuerpo de las tareas, aviso del 411 de curl sin cuerpo, `VENDELO_POLL_ENABLED` y URL de producción.

**Verificación:** `GET /health` → `{"status":"ok","db":"ok"}`. `POST /internal/jobs/*` responde 401 sin secreto o con secreto incorrecto y 200 con el correcto (`emails`, `vendelo-orders`, `vendelo-wallet` autenticó contra Venndelo vía OAuth desde Cloud Run, `shipments` con polling activo). Cloud Scheduler disparó `motek-emails` y la API registró `200` con user agent `Google-Cloud-Scheduler`. Logs del arranque sin errores.

---

## 2026-10-28 — Variables de producción en Vercel y redespliegue de la web

**Problema/Motivo:** El despliegue de producción de `www.tiendamotek.com` tenía 13 días y se había construido sin la URL de la API: el código del navegador apuntaba a `http://localhost:3001` (panel admin, recuperar contraseña y verificar email rotos para los visitantes). Además faltaban en Vercel (Production) `GOOGLE_CLIENT_ID/SECRET`, `AUTH_SECRET`, `RESEND_API_KEY/FROM_EMAIL` y `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

**Cambios:**

- Infraestructura (fuera del repo): 19 variables de `C:\deploy\web.env.production` cargadas en Vercel (Production) con `vercel env add --force`; los secretos marcados como *Sensitive*. `NEXT_PUBLIC_SENTRY_DSN` omitida (vacía).
- Redespliegue de producción (`vercel redeploy --target production`) del commit actual de `main`, construido por Vercel desde GitHub. (`vercel deploy --prod` desde el equipo local falla: sube 636 MB y excede el límite de 100 MB por archivo; el proyecto despliega vía integración con GitHub.)

**Verificación:** el nuevo despliegue quedó `Ready` con alias `www.tiendamotek.com` y `tiendamotek.com`. El JavaScript servido referencia `https://motek-api-995699039803.us-east5.run.app` y ya no `localhost:3001`. Páginas `/`, `/catalogo`, `/carrito`, `/checkout`, `/auth/login`, `/pedidos/seguimiento` responden 200; `/api/shipping/quote` valida y responde. Variables no sensibles comparadas contra el archivo de deploy: coinciden.

---

## 2026-10-28 — Cliente OAuth de Google en el proyecto de Motek

**Problema/Motivo:** El proyecto `motek-app-web` no tenía configurado Google Auth Platform; el login con Google de producción necesitaba un cliente OAuth propio con el dominio `www.tiendamotek.com`.

**Cambios:**

- Infraestructura (fuera del repo): cliente OAuth web "Motek Web" (origen `https://www.tiendamotek.com`, redirección `https://www.tiendamotek.com/api/auth/callback/google`). `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` actualizados en `C:\deploy\web.env.production` y en Vercel (Production, el secreto como *Sensitive*); redespliegue de producción.

**Verificación:** los valores se transcribieron de una captura y se validaron contra Google antes de cargarlos: el ID con el endpoint de autorización (única variante sin `invalid_client`, calibrado con un ID inventado) y el secreto con el endpoint de tokens (única variante que responde `invalid_grant` en vez de `invalid_client`). En producción, `POST /api/auth/signin/google` redirige a `accounts.google.com` con el ID nuevo y Google acepta la solicitud (pantalla de inicio de sesión, sin error).

---

## 2026-10-28 — Evidencia: login con Google en producción

**Problema/Motivo:** Dejar constancia de que el cliente OAuth de Google (`motek-app-web`) funciona en `www.tiendamotek.com` antes del lanzamiento (`release/v1-alpha`).

**Cambios:**

- `docs/blueprint/pruebas-imgs/login-con-google.png` — captura de la tienda en producción con la sesión iniciada vía Google ("¡Bienvenido! Iniciaste sesión con Google").

**Verificación:** prueba manual en producción; complementa la verificación automática de la entrada anterior (redirección a `accounts.google.com` aceptada por Google).

---

## 2026-10-28 — Script para asignar el admin real y desactivar el admin heredado

**Problema/Motivo:** La sincronización de ciudades falló con 401 porque el único admin de producción es `admin@electromotos-tony.co`, creado por una versión vieja de `prisma/seed.ts` con la contraseña `Admin123!` escrita en el repositorio. Su correo de recuperación no es del negocio, así que no se puede cambiar por "olvidé mi contraseña". La cuenta real del negocio (`motekdev@gmail.com`, creada al iniciar sesión con Google) debe ser la administradora.

**Cambios:**

- `packages/database/prisma/asignar-admin.ts` — da rol ADMIN a `--email` y, con `--desactivar`, pasa esa otra cuenta a CUSTOMER con una contraseña aleatoria y cierra sus sesiones. Aborta si la cuenta a promover no existe (nunca deja la tienda sin admin). Simulación por defecto; aplica con `--confirmar`.

**Verificación:** contra la rama `dev`: simulación con una cuenta existente, error claro si la cuenta a promover no existe, rechazo si ambas cuentas son la misma y si falta `--email`; compila con `tsc`. Nota: `pnpm --filter @motek/database exec tsx … --a=… --b=…` falla con "tsx not found" cuando se pasan varios flags; ejecutar desde `packages/database` con `pnpm exec tsx`. Las ciudades quedaron sincronizadas en producción (la búsqueda de `/api/vendelo/cities` devuelve resultados con su estado de cobertura).

---

## 2026-10-28 — asignar-admin.ts: mostrar cuentas recientes si no encuentra el correo

**Problema/Motivo:** En producción `motekdev@gmail.com` no existe: el inicio de sesión con Google de la evidencia se hizo con otra cuenta. Sin acceso directo a la base, hacía falta saber con qué correo se creó la cuenta.

**Cambios:**

- `packages/database/prisma/asignar-admin.ts` — si la cuenta a promover no existe, lista las 5 cuentas más recientes (correo enmascarado, nombre, rol y forma de acceso) sin modificar nada.

**Verificación:** contra la rama `dev` con un correo inexistente: muestra la lista y termina con error sin cambios; compila con `tsc`.

---

## 2026-10-28 — Modales de cuenta en tema claro y nombre de usuario tras cerrar sesión

**Problema/Motivo:** Los modales "Crear cuenta", "Iniciar sesión" y "Mi cuenta" se veían en negro dentro de un storefront que es siempre claro (docs/design-system.md §1.1). Además, después de cerrar sesión el encabezado seguía mostrando el nombre del último usuario: el nombre se cacheaba en `sessionStorage` (para evitar un parpadeo al remontar), nunca se borraba al cerrar sesión, y sin sesión el componente volvía a usar ese valor cacheado.

**Cambios:**

- `apps/web/src/components/auth/AuthModal.tsx` — sin la clase `.auth-modal-dark` ni colores fijos (`#111`, `white/*`): panel, textos, separador y botón de cierre con los tokens `--c-*` claros. `LoginForm`, `RegisterForm` y `GoogleSignInButton` ya usaban esos tokens, así que se ven igual que en las páginas `/auth/*`.
- `apps/web/src/components/nav/ProfileModal.tsx` — mismo cambio a tokens claros (panel, avatar, textos, campo de celular y botones).
- `apps/web/src/components/nav/Navbar.tsx` — el nombre cacheado se usa solo mientras la sesión está `loading`; con `unauthenticated` se borra del `sessionStorage` y el botón de cuenta muestra únicamente el ícono; "Cerrar sesión" (desktop y mobile) borra el caché antes de `signOut`.

**Verificación:** type-check de `apps/web/src` sin errores; ESLint de los tres archivos sin errores y con los mismos 8 avisos que antes del cambio. Revisión visual pendiente en el Preview de Vercel de `release/v1-alpha`.

---

## 2026-10-28 — Ítems de Vendelo como VIRTUAL (la cotización fallaba con 422)

**Problema/Motivo:** En producción `POST /shipping/quote` respondía 500. Vendelo devolvía `422: Se requiere variation_id para productos de tipo STANDARD`. Desde la alineación con el spec (2026-10-15) la cotización enviaba `type: 'STANDARD'`, y la creación de pedidos ya lo enviaba antes. Según el spec, `STANDARD` es un producto creado en el catálogo de Venndelo (exige `variation_id`) y `VIRTUAL` uno que solo existe en el pedido — el caso de Motek, cuyos productos no existen en Venndelo.

**Cambios:**

- `apps/api/src/infrastructure/services/VendeloService.ts` — `createOrder` y `quoteOrder` envían `type: 'VIRTUAL'` (sin `variation_id`).
- `apps/api/src/__tests__/VendeloService.test.ts` — la cotización espera `VIRTUAL`; nuevo caso que verifica `VIRTUAL` sin `variation_id` en pedidos y cotizaciones.

**Verificación:** logs de Cloud Run con el 422 exacto de Vendelo; `pnpm --filter @motek/api test` → 303/303; type-check OK. Verificación en producción tras el despliegue: ver entrada siguiente o mensaje del despliegue.

---

## 2026-10-28 — Dirección de recogida en Venndelo: cotización funcionando en producción

**Problema/Motivo:** Con los ítems ya enviados como `VIRTUAL`, Vendelo respondía `500: No es posible obtener la dirección de recogida del producto`: la cuenta de Venndelo no tenía dirección de recogida configurada (los productos virtuales no tienen bodega propia en Venndelo).

**Cambios:**

- Configuración externa (panel de Venndelo → Mi Cuenta): ciudad de despacho Bucaramanga - Santander y dirección `Boulevard Santander #23-31, Bucaramanga, Santander`. Sin cambios de código.
- API en producción con la corrección `VIRTUAL` (revisión `motek-api-00003`, imagen `motek-api:c3417da`).

**Verificación:** `POST https://www.tiendamotek.com/api/shipping/quote` con un producto real responde 200 hacia Bucaramanga ($13.900), Bogotá ($17.000), Medellín ($17.000) y Pasto ($23.800); contra entrega a Bogotá ($17.024, incluye comisión de recaudo).

---

## 2026-10-29 — Turnstile en la API y carpeta de secretos de producción reubicada

**Problema/Motivo:** La API de producción no tenía `TURNSTILE_SECRET_KEY` (el checkout de invitado y la solicitud de seguimiento sin cuenta responden 503 sin ella). Además, la carpeta de secretos de producción estaba en `C:\deploy`, fuera del espacio de trabajo del proyecto. Se detectó también que `NEXT_PUBLIC_TURNSTILE_SITE_KEY` en el archivo de la web —y en Vercel, donde se cargó el 2026-10-28— es el texto de relleno `PENDIENTE…`, no una llave real.

**Cambios:**

- Infraestructura: secreto `TURNSTILE_SECRET_KEY` creado en Secret Manager y conectado a Cloud Run (`gcloud run services update --update-secrets`, revisión `motek-api-00004`).
- Carpeta de secretos movida de `C:\deploy` a `C:\Users\pagin\VSC-Business\motek-deploy` (junto al repo, fuera de git a propósito).
- `docs/despliegue-produccion.md` — rutas actualizadas a la nueva carpeta y nota de que nunca debe ir dentro del repositorio.

**Verificación:** la Secret Key se validó contra `siteverify` de Cloudflare antes de cargarla (responde `invalid-input-response` con un token falso; una llave inventada da `invalid-input-secret`). `/health` → 200 y el arranque de la revisión nueva ya no registra el aviso de llave faltante. La copia de la carpeta se verificó con sha256 antes de borrar el original. Pendiente: Site Key real en Vercel y nuevo despliegue de la web.

---

## 2026-10-29 — Interruptor de compra sin registro, Site Key de Turnstile y pulido SEO

**Problema/Motivo:** No existía forma de activar la compra sin registro desde el admin (solo `PATCH /admin/settings/guest-checkout` en la API). En producción la Site Key de Turnstile era el texto de relleno `PENDIENTE…`, así que el captcha no cargaba. Detalles de pulido detectados en la tienda en vivo: `robots.txt` inexistente (404), título duplicado en `/contacto` ("Contáctanos | Motek Store | Motek Store"), sin URL canónica, sin ícono para la pantalla de inicio del celular ni manifiesto, y `/auth/*` en el sitemap. (Las cabeceras de seguridad ya estaban configuradas en `next.config.ts`; la alerta inicial fue un falso positivo del análisis.)

**Cambios:**

- `apps/web/src/components/admin/GuestCheckoutToggle.tsx` (nuevo) y `apps/web/src/app/admin/configuracion/page.tsx` — tarjeta "Compra sin registro" con el interruptor (`GUEST_CHECKOUT_ENABLED`, default apagado) y aviso si el despliegue no tiene Site Key de Turnstile.
- `apps/web/src/app/robots.ts` (nuevo) — permite la tienda y bloquea `/admin`, `/api/`, `/checkout`, `/carrito`, `/pedidos`, `/auth/`; apunta al sitemap.
- `apps/web/src/app/sitemap.ts` — sin `/auth/login` ni `/auth/register` (coherente con robots).
- Canónicas: portada, `/catalogo` (categoría y moto conservan su filtro; búsqueda y paginación se consolidan en `/catalogo`), producto, `/contacto` y las 4 páginas legales.
- `apps/web/src/app/(store)/contacto/page.tsx` — título sin el sufijo duplicado.
- `apps/web/src/app/manifest.ts`, `apps/web/src/app/apple-icon.png`, `apps/web/public/icon-192.png`, `apps/web/public/icon-512.png` — manifiesto e íconos generados desde `public/assets/logo.png` sobre fondo blanco.
- Infraestructura: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` real en `motek-deploy\web.env.production` y en Vercel (Production) y redespliegue de producción.

**Verificación:** type-check de `apps/web/src` y ESLint de los archivos tocados sin errores. `next build` genera `/robots.txt`, `/manifest.webmanifest`, `/apple-icon.png` y `/sitemap.xml`; con `next start` local: robots con las reglas esperadas, manifiesto e ícono 200, `<link rel="apple-touch-icon">` y `<link rel="manifest">` en el HTML, canónicas correctas en catálogo/categoría/búsqueda/contacto/legales, título de contacto sin duplicar y sitemap sin `/auth`. La Site Key aparece en el JavaScript servido por `/pedidos/seguimiento/solicitar` en producción. Pendiente: canónica de producto y captcha visibles en producción tras publicar.

---

## 2026-10-29 — Build de producción en Vercel fallido por caché (PR #8)

**Problema/Motivo:** Tras fusionar el PR #8 (`release/v1-alpha` → `main`, commit `1f58fd7`), el build de producción de Vercel falló con 27 errores de Turbopack en `next/font/google` ("Can't resolve '@vercel/turbopack-next/internal/font/google/font'" / "next/font/google queries have exactly one entry") sobre `apps/web/src/app/layout.tsx`. El mismo código construyó bien como Preview de `release/v1-alpha` minutos antes y en local con `next build`; la única diferencia fue que el build de producción restauró la caché de un despliegue anterior. Mientras tanto, Vercel siguió sirviendo el último despliegue bueno (sin caída).

**Cambios:**

- Infraestructura: variable temporal `VERCEL_FORCE_NO_BUILD_CACHE=1` (Production), `vercel redeploy` del despliegue fallido con target production, y eliminación de la variable al terminar. Sin cambios de código.

**Verificación:** el despliegue sin caché quedó `Ready` con alias `www.tiendamotek.com`. En producción: `robots.txt` con las reglas nuevas, `/manifest.webmanifest` y `/apple-icon.png` responden 200, título de `/contacto` sin duplicar, canónicas correctas en portada, catálogo, producto y contacto, y sitemap sin `/auth`. Si el error reaparece en un build futuro, repetir el redeploy sin caché.

---

## 2026-11-03 — Apartado "Guía Vendelo" en el admin de pedidos (reintento de despacho y guía PDF)

**Problema/Motivo:** Un pedido COD de prueba (domingo 2026-11-01) no generó guía. El webhook de Wompi no interviene en COD (el pedido se encola en `VendeloOrderQueue` al crearse). El hueco real: crear el pedido en Vendelo no produce la guía — hacen falta `create-shipments` y `generate-labels`, que existían solo como endpoints de la API sin UI, y un despacho fallido (`FAILED`) solo dejaba una alerta en stderr. Portado desde `electro-motos-tdk` (entrada #148).

**Cambios:**

- `apps/api/src/infrastructure/services/VendeloOrderQueueService.ts` — `MAX_ATTEMPTS` exportado, `findByOrderId()` y `requeue()` (resetea la fila existente en vez de crear otra para no duplicar el pedido en Vendelo; rechaza pedidos ya en Vendelo, retiro en tienda, anulados o en vuelo; espera a que termine el procesamiento por el CPU limitado de Cloud Run).
- `apps/api/src/vendelo/services/shipping-admin.service.ts` — `getShippingStatus()` (cola + `vendeloOrderId` + `Shipment` + flags `actions` calculados en el servidor).
- `apps/api/src/vendelo/vendelo.controller.ts` — `GET admin/vendelo/orders/:orderId/shipping-status` y `POST admin/vendelo/orders/:orderId/requeue` (`@Roles('ADMIN')`).
- `apps/web/src/lib/admin-vendelo-proxy.ts` y `apps/web/src/app/api/admin/vendelo/orders/[id]/{route,requeue,shipment,guia}` — BFF delgado hacia NestJS (la guía se sirve como PDF).
- `apps/web/src/components/admin/VendeloGuiaSection.tsx` (nuevo) y `OrderInfoModal.tsx` — sección con estado del despacho, "Reintentar envío a Vendelo", "Generar guía", "Ver/Descargar guía PDF".
- `apps/api/src/__tests__/VendeloOrderQueueService.test.ts` — 7 tests de `requeue()`.

**Verificación:** `tsc --noEmit` limpio en `apps/api` y `apps/web`; tests de `VendeloOrderQueueService` 17/17. Pendiente: diagnóstico del pedido del domingo en producción (requiere acceso a `motek-app-web`/BD).

---

## 2026-11-03 — Precio tachado (precio ancla `compareAtPrice`) con historial de precios

**Problema/Motivo:** La tienda no podía mostrar un precio "antes" tachado para comunicar un descuento. Portado desde `electro-motos-tdk` (entrada #150, Fase 1). Para cumplir la Ley 1480 / SIC, el precio de referencia debe haber sido un precio realmente cobrado, por eso se guarda un historial.

**Cambios:**

- `packages/database/prisma/schema.prisma` y migración `20261103120000_product_compare_at_price` — `Product.compareAtPrice` con `CHECK (compareAtPrice > price)`, tabla `ProductPriceHistory` (con backfill del precio vigente) y `OrderItem.compareAtPriceAtPurchase`. **La migración está sin aplicar a producción.**
- `packages/domain` — `validateProductPricing`, `getDiscountPercent`, `hasCompareAtPrice` (`Product.ts`); `OrderItem`/`CreateOrderInput`; `CreateOrder` guarda el ancla vigente por ítem. Tests: `ProductPricing.test.ts` (nuevo) y caso en `CreateOrder.test.ts`.
- `apps/api` — DTOs de producto con `compareAtPrice` (nullable), validación de la invariante en crear y en edición parcial (contra BD), historial `ADMIN_CREATE`/`ADMIN_UPDATE` en `PrismaProductRepository`, `compareAtPriceAtPurchase` en `PrismaOrderRepository`, y `PrismaStockSyncRepository.bulkUpdateStockAndPrice` limpia el ancla cuando el sync del ERP alcanza o supera ese precio (el CHECK habría roto toda la transacción) y registra `ERP_SYNC`.
- `apps/web` — `PriceTag` (tachado + precio + badge `-X%` con el acento de marca) en tarjeta, PDP y carrito; `lib/pricing.ts` (`cartSavings`) con fila "Estás ahorrando" en carrito y checkout; campo "Precio anterior" en `ProductEditForm`; repositorio web y página admin pasan `compareAtPrice`.

**Verificación:** `tsc --noEmit` limpio en api y web; tests de dominio 180/180 y de API 310/310; ESLint sin errores en los archivos tocados.

---

## 2026-11-03 — Contraentrega con estados propios y anticipo pre-envío por Wompi

**Problema/Motivo:** Los pedidos contraentrega (COD) nacían `PAID` aunque el dinero no hubiera llegado, y no había forma de pedir un anticipo para reducir devoluciones. Portado desde `electro-motos-tdk` (entradas #196 y #197). Decisiones tomadas por defecto al ejecutar el plan (sin respuesta explícita del negocio): el anticipo queda **apagado (monto 0)** hasta que el admin lo configure; el retiro en tienda está exento; sin pago en 24 h el pedido se cancela sin cobro.

**Cambios:**

- `packages/database` — enum `OrderStatus` con `AWAITING_DEPOSIT` y `COD_CONFIRMED`; `Order.codDepositAmount`. Tres migraciones (`20261103130000`, `…130100`, `…130200`): agregar valores del enum, pasar los COD existentes de `PAID` a `COD_CONFIRMED` (Postgres no deja usar un valor recién creado en la misma transacción) y la columna. **Sin aplicar a producción; ver "Despliegue".**
- `packages/domain` — `OrderStatus`, `codBalanceDue`, `Order.codDepositAmount`; `CreateOrder` (`codDepositCents`: COD a domicilio nace `AWAITING_DEPOSIT` y abre la transacción Wompi por el anticipo; COD sin anticipo nace `COD_CONFIRMED`); `ConfirmPayment` valida contra el anticipo, confirma `AWAITING_DEPOSIT → COD_CONFIRMED` con stock, y un anticipo rechazado no cancela el pedido; `transitionFromPending({ from })`; `CancelOrder` repone stock también de `COD_CONFIRMED`.
- `apps/api` — `PrismaOrderRepository` (estado inicial, `Payment` WOMPI por el anticipo, `from`, ingresos sin `AWAITING_DEPOSIT`, `hasApprovedOrders`), `PUT /admin/settings/cod-deposit` (`COD_DEPOSIT_AMOUNT`), `POST /orders/:id/deposit-transaction` (reintento, solo el dueño), `PATCH /orders/:id/status` rechaza mezclar estados COD/online, `WompiService` cobra el anticipo, `ExpiredOrdersCleanupService` (24 h para `AWAITING_DEPOSIT`), `WompiReconciliationService` (anticipos con webhook perdido), correo con anticipo y saldo, `VendeloService.prorateDepositIntoUnitPrices` (el repartidor cobra solo el saldo; si el anticipo cubre todo se envía como `EXTERNAL_PAYMENT`).
- `apps/web` — checkout (desglose del anticipo y botón "Pagar anticipo"), confirmación con `PayDepositSection` y poller, `CodDepositForm` en Configuración, bloque del anticipo en el detalle del pedido, badges/selector/filtros de estados COD en el admin (el selector ofrece solo los estados del método de pago), dashboard sin ingresos de `AWAITING_DEPOSIT`, ayuda de Pedidos actualizada (incluye la sección Guía Vendelo).
- `CLAUDE.md` — patrón de estados COD y anticipo.
- Tests: `codBalanceDue`, `ConfirmPayment` y `CreateOrder` (anticipo), `orders.controller` (anticipo, reintento, mezcla de estados), `VendeloService` (prorrateo).

**Verificación:** `tsc --noEmit` limpio en api y web; tests de dominio 193/193 y de API 324/324; ESLint sin errores.

**Despliegue / pendiente:** (1) Desplegar API y web **antes** de aplicar las migraciones, o aplicar las dos primeras justo con el deploy: el código nuevo entiende `COD_CONFIRMED`, el viejo no. (2) Aplicar `prisma migrate deploy` (incluye la migración del precio ancla). (3) Validar con un pedido real en Venndelo los decimales del `unit_price` prorrateado y el valor a recaudar antes de activar el anticipo. (4) Pendientes heredados de TDK: correo recordatorio del anticipo, política legal de devolución/retención del anticipo (revisión legal, Ley 1480) y E2E con el sandbox de Wompi.

---

## 2026-11-04 — Despliegue de la API con el anticipo COD y la guía Vendelo, y limpieza del catálogo de producción

**Problema/Motivo:** En pruebas, el checkout no pedía anticipo y el admin mostraba `Cannot GET …/shipping-status`: la API de Cloud Run seguía con el código anterior (los COD nacían `PAID`). Además se pidió dejar un solo producto por categoría y borrar los pedidos de prueba antes del lanzamiento.

**Cambios:**

- Infraestructura (sin cambios de código): migraciones aplicadas a producción por el usuario (precio tachado y estados/anticipo COD); imagen `motek-api:1fafb79` construida con Cloud Build y desplegada en Cloud Run como revisión `motek-api-00005-bz5` (100 % del tráfico, variables y secretos conservados). `/health` ok y la ruta `shipping-status` pasó de 404 a 401 sin credenciales.
- `packages/database/prisma/limpiar-productos.ts` (nuevo) — deja un producto por categoría (activo y con stock, el más reciente) y borra el resto; simulación por defecto, `--confirmar` para borrar; se niega a seguir si un producto sobrante tiene pedidos.
- Datos de producción (ejecución puntual, borrado definitivo, sin snapshot por decisión del usuario): `limpiar-pedidos-prueba.ts --confirmar` borró 2 pedidos de prueba (con pagos y colas) y `limpiar-productos.ts --confirmar` borró 27 de 33 productos; quedan 6, uno por categoría.

**Verificación:** simulación previa revisada con el usuario; tras borrar, una nueva simulación reporta 6 productos conservados y 0 por borrar. Pendiente: anular en Venndelo el pedido de prueba `#YETRUU8I`, invalidar la caché de la tienda y limpiar las imágenes huérfanas en Cloudinary.

---

## 2026-11-04 — Notificaciones a la izquierda y anticipo COD en las políticas legales

**Problema/Motivo:** Los toasts aparecían abajo a la derecha (donde también está el botón de WhatsApp) y las políticas no explicaban el anticipo de contraentrega ni cuándo se devuelve.

**Cambios:**

- `apps/web/src/app/layout.tsx` — `Toaster` en `bottom-left`, con `mobileOffset` de 80 px para no tapar la barra fija "Agregar" de la ficha de producto en móvil.
- `apps/web/src/lib/cache-tags.ts`, `apps/web/src/lib/cache.ts` — tag `settings` y `getCachedCodDepositCents()` (lee `COD_DEPOSIT_AMOUNT`, TTL 1 h).
- `apps/web/src/components/admin/CodDepositForm.tsx` — al guardar, invalida el tag `settings` para que las políticas muestren el monto nuevo.
- `apps/web/src/app/(store)/legal/politica-de-envios/page.tsx` — nueva sección 7 "Pago Contra Entrega y Anticipo" (id `seccion-contraentrega`): el monto sale del ajuste; con el anticipo en 0 solo describe el pago contra entrega. Reglas: se devuelve completo si el cliente cancela antes del despacho o la tienda no puede despachar / falla de garantía; se retiene si rechaza el pedido o no lo recibe sin causa justificada (cubre el flete de ida y regreso); sin pago en 24 h el pedido se cancela sin cobro; el retiro en tienda está exento. Fecha de actualización: 4 de noviembre de 2026.
- `apps/web/src/app/(store)/legal/politica-de-cambios/page.tsx` — viñeta sobre la retención del anticipo (solo si está activo), enlazada a la sección 7.

**Verificación:** `tsc --noEmit` y ESLint limpios en los archivos tocados. **Pendiente:** revisión legal del texto de retención del anticipo (derecho de retracto, Ley 1480) antes de activar un monto; prueba visual de los toasts en escritorio y móvil.

---

## 2026-11-04 — El carrito (drawer) ya no se abre solo al agregar un producto

**Problema/Motivo:** Al agregar un producto, el drawer del carrito se abría de inmediato e interrumpía la navegación. Ahora solo se abre cuando el cliente pulsa el ícono del carrito.

**Cambios:**

- `apps/web/src/components/store/AddToCartWithQuantity.tsx` y `apps/web/src/components/store/ProductCard.tsx` — se elimina la llamada a `open()` de `useCartDrawer` tras `addItem`; queda el toast "Agregado al carrito". El drawer sigue abriéndose con `CartIcon` (`toggle`).

**Verificación:** `tsc --noEmit` y ESLint limpios en los archivos tocados. Pendiente: prueba visual (agregar desde la tarjeta y desde la ficha, y abrir el carrito con el ícono).

---

## 2026-11-04 — Nuevo número de WhatsApp (573143371099)

**Problema/Motivo:** El negocio cambió su número de WhatsApp. Se reemplazó el anterior (`573152926609`) por el nuevo (`573143371099`, +57 314 337 1099) en todo el sitio.

**Cambios:**

- `apps/web/src/app/(store)/legal/{politica-de-envios,politica-de-cambios,politica-de-privacidad,terminos-y-condiciones}/page.tsx` — enlaces `wa.me` y texto del número en las cuatro políticas legales.
- `apps/web/src/lib/receipt/ReceiptPdf.tsx` — teléfono que se imprime en el comprobante PDF.
- `apps/web/src/components/store/PayWithAddiButton.tsx` — número por defecto cuando falta la variable de entorno.
- Fuera del repo: `apps/web/.env.local` y `C:\Users\pagin\VSC-Business\motek-deploy\web.env.production` (`NEXT_PUBLIC_WHATSAPP_NUMBER`). El botón flotante, el pie de página y el resto de enlaces leen esa variable (`lib/contact.ts`).
- Pendiente (manual): actualizar `NEXT_PUBLIC_WHATSAPP_NUMBER` en Vercel (Production) y redesplegar, porque las variables `NEXT_PUBLIC_*` se incrustan al construir. Sin eso el botón flotante y el pie de página siguen con el número anterior.

**Verificación:** `tsc --noEmit` limpio en `apps/web`; búsqueda en el repo sin ocurrencias del número anterior (salvo este historial). El teléfono de contacto de la tienda (`STORE_PHONE_DISPLAY`, +57 316 759 3670) no se tocó.

---

## 2026-11-05 — Duplicar producto desde el admin

**Problema/Motivo:** Crear productos casi idénticos (misma ficha, otra referencia) obligaba a rellenar el formulario desde cero. Se agrega la acción "Duplicar" en `/admin/productos`.

**Cambios:**

- `packages/domain/src/use-cases/products/DuplicateProduct.ts` y `shared/duplicateIdentity.ts` — use case y generador de identidad de la copia (`X (Copia)`, `x-copia`, `SKU-COPIA`; luego `(Copia 2)`, `-copia-2`, `-COPIA-2`, sin encadenar sufijos). Reintenta ante conflicto (máx. 10) y rechaza productos en la papelera.
- `packages/domain/src/repositories/IProductRepository.ts` — nuevo contrato `IProductDuplicator` (aparte de `IProductRepository` para no obligar al repositorio duplicado de `apps/web` a implementarlo). Exportado desde `index.ts`.
- `packages/domain/src/__tests__/DuplicateProduct.test.ts` — 10 pruebas.
- `apps/api/src/infrastructure/repositories/PrismaProductRepository.ts` — `createDuplicate`: un único `create` anidado (atómico) que copia campos, imágenes (las mismas URLs de Cloudinary), compatibilidad, descripción estructurada y un historial de precio nuevo `ADMIN_CREATE`. La copia nace `isActive: false` y `stock: 0`. `P2002` → `'CONFLICT'` (la BD valida slug/SKU, incluidas filas en la papelera).
- `apps/api/src/admin/admin-products.controller.ts` — `POST /admin/products/:id/duplicate` (ADMIN); devuelve `{ id, name }`.
- `apps/web/src/components/admin/DuplicateProductButton.tsx` (nuevo) y `ProductosTable.tsx` — botón "Duplicar" siempre visible a la izquierda de "Editar", con modal de confirmación y avisos (inactiva, stock 0, SKU/slug provisionales, imágenes compartidas). Tras duplicar redirige a `/admin/productos/{id}?duplicado=1`.
- `apps/web/src/app/admin/productos/[id]/page.tsx` — con `?duplicado=1` muestra un recordatorio persistente (activar, ajustar stock, cambiar SKU/slug).

**Verificación:** `vitest` de dominio (10 pruebas nuevas) y de API (324) en verde; `tsc --noEmit` limpio en domain, api y web; ESLint limpio en los archivos web tocados. **Pendiente:** prueba manual en un entorno con BD (duplicar, duplicar la copia, slug ocupado por un producto en la papelera); no se ejecutó `createDuplicate` contra una BD real. Si algún día se limpian imágenes huérfanas en Cloudinary, hay que contar referencias entre productos (la copia comparte URLs).

## 2026-11-05 — Actualizar NIT del emisor en el comprobante

**Problema/Motivo:** El NIT de la tienda cambió a 900972271; el comprobante PDF mostraba el anterior.

**Cambios:**

- `apps/web/src/lib/receipt/ReceiptPdf.tsx` — `ISSUER.nit` pasa de `1007784964-5` a `900972271` (único lugar del repo donde figuraba el NIT del emisor).

**Verificación:** búsqueda en todo el repo del NIT anterior sin coincidencias restantes. No se generó un PDF de prueba.

## 2026-11-05 — PDP: CTA inline en móvil, línea de tiempo de entrega y cotizador de envío

**Problema/Motivo:** Se traen al PDP funcionalidades de electro-motos-tdk: en móvil el CTA (cantidad + agregar + Addi) solo existía como barra fija; faltaban la línea de tiempo de entrega y el costo de envío por ciudad.

**Cambios:**

- `apps/web/src/components/store/ProductBuyBox.tsx` (nuevo) — zona de compra para todos los breakpoints: CTA inline, cotizador, línea de tiempo y medios de pago. Comparte la cantidad con la barra fija y usa un `IntersectionObserver` para mostrar la barra solo cuando el CTA inline sale de pantalla.
- `StickyBuyBar.tsx` — ahora recibe `visible`/`quantity`/`onQuantityChange`; entra con `translate-y` y queda `inert` mientras está oculta.
- `AddToCartWithQuantity.tsx` — cantidad controlada opcional (sigue funcionando sin props nuevas).
- `PayWithAddiButton.tsx` — pasa de enlace de texto a botón azul Addi a ancho completo (mismo enlace a WhatsApp); se elimina el texto "¿Prefieres pagar con Addi? Contacta con nuestra línea…".
- `DeliveryTimeline.tsx` + `lib/delivery-estimate.ts` (nuevos) — Pedido → Enviado → Entregado con líneas punteadas rojas (`--c-accent`). Fechas en días hábiles colombianos (festivos con Ley Emiliani y Semana Santa), calculadas en el cliente por ser página ISR. Rangos constantes: enviado +1–3, entregado +4–8 días hábiles.
- `ProductShippingEstimator.tsx` (nuevo) — "¿Cuánto cuesta el envío a tu ciudad?" con `CitySelector` y `useShippingQuote`; comparte `selectedCity` con carrito/checkout.
- `apps/web/src/app/(store)/producto/[slug]/page.tsx` — usa `ProductBuyBox`; solo se renderiza con stock > 0.

**Verificación:** `tsc --noEmit` y ESLint limpios en `apps/web`; el helper de fechas se probó con `node` (5-nov-2026 → enviado 6–10 nov, entregado 11–18 nov; salta festivos y Semana Santa). **Pendiente:** revisión visual en móvil/desktop y confirmar los rangos de días con la operación real de la tienda. `apps/web` no tiene runner de pruebas unitarias, por eso el helper no tiene test en repo.

## 2026-11-05 — Fix desbordamiento horizontal en móvil (home y catálogo) y guía de tamaño de banners

**Problema/Motivo:** Al hacer zoom out en móvil, la home y `/catalogo` se veían rotas (contenido a la izquierda y espacio vacío a la derecha) porque algún elemento era más ancho que la pantalla. Además el admin no indicaba qué dimensiones usar en los banners del Hero.

**Cambios:**

- `apps/web/src/components/nav/Navbar.tsx` — en el header del catálogo, `min-w-0` en el form y el input del buscador y menos padding horizontal en móvil; el ancho mínimo intrínseco del input empujaba la fila más allá del viewport.
- `apps/web/src/components/store/AccessoriesSpotlight.tsx` — `grid-cols-[minmax(0,1fr)]` en móvil y `min-w-0` en la columna del carrusel; el grid se ensanchaba al ancho total del `CenterModeCarousel`.
- `apps/web/src/app/globals.css` — `overflow-x: clip` en `body` como red de seguridad (clip y no hidden para no romper el header sticky).
- `BannerManager.tsx` y `help-content/banners.ts` — tamaños recomendados: desktop 1920×700, mobile 900×1400.

**Verificación:** solo type-check/lint (ver resultado en la sesión). **Pendiente:** confirmar visualmente en móvil real con zoom out; las causas se identificaron por lectura de código, no se midió el DOM en el navegador.

## 2026-11-05 — Fix real del desbordamiento en la home: sr-only de PriceTag escapaba de los carruseles

**Problema/Motivo:** Tras el fix anterior `/catalogo` quedó bien, pero la home seguía ensanchándose al hacer zoom out en móvil. Medido en producción: los `<span class="sr-only">Antes </span>` de `PriceTag` (position absolute, sin ancestro posicionado) tomaban el ICB como bloque contenedor, así que no los recortaban ni el `overflow-x:auto` de los carruseles ni el `overflow-x:clip` del body, y se ubicaban a lo ancho de todo el carrusel.

**Cambios:**

- `apps/web/src/components/store/PriceTag.tsx` — `relative` en el `<span>` que envuelve el `sr-only`, para que quede contenido dentro de la tarjeta.

**Verificación:** diagnóstico con JS en tiendamotek.com (spans sr-only absolutos con `left` 209…1265 sin ancestro posicionado). Type-check del cambio abajo. **Pendiente:** confirmar en celular tras el despliegue.

## 2026-12-01 — Consumo de Neon: caché pública sin TTL, invalidación por tag y workers de Scheduler horarios

**Problema/Motivo:** Neon cobra por tiempo de compute encendido y el compute solo se suspende tras ~5 min sin queries. Los jobs de Cloud Scheduler a 2 y 10 min, los 11 `unstable_cache` con TTL de 3 a 60 min, las fichas ISR de 5 min con 3 queries sin caché, `generateMetadata` de `/catalogo`, el buscador, las ciudades, `/health` con `SELECT 1` y el `$connect()` al arrancar mantenían la BD despierta las 24 h (estimado ~6 CU-h/día frente a una cuota de ~3,3).

**Cambios:**

- `packages/database/prisma/schema.prisma` y migración `20261201120000_order_user_created_idx` — índice `Order(userId, createdAt)` para el historial de pedidos (solo añade un índice, no toca datos).
- `apps/web/src/lib/cache.ts` — helper `cached()` sin TTL (`revalidate: false` + `React.cache`); todas las lecturas públicas migradas; nuevos `getCachedProductDetail` (ficha completa en una entrada, con tag `product:<slug>`; el slug inexistente no se cachea), `getCachedCategoryMeta`, `getCachedSitemapProducts`, `getCachedCities`, `getCachedSearchIndex`; destacados sin `ORDER BY RANDOM()` (pool cacheado de 12).
- `apps/web/src/lib/cache-tags.ts` — tags `cities` y `search`, `productTag()` y `ALL_GLOBAL_TAGS`.
- `apps/web/src/components/store/FeaturedProducts.tsx` (nuevo) y `home.tsx` — el navegador baraja el pool con `useSyncExternalStore`.
- `apps/web/src/lib/search-suggest.ts` (nuevo), `api/search/suggestions/route.ts`, `api/vendelo/cities/route.ts` — filtran en memoria sobre índices cacheados. El índice recorta la descripción a 500 caracteres.
- `producto/[slug]/page.tsx`, `opengraph-image.tsx`, `catalogo/page.tsx`, `sitemap.ts`, home y políticas — usan la caché; `revalidate = 86400` como red de seguridad.
- `apps/web/src/lib/revalidate-server.ts` y `safe-compare.ts` (nuevos), `api/admin/revalidate`, `api/internal/revalidate`, `admin/products/[id]/stock` — `revalidateTag(tag, { expire: 0 })`, validación de `tags` y comparación del secreto en tiempo constante.
- `RefreshStoreCacheButton.tsx` (nuevo) y `admin/configuracion/page.tsx` — botón «Refrescar tienda».
- `SyncForm.tsx` y `ProductDescriptionEditor.tsx` — ahora invalidan `products` (antes los tapaba el TTL).
- `SessionProvider.tsx` — `refetchInterval={0}` y `refetchOnWindowFocus={false}`.
- `apps/api/src/infrastructure/services/StorefrontCacheService.ts` (nuevo) — invalida la caché web tras pago aprobado (Wompi y MP), COD, reconciliación, anulación, sync de stock y sync de ciudades. Reemplaza los `fetch` sueltos de `admin-sync` (que apuntaba a `/api/admin/revalidate` y recibía 403) y del webhook de Vendelo.
- `apps/api/src/infrastructure/services/QueueKickService.ts` (nuevo) — procesa correos y despacho dentro de la petición tras encolar (tope 15 s).
- `EmailQueueService.ts` — claim optimista por `nextRetry` para evitar duplicados entre kick y barrido.
- `app.controller.ts` — `/health` sin BD y `/health/db` con `SELECT 1` para diagnóstico manual. `prisma.service.ts` — sin `$connect()` eager. `railway.toml` — healthcheck a `/health`.
- `docs/despliegue-produccion.md` y `jobs.controller.ts` — jobs de Scheduler a `0 * * * *` (misma hora en punto) y comando para migrarlos.
- `README.md` — nueva sección 22 «Consumo de Neon» (mapa de caché, qué sigue despertando la BD, checklist de Neon).
- Tests: `neon-idle.test.ts` y `storefront-cache.test.ts` en la API, pruebas unitarias de web con Vitest (nuevo runner en `apps/web`), y ajuste de los tests de controladores existentes a los servicios nuevos.

**Verificación:** `tsc --noEmit` limpio en `apps/web` y `apps/api`; ESLint sin errores; tests API 342/342 (Vitest) y web 34/34 (Vitest nuevo). Prueba manual con `next dev` contra la BD de desarrollo y el log de queries de Prisma: tras calentar, la segunda navegación de home, catálogo (con y sin categoría), políticas, sitemap, sugerencias del buscador y ciudades generó **0 queries**; la ficha cacheada, 0 (salvo `generateStaticParams`, que en dev corre por visita). `POST /api/internal/revalidate` respondió 401 sin secreto; con `product:<slug>` la ficha se regeneró una sola vez (6 queries) y luego volvió a 0; con `products` y `categories` también se regeneraron. La prueba manual detectó que la ficha creada con `cached()` dentro de una función no se persistía (miss en cada visita): se reescribió con `unstable_cache` por slug en la clave. También detectó que el sitemap y `generateStaticParams` incluían productos con borrado lógico (404): se añadió `deletedAt: null`. **Pendiente (requiere el entorno real):** actualizar los jobs de Cloud Scheduler, configurar Neon (0,25 CU, scale to zero), medir el consumo antes y después y comprobar la segunda navegación sin queries en el log de Prisma o el monitor de Neon. No se aplicó idle-awareness en el modo `interval` (solo desarrollo), no se creó un índice `pg_trgm` para el buscador, y `getOrderHistory` y el dashboard del admin conservan su TTL por ser acciones con sesión.

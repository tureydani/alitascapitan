# Alitas Capitan

Reconstrucción en Next.js del backend + panel admin + landing pública que antes
vivían en tres carpetas sueltas (`backend/`, `frontend/`, `Landing-page-Pampeno/`).
Todo (API, admin, sitio público) vive ahora en un solo proyecto Next.js con
App Router, Prisma/PostgreSQL y autenticación por JWT en cookie httpOnly.

## Requisitos

- Node.js 20+
- PostgreSQL (local o remoto)

## Puesta en marcha

1. **Crea la base de datos** (puede ser una nueva, no reutilices la contraseña del proyecto viejo):

   ```sql
   CREATE DATABASE alitas_capitan;
   ```

2. **Configura `.env`** (ya existe con placeholders, edítalo):

   ```
   DATABASE_URL="postgresql://postgres:TU_PASSWORD@localhost:5432/alitas_capitan?schema=public"
   JWT_SECRET="<genera uno nuevo>"   # p.ej: openssl rand -base64 32
   ```

   ⚠️ **Importante**: el `.env` del backend viejo (`backend/.env`) quedó
   commiteado en el historial de git del repo original, con la contraseña
   real de PostgreSQL y un JWT secret. Rota esa contraseña en PostgreSQL
   cuanto antes y usa un `JWT_SECRET` nuevo aquí — nunca reutilices esos
   valores.

3. **Instala dependencias y aplica el esquema:**

   ```bash
   npm install
   npx prisma migrate dev --name init
   ```

4. **Crea el primer usuario admin** (no hay seed automático por seguridad —
   créalo manualmente para no dejar una contraseña por defecto en el repo):

   ```bash
   npx prisma studio
   ```

   O desde código, una sola vez:

   ```ts
   import { prisma } from "@/lib/prisma";
   import { hashPassword } from "@/lib/auth";

   await prisma.user.create({
     data: {
       username: "admin",
       passwordHash: await hashPassword("elige-una-contraseña-fuerte"),
       role: "admin",
     },
   });
   ```

5. **Levanta el proyecto:**

   ```bash
   npm run dev
   ```

   - Sitio público: http://localhost:3000
   - Panel admin: http://localhost:3000/admin (redirige a `/admin/login`)

## Estructura

- `src/app/page.tsx` — landing pública (menú, carrito, checkout por WhatsApp)
- `src/app/admin/**` — panel administrativo (productos, pedidos, facturas, usuarios), protegido por `src/proxy.ts`
- `src/app/api/**` — API REST (products, orders, order-items, invoices, users, auth)
- `prisma/schema.prisma` — modelo de datos (PostgreSQL vía Prisma)
- `src/lib/auth.ts`, `src/lib/session.ts` — JWT (cookie httpOnly) y verificación de sesión/rol
- `src/lib/upload.ts` — subida de imágenes de productos con validación de tipo/tamaño

## Qué cambió respecto al proyecto original

- **Autenticación real en todos los endpoints de escritura.** El backend viejo
  generaba un JWT en el login pero ningún otro endpoint lo verificaba —
  cualquiera podía borrar productos o crear usuarios sin token.
- **Un solo origen de verdad para disponibilidad de producto**: se fusionaron
  las columnas `available` (boolean) y `estado` (texto libre) en un único
  enum `status`.
- **Validación con Zod** en cada endpoint, en vez de checks manuales
  incompletos.
- **Subida de imágenes validada** (tipo MIME y tamaño máximo) — el backend
  viejo aceptaba cualquier archivo con cualquier extensión.
- **Transacciones correctas para el control de stock**: el update de stock es
  condicional (`WHERE stock >= cantidad`) dentro de una transacción Prisma,
  evitando la carrera que existía en el código original.
- **Sin rutas duplicadas**: el `index.js` viejo registraba todas las rutas dos
  veces por un copy-paste.
- **Sin secretos en el repo**: `.env` está en `.gitignore` desde el primer
  commit de este proyecto.

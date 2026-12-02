# TripSplitter

Aplicación web para registrar gastos de viaje, consultar balances y proponer una liquidación entre integrantes.

## Requisitos

- Node.js 22.5 o superior.
- `npm install` para instalar las dependencias.

## Ejecutar en Windows

Desde PowerShell, en la carpeta `TripSplitter`:

```powershell
npm install
npm start
```

Abrí `http://127.0.0.1:4173`. Sin `DATABASE_URL`, la app usa `tripsplitter.sqlite` local; si existe `.env.local` con las variables de Neon, conecta PostgreSQL y aplica las migraciones versionadas de `migrations/` al iniciar. La aplicación usa la URL agrupada (`DATABASE_URL`) para las consultas y la URL directa (`DATABASE_URL_UNPOOLED`) para las migraciones. Los archivos de entorno y la base SQLite están excluidos de Git.

Creá una cuenta (contraseña de 12 a 128 caracteres), luego creá un viaje e invitá a otras cuentas con el código que muestra el panel. La app no copia datos de SQLite a Neon automáticamente.

Para limpiar el entorno de demo, detené el servidor y borrá únicamente `tripsplitter.sqlite` y sus archivos `-shm` / `-wal`, si existen.

## HTTPS local

Generá un certificado autofirmado:

```powershell
.\scripts\generate-dev-cert.ps1
$env:TLS_CERT_PATH = ".\certs\localhost-cert.pem"
$env:TLS_KEY_PATH = ".\certs\localhost-key.pem"
npm start
```

El servidor negocia exclusivamente TLS 1.3 cuando se configuran ambos archivos. El navegador puede advertir que el certificado es autofirmado; esto es solo para desarrollo, no para producción.

## Pruebas

```powershell
npm test
```

`npm run build` verifica la sintaxis de los scripts del servidor y el frontend. Las pruebas usan SQLite en memoria y verifican registro/login, autorización por viaje, revocación de sesión, derivación del pagador desde el JWT, migración de viajes existentes, rate limiting, validaciones contables, escrituras concurrentes y fallback cuando la IA no está configurada.

## Configuración de producción

El servidor falla al iniciar en `NODE_ENV=production` si falta un secreto JWT de al menos 32 bytes. Para terminar TLS directamente en Node, configurá ambos archivos de certificado; en un hosting que termina HTTPS en un proxy confiable (por ejemplo Render), configurá `TRUST_PROXY=true` y no expongas el puerto de la app directamente a Internet. Guardá los valores en el gestor de secretos/entorno del hosting, nunca en el repositorio:

```powershell
$env:NODE_ENV = "production"
$env:HOST = "0.0.0.0"
$env:JWT_SECRET = "<secreto aleatorio de al menos 32 bytes>"
$env:DATABASE_URL = "<URL agrupada de Neon>"
$env:DATABASE_URL_UNPOOLED = "<URL directa de Neon para migraciones>"
$env:TRUST_PROXY = "true"
npm start
```

`.env.example` documenta los nombres de las variables; en desarrollo el servidor carga `.env.local` y `.env`, sin sobrescribir variables ya definidas en el entorno. En producción, el hosting debe mantener las variables secretas privadas y terminar HTTPS. El limitador actual es en memoria por proceso y no sustituye un control perimetral.

## IA opcional

Sin clave, la interfaz permite continuar manualmente y el endpoint devuelve un fallback explícito; no se simula una inferencia. Para habilitar el proveedor:

```powershell
$env:OPENAI_API_KEY = "tu-clave"
$env:OPENAI_MODEL = "gpt-4o-mini"
npm start
```

Las llamadas solo envían la descripción al proveedor al configurar la clave. Los logs omiten el texto y registran latencia y tokens únicamente cuando el proveedor devuelve su uso.

## Estado y alcance

- Backend Node.js con PostgreSQL administrado en producción/Neon o SQLite para desarrollo local; balances en centavos enteros y transacciones para gastos.
- Registro e inicio de sesión con contraseñas `scrypt`; JWT firmado HS256 con expiración de una hora y revocación al cerrar sesión.
- Los viajes requieren pertenencia validada por el backend. El pagador se obtiene de la membresía asociada a la cuenta autenticada; se ignora cualquier `payer_id` enviado por el cliente.
- Al crear un viaje, la cuenta activa se agrega automáticamente; el formulario solicita solo los demás integrantes. La vista «Mis viajes» permite volver al listado y abrir cualquier viaje de la cuenta.
- Solo quien creó un viaje puede eliminarlo. La acción pide confirmación y borra definitivamente integrantes, gastos y repartos; para viajes existentes se infiere el creador usando la primera membresía vinculada a una cuenta.
- Códigos de invitación aleatorios de 128 bits para asociar cuentas a integrantes de un viaje.
- TLS 1.3 obligatorio cuando se configura HTTPS; el modo HTTP solo puede exponerse a loopback.
- No procesa pagos ni transferencias reales. Las cotizaciones entre ARS, USD y EUR se ingresan manualmente.
- La aplicación puede desplegarse como servicio web en Render y usar PostgreSQL administrado en Neon; los servicios gratuitos pueden suspenderse tras períodos de inactividad.

# TripSplitter

Aplicación web para registrar gastos de viaje, consultar balances y proponer una liquidación entre integrantes.

## Requisitos

- Node.js 22.5 o superior.
- `npm install` para instalar la dependencia `jose` usada por JWT.

## Ejecutar en Windows

Desde PowerShell, en la carpeta `TripSplitter`:

```powershell
npm install
npm start
```

Abrí `http://127.0.0.1:4173`. El servidor HTTP sin TLS solo escucha en loopback. Creá una cuenta (contraseña de 12 a 128 caracteres), luego creá un viaje e invitá a otras cuentas con el código que muestra el panel. La base `tripsplitter.sqlite` se crea localmente y está excluida de Git; los viajes antiguos sin cuenta asociada no se muestran a usuarios autenticados.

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

Las pruebas usan SQLite en memoria y verifican registro/login, autorización por viaje, revocación de sesión, derivación del pagador desde el JWT, migración de viajes existentes, rate limiting, validaciones contables, escrituras concurrentes y fallback cuando la IA no está configurada.

## Configuración de producción

El servidor falla al iniciar en `NODE_ENV=production` si falta un secreto JWT de al menos 32 bytes o cualquiera de los archivos TLS. Configurá los valores en el gestor de secretos/entorno del hosting, nunca en el repositorio:

```powershell
$env:NODE_ENV = "production"
$env:HOST = "0.0.0.0"
$env:JWT_SECRET = "<secreto aleatorio de al menos 32 bytes>"
$env:TLS_CERT_PATH = "<ruta al certificado>"
$env:TLS_KEY_PATH = "<ruta a la clave privada>"
$env:DB_PATH = "<ruta persistente de la base>"
npm start
```

`.env.example` documenta los nombres de las variables, pero el servidor no carga archivos `.env` automáticamente. En producción aún se requiere reemplazar SQLite por PostgreSQL administrado y operar un proxy/hosting, backups, monitoreo y rate limiting distribuido. El limitador actual es en memoria por proceso y no sustituye un control perimetral.

## IA opcional

Sin clave, la interfaz permite continuar manualmente y el endpoint devuelve un fallback explícito; no se simula una inferencia. Para habilitar el proveedor:

```powershell
$env:OPENAI_API_KEY = "tu-clave"
$env:OPENAI_MODEL = "gpt-4o-mini"
npm start
```

Las llamadas solo envían la descripción al proveedor al configurar la clave. Los logs omiten el texto y registran latencia y tokens únicamente cuando el proveedor devuelve su uso.

## Estado y alcance

- Backend Node.js y persistencia SQLite; balances en centavos enteros y transacciones para gastos.
- Registro e inicio de sesión con contraseñas `scrypt`; JWT firmado HS256 con expiración de una hora y revocación al cerrar sesión.
- Los viajes requieren pertenencia validada por el backend. El pagador se obtiene de la membresía asociada a la cuenta autenticada; se ignora cualquier `payer_id` enviado por el cliente.
- Códigos de invitación aleatorios de 128 bits para asociar cuentas a integrantes de un viaje.
- TLS 1.3 obligatorio cuando se configura HTTPS; el modo HTTP solo puede exponerse a loopback.
- No procesa pagos ni transferencias reales. Las cotizaciones entre ARS, USD y EUR se ingresan manualmente.
- La aplicación todavía no está desplegada públicamente; la migración a PostgreSQL y el hosting quedan pendientes.

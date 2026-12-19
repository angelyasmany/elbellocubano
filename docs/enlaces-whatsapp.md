# Panel privado de enlaces WhatsApp

Primera versión: un único administrador principal entra con Google, registra marcas con
nombre, logo HTTPS, teléfono internacional y mensaje, copia enlaces y los activa o desactiva.
El editor con permisos se reserva para una ampliación posterior; esta versión no otorga
acceso a ninguna otra cuenta.

- Panel: `/admin/enlaces`.
- Enlace público: `/w/nombre-de-marca`, redirección HTTP 302 directa a WhatsApp.
- El nombre del enlace queda reservado al crearlo. Cambiar teléfono, mensaje o estado
  no cambia la URL. Desactivar permite reactivar después; no hay eliminación.
- Datos guardados en Firestore, no en el navegador ni en el disco temporal de Vercel.
- No se carga el logo antes de abrir WhatsApp: se usa como identificación dentro del panel.

## Activación

El código queda cerrado por defecto hasta completar la configuración. No hay cuenta
predeterminada, contraseña compartida ni registro público con permisos de administrador.

1. Elegir el proyecto Firebase propio. Registrar una aplicación web y habilitar
   Authentication → Google y Firestore en modo de producción. No activar facturación
   ni crear un proyecto nuevo de pago como parte de estos pasos.
2. Añadir el dominio del despliegue a Authentication → Settings → Authorized domains.
   Para probar con sesión real, autorizar el dominio concreto del Preview.
3. En Vercel, definir `FIREBASE_LINKS_CONFIG` con el objeto JSON público de la app web:
   `apiKey`, `authDomain` (dominio `*.firebaseapp.com`), `projectId` y `appId` opcional.
   No usar un JSON de cuenta de servicio ni incluir claves privadas. Configurar Preview
   con un proyecto Firebase separado del de producción.
4. Publicar las reglas de `firebase-reviews/firestore.rules` en ese proyecto. Si el proyecto
   ya tiene otras reglas, integrarlas y revisarlas antes de desplegar: un despliegue de reglas
   reemplaza el conjunto completo. Este archivo conserva las reglas de reseñas del repositorio.
   Con Firebase CLI: `firebase deploy --only firestore:rules --project PROYECTO`.
5. Registrar la cuenta Google del propietario en Authentication (también puede entrar
   primero en el panel y quedar sin permisos). Copiar su UID desde Authentication → Users.
6. En la consola Firestore, crear el documento `private_link_config/admin` con un solo
   campo de texto `uid` igual al UID del propietario. Solo la consola o un administrador
   del proyecto puede cambiarlo; los clientes no pueden nombrarse administradores.
7. Volver a desplegar tras configurar Vercel, entrar en el panel y probar creación,
   edición y activación con un número propio antes de compartir enlaces.

## Acceso y datos públicos

Las reglas exigen UID del propietario, correo verificado e inicio de sesión con Google
para listar, crear o editar. Visitantes solo pueden leer un enlace activo con nombre conocido;
no pueden listar marcas, leer enlaces inactivos, escribir ni borrar. Nombre, teléfono,
mensaje y logo de un enlace activo son datos públicos: no guardar información privada.
La configuración Firebase web es pública y no concede permisos. Las reglas son la barrera
de acceso real; ocultar la página o el botón no da seguridad.

El servidor consulta Firestore como visitante sin credenciales privilegiadas. Respeta las
mismas reglas. La redirección 302 no se almacena en caché, y los destinos se restringen a
`https://wa.me/` con un teléfono validado. Un fallo de almacenamiento devuelve 503;
enlace inactivo o inexistente devuelve 404. WhatsApp puede pedir iniciar sesión o tener
la aplicación instalada según el dispositivo.

## Pruebas

`npm test` valida configuración, métodos HTTP, destinos, mensajes, desactivación y fallos.
`npm run test:rules` ejecuta el emulador local contra un proyecto `demo-` sin recursos reales
y comprueba permisos, validación, revisión de edición y reserva de enlaces.

No publicar en producción hasta probar el inicio de sesión real, las reglas desplegadas y
la persistencia en el proyecto Firebase elegido. Las pruebas locales no confirman que el
servicio externo esté configurado.

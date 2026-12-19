# Recuperación del administrador 

El panel incorpora mostrar/ocultar contraseña y recuperación por correo o SMS.
La entrega de códigos permanece desactivada hasta conectar Twilio Verify. No hay
códigos de demostración, SMS simulados ni contraseñas alternativas.

## Activación

1. Conectar una cuenta Twilio y crear un servicio Verify exclusivo para este panel.
2. Habilitar SMS para el país del administrador y configurar los límites de gasto
   y Verify Fraud Guard. Confirmar con el propietario los costos antes de activar.
3. Para correo, conectar SendGrid al servicio Verify y verificar el remitente o
   dominio. Configurar la plantilla de verificación según la documentación.
4. Añadir como variables secretas en Vercel (Production):
   `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`.
5. Establecer `BELLO_RECOVERY_CHANNELS=email,sms`, o solo el canal realmente
   configurado, y volver a desplegar. No poner claves en GitHub o en el navegador.
6. El administrador entra en **Seguridad de mi cuenta**, confirma su contraseña
   actual y verifica cada contacto con el código que recibe. Ningún teléfono de
   las marcas se adopta como contacto de recuperación automáticamente.
7. Probar con el propietario ambos canales: entrega, confirmación, recuperación
   y acceso con la nueva contraseña. Las pruebas automáticas usan un proveedor
   de pruebas aislado y no demuestran que se haya entregado un mensaje real.

## Comportamiento

- Solo los contactos confirmados pueden recuperar la cuenta.
- Los códigos caducan a los 10 minutos y tienen como máximo cinco intentos.
- Hay límites persistentes por IP, destinatario y cuenta para evitar abuso.
- La respuesta de solicitud no revela si un correo o teléfono pertenece a la cuenta.
- Un código solo puede utilizarse una vez y para la operación que lo originó.
- Cambiar la contraseña revoca las sesiones y las solicitudes anteriores.
- Las modificaciones concurrentes se rechazan antes de sobrescribir datos.
- La recuperación no inicia sesión automáticamente ni devuelve contactos públicos.

## Paso posterior a producción

Main reutiliza el almacén privado y el namespace `enlaces-prueba/v1/` para conservar
la cuenta del administrador, contraseñas y marcas existentes. Ese nombre interno
se mantiene por compatibilidad; los enlaces públicos usan `elbellocubano.com/marca`.
La clave de sesiones de producción se configura por separado. No reutilizar un
enlace de configuración inicial que se haya publicado.

Fuentes oficiales:
- https://www.twilio.com/docs/verify/api/verification
- https://www.twilio.com/docs/verify/api/verification-check
- https://www.twilio.com/docs/verify/email

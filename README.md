# AROMA Y CARTERA

Sistema web administrativo estático para ventas de perfumes por encargo, préstamos, pagos, mora, gastos, dinero usable, deudas y reportes.

## Finanzas y cobros

- Las ventas se registran por encargo, sin controlar existencias; pueden cobrarse al contado o en 2/3 cuotas iguales cada 15 días, sin intereses.
- Los préstamos muestran su calendario de abonos. La mora se calcula al cobrar: 10% por quincena completa de atraso, solo para préstamos con intereses.
- En **Dinero usable** se configuran los saldos base de efectivo y tarjeta de débito/transferencia. Los movimientos posteriores de ventas, abonos, préstamos entregados, gastos y pagos de deudas ajustan esos saldos.
- **Deudas** permite registrar obligaciones y pagos desde efectivo, transferencia o ambos, y muestra el patrimonio y una proyección por fecha.
- Configura primero los saldos base actuales en **Dinero usable**. El sistema usa ese momento como inicio del seguimiento para no volver a sumar movimientos anteriores.

## Tecnología

- HTML5, CSS3 y JavaScript nativo
- Firebase Authentication
- Cloud Firestore
- Sin Node.js ni procesos de compilación
- Compatible con GitHub Pages y Firebase Hosting

## Configuración

La conexión está configurada en `js/firebase.js`.

Las reglas de seguridad están en `firestore.rules` y permiten a cada usuario acceder únicamente a:

- `users/{uid}`
- `users/{uid}/records/{recordId}`

## Firebase

Habilita **Authentication > Sign-in method > Correo electrónico/contraseña**.

El proyecto usa la colección automática:

```text
users/{uid}/records/{recordId}
```

Cada registro incluye un campo `type` para identificar ventas, préstamos, pagos, gastos y deudas.

## Publicación en Firebase Hosting

No necesitas instalar dependencias. Si tienes Firebase CLI:

```powershell
firebase login
firebase use --add
firebase deploy --only firestore:rules,hosting
```

`firebase.json` publica el directorio actual. Los módulos JavaScript se cargan desde Firebase por CDN.

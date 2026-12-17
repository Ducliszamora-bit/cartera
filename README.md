# AROMA Y CARTERA

Sistema web administrativo estático para perfumes, ventas, clientes, préstamos, pagos, mora, gastos y reportes.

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

Cada registro incluye un campo `type` para identificar perfumes, ventas, clientes, préstamos, pagos y gastos.

## Publicación en Firebase Hosting

No necesitas instalar dependencias. Si tienes Firebase CLI:

```powershell
firebase login
firebase use --add
firebase deploy --only firestore:rules,hosting
```

`firebase.json` publica el directorio actual. Los módulos JavaScript se cargan desde Firebase por CDN.

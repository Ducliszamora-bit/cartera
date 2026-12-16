# Aroma & Cartera

Aplicación web en español para llevar el control de ventas de perfumes a crédito y préstamos. Los registros se guardan en Cloud Firestore y cada usuario solo puede consultar su propia cartera.

## Reglas de cálculo

- **Perfumes:** ganancia estimada = precio de venta − costo de compra. Se registra proveedor, cliente, plazo y cualquier número de cuotas.
- **Préstamos:** se puede elegir interés normal (**ALTO**), calculado sobre el capital original, o saldo pendiente (**BAJO**), con cuotas fijas y una tasa quincenal equivalente a la mitad de la mensual. El interés por atraso se calcula diariamente desde el día siguiente al vencimiento: sobre el capital original para nivel alto y sobre el capital pendiente de esa cuota para nivel bajo, sin capitalizar intereses.
- Los préstamos creados antes de esta actualización conservan sus cuotas y saldos, se muestran como **ALTO** (su cálculo anterior era fijo) y no reciben la nueva mora diaria automáticamente.
- Las cuotas se distribuyen entre la fecha de inicio y el final del plazo; la última ajusta los centavos restantes.
- Un abono registrado después del vencimiento de su cuota se marca **Fuera de periodo**. Los abonos anticipados y los recibidos en la fecha acordada se identifican por separado.
- Los indicadores y registros se pueden filtrar por los últimos 7 días, 30 días, todo el tiempo o un rango personalizado de fecha y hora.

La aplicación conserva una caché local de Firestore en el navegador. Después de la primera carga, los registros disponibles en caché aparecen más rápido al volver a iniciar sesión y se sincronizan con el servidor en segundo plano. Si la primera conexión tarda más de 15 segundos, la aplicación avisa y permite reintentar sin quedarse cargando indefinidamente. La caché permanece en el perfil del navegador después de cerrar sesión; evita usar perfiles o dispositivos compartidos.

## Preparar Firebase

1. En [Firebase Console](https://console.firebase.google.com/), abre tu proyecto y, en **Configuración del proyecto → Tus apps**, registra una aplicación web (ícono `</>`). Copia sus valores de configuración.
2. En **Authentication → Sign-in method**, habilita **Correo electrónico/contraseña**.
3. En **Firestore Database**, crea la base de datos. Para empezar, selecciona el modo de producción.
4. Copia `.env.example` como `.env.local` y completa los valores de la aplicación web:

   ```powershell
   Copy-Item .env.example .env.local
   ```

   ```dotenv
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=tu-proyecto.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=tu-proyecto
   VITE_FIREBASE_APP_ID=...
   ```

   Esta configuración web no es una clave de cuenta de servicio. No pegues credenciales privadas ni archivos JSON de administrador en la aplicación.

5. Instala Node.js 24.12.0 o posterior si aún no está instalado. Luego, desde esta carpeta:

   ```powershell
   npm install
   npm run dev
   ```

6. Crea la cuenta desde **Crear cuenta** en la pantalla de inicio. Los datos se guardan por usuario en `users/{uid}/records`.

La interfaz está implementada en HTML y JavaScript nativo, con Vite para servir y publicar el sitio. No requiere React ni compilación de TypeScript. La lógica de autenticación, cartera, cuotas, pagos y sincronización local de Firestore usa el mismo proyecto y la misma estructura de datos existentes.

## Publicar en GitHub Pages

El repositorio incluye `.env.production` con la configuración web pública de Firebase. GitHub Actions usa
estos valores al compilar y despliega automáticamente `dist` en `main`.

También puedes configurar en **Settings → Secrets and variables → Actions** las variables
`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` y
`VITE_FIREBASE_APP_ID`. Los secretos tienen prioridad sobre las variables y ambos tienen prioridad
sobre `.env.production`.

## Publicar en Firebase Hosting

Instala Firebase CLI si no la tienes, inicia sesión y selecciona el proyecto:

```powershell
npm install -g firebase-tools
firebase login
firebase use --add
```

En `firebase use --add`, selecciona el proyecto de Firebase y guarda el alias predeterminado. Después publica las reglas de acceso y el sitio:

```powershell
firebase deploy --only firestore:rules,hosting
```

La configuración de Hosting y las reglas de Firestore ya están en `firebase.json` y `firestore.rules`. Las reglas restringen todas las lecturas y escrituras a la sesión autenticada que corresponde al UID de cada registro.

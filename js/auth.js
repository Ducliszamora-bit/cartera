import { auth } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

const app = document.querySelector("#app");

const authMessages = {
  "auth/email-already-in-use": "Ya existe una cuenta con este correo.",
  "auth/invalid-email": "Introduce un correo electrónico válido.",
  "auth/invalid-credential": "Correo o contraseña incorrectos.",
  "auth/operation-not-allowed": "El acceso por correo no está habilitado en Firebase.",
  "auth/too-many-requests": "Demasiados intentos. Espera un momento.",
  "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
  "auth/network-request-failed": "No fue posible conectar con Firebase. Revisa tu red.",
};

function messageFor(error) {
  return authMessages[error.code] || "No fue posible completar la operación.";
}

function showMessage(element, text, type = "") {
  element.textContent = text;
  element.className = `auth-message ${type}`.trim();
}

function renderLogin() {
  app.innerHTML = `
    <main class="auth-screen">
      <section class="auth-brand">
        <div class="auth-brand__mark" aria-hidden="true">AC</div>
        <h1>AROMA<br>Y CARTERA</h1>
        <p>Control profesional de perfumes, ventas, préstamos, pagos y finanzas.</p>
      </section>

      <section class="auth-panel">
        <div class="auth-card">
          <h2>Acceso al sistema</h2>
          <p>Ingresa con tu cuenta de administrador.</p>

          <form id="auth-form" class="auth-form">
            <div class="field">
              <label for="display-name">Nombre</label>
              <input id="display-name" name="displayName" type="text" autocomplete="name" placeholder="Solo para crear cuenta" />
            </div>

            <div class="field">
              <label for="email">Correo electrónico</label>
              <input id="email" name="email" type="email" autocomplete="email" required />
            </div>

            <div class="field">
              <label for="password">Contraseña</label>
              <input id="password" name="password" type="password" autocomplete="current-password" minlength="6" required />
            </div>

            <div class="auth-actions">
              <button id="login-button" class="button button-primary" type="submit">Iniciar sesión</button>
              <button id="register-button" class="button button-secondary" type="button">Crear cuenta</button>
            </div>
          </form>

          <button id="reset-button" class="button button-secondary" type="button" style="width: 100%; margin-top: 12px;">Recuperar contraseña</button>
          <p id="auth-message" class="auth-message">Los datos se protegen con tu cuenta de Firebase.</p>
        </div>
      </section>
    </main>
  `;

  const form = document.querySelector("#auth-form");
  const loginButton = document.querySelector("#login-button");
  const registerButton = document.querySelector("#register-button");
  const resetButton = document.querySelector("#reset-button");
  const message = document.querySelector("#auth-message");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    loginButton.disabled = true;

    try {
      await signInWithEmailAndPassword(auth, email, password);
      showMessage(message, "Inicio de sesión correcto.", "success");
    } catch (error) {
      showMessage(message, messageFor(error), "error");
    } finally {
      loginButton.disabled = false;
    }
  });

  registerButton.addEventListener("click", async () => {
    const displayName = form.displayName.value.trim();
    const email = form.email.value.trim();
    const password = form.password.value;

    if (!displayName) {
      showMessage(message, "Escribe tu nombre para crear la cuenta.", "error");
      form.displayName.focus();
      return;
    }

    registerButton.disabled = true;

    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName });
      showMessage(message, "Cuenta creada correctamente.", "success");
    } catch (error) {
      showMessage(message, messageFor(error), "error");
    } finally {
      registerButton.disabled = false;
    }
  });

  resetButton.addEventListener("click", async () => {
    const email = form.email.value.trim();

    if (!email) {
      showMessage(message, "Escribe tu correo antes de solicitar el enlace.", "error");
      form.email.focus();
      return;
    }

    resetButton.disabled = true;

    try {
      await sendPasswordResetEmail(auth, email);
      showMessage(message, "Se envió un enlace de recuperación al correo.", "success");
    } catch (error) {
      showMessage(message, messageFor(error), "error");
    } finally {
      resetButton.disabled = false;
    }
  });
}

function renderSession(user) {
  import("./dashboard.js")
    .then(({ renderDashboard }) => renderDashboard(app, user))
    .catch(() => {
      app.innerHTML = `
        <main class="session-screen">
          <section class="session-card">
            <h1>Error al cargar el dashboard</h1>
            <button id="logout-button" class="button button-danger" type="button">Cerrar sesión</button>
          </section>
        </main>
      `;
      document.querySelector("#logout-button").addEventListener("click", () => signOut(auth));
    });
}

onAuthStateChanged(auth, (user) => {
  if (user) {
    renderSession(user);
  } else {
    renderLogin();
  }
});

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyBfGRKwx4lMHolI2GjL7CRziYXlvZavYRI",
  authDomain: "aroma-y-cartera.firebaseapp.com",
  projectId: "aroma-y-cartera",
  appId: "1:243685795826:web:811000f8fb0c5586e86d6b",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

let db;

try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
} catch {
  db = getFirestore(app);
}

export { db };

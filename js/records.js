import { db } from "./firebase.js";
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  deleteDoc,
  runTransaction,
  query,
  orderBy,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export function recordsCollection(userId) {
  return collection(db, "users", userId, "records");
}

export function recordDocument(userId, recordId) {
  return doc(db, "users", userId, "records", recordId);
}

export function subscribeRecords(userId, callback, onError) {
  const recordsQuery = query(recordsCollection(userId), orderBy("createdAt", "desc"));
  return onSnapshot(
    recordsQuery,
    (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    onError,
  );
}

export async function createRecord(userId, data) {
  return addDoc(recordsCollection(userId), {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateRecord(userId, recordId, data) {
  return updateDoc(recordDocument(userId, recordId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
}

export async function removeRecord(userId, recordId) {
  return deleteDoc(recordDocument(userId, recordId));
}

export { runTransaction };

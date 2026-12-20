import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCZM8jkAOWeeUcPVPgI9nFnrYCRGTdXJ-A",
  authDomain: "smart-move-686be.firebaseapp.com",
  projectId: "smart-move-686be",
  storageBucket: "smart-move-686be.firebasestorage.app",
  messagingSenderId: "104119346155",
  appId: "1:104119346155:web:dcc92db1ebae6a12ee6fae"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
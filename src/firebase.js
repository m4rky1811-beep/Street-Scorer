import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { Capacitor } from "@capacitor/core";
import { getFirestore } from "firebase/firestore";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

// Firebase App Configuration provided by the user
const firebaseConfig = {
    apiKey: "AIzaSyDSIbbu96a06dNJwoJ9bNw2MT1xgC2Bx-8",
    authDomain: "street-scorer.firebaseapp.com",
    projectId: "street-scorer",
    storageBucket: "street-scorer.firebasestorage.app",
    messagingSenderId: "590251139594",
    appId: "1:590251139594:web:f7d5d60ff90a6f2d97f5f3",
    measurementId: "G-M2QPHVPKTQ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Web App Check (browser only; skipped on native Capacitor Android) before services are used
const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY;
if (typeof window !== "undefined" && !Capacitor.isNativePlatform() && appCheckSiteKey) {
    try {
        if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN) {
            self.FIREBASE_APPCHECK_DEBUG_TOKEN =
                import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN === "true"
                    ? true
                    : import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN;
        }
        initializeAppCheck(app, {
            provider: new ReCaptchaV3Provider(appCheckSiteKey),
            isTokenAutoRefreshEnabled: true
        });
    } catch (error) {
        console.warn("[AppCheck] Web initialization skipped:", error?.message || error);
    }
}

// Initialize Services
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const functions = getFunctions(app);
export const googleProvider = new GoogleAuthProvider();

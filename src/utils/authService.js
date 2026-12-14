import { auth, googleProvider } from '../firebase';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { GoogleAuthProvider, signInWithCredential, signInWithPopup, signOut, onAuthStateChanged, RecaptchaVerifier, signInWithPhoneNumber, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile } from 'firebase/auth';
import { db } from '../firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';

export const saveSignupDetails = async (user, details = {}) => {
    const mobileNumber = String(details.mobileNumber || '').replace(/\D/g, '').slice(-10);
    if (details.mobileNumber && mobileNumber.length !== 10) throw new Error('Enter a valid 10-digit mobile number.');
    const profile = {
        uid: user.uid,
        fullName: details.fullName || user.displayName || '',
        dob: details.dob || null,
        mobileNumber: mobileNumber || null,
        city: details.city?.trim() || null,
        playerType: details.playerType || null,
        battingStyle: details.battingStyle || null,
        bowlingStyle: details.bowlingStyle || null,
        jerseyNumber: details.jerseyNumber ? parseInt(details.jerseyNumber, 10) : null,
        profileCompleted: false,
        profileSetupDismissed: false,
        updatedAt: serverTimestamp()
    };
    await setDoc(doc(db, 'users', user.uid), profile, { merge: true });
    return profile;
};

let googleSignInPromise = null;

/**
 * Signs in the user using Google Provider.
 * Uses native Google Sign-In on Capacitor Android/iOS and signInWithPopup on web/localhost.
 * @returns {Promise<User>}
 */
export const signInWithGoogle = async () => {
    if (googleSignInPromise) {
        return googleSignInPromise;
    }

    googleSignInPromise = (async () => {
        try {
            if (!Capacitor.isNativePlatform()) {
                const result = await signInWithPopup(auth, googleProvider);
                return result.user;
            }

            const nativeResult = await FirebaseAuthentication.signInWithGoogle({
                skipNativeAuth: true
            });
            const idToken = nativeResult?.credential?.idToken;
            if (!idToken) {
                const missingTokenError = new Error('Google Sign-In did not return an ID token.');
                missingTokenError.code = 'auth/missing-id-token';
                throw missingTokenError;
            }

            const credential = GoogleAuthProvider.credential(idToken);
            const userCredential = await signInWithCredential(auth, credential);
            return userCredential.user;
        } catch (error) {
            console.error("Auth: Google Sign-In Error", error);
            throw error;
        } finally {
            googleSignInPromise = null;
        }
    })();

    return googleSignInPromise;
};

export const signInWithEmail = async (email, password) => {
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
};

export const createEmailAccount = async (email, password, displayName, details = {}) => {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName) await updateProfile(result.user, { displayName });
    await saveSignupDetails(result.user, { ...details, fullName: displayName });
    return result.user;
};

export const sendPasswordReset = async (email) => sendPasswordResetEmail(auth, email);

export const requestPhoneCode = async (phoneNumber, containerId) => {
    const verifier = new RecaptchaVerifier(auth, containerId, { size: 'invisible' });
    try {
        const confirmation = await signInWithPhoneNumber(auth, phoneNumber, verifier);
        verifier.clear();
        return confirmation;
    } catch (error) {
        verifier.clear();
        throw error;
    }
};

export const confirmPhoneCode = async (confirmation, code) => {
    const result = await confirmation.confirm(code);
    return result.user;
};

/**
 * Signs out the current user.
 */
export const logOut = async () => {
    try {
        await signOut(auth);
        if (Capacitor.isNativePlatform()) {
            await FirebaseAuthentication.signOut().catch(() => { });
        }
    } catch (error) {
        console.error("Auth: Logout Error", error);
        throw error;
    }
};

/**
 * Listens for authentication state changes.
 * @param {Function} callback - Function called with (user)
 */
export const subscribeToAuthChanges = (callback) => {
    return onAuthStateChanged(auth, callback);
};

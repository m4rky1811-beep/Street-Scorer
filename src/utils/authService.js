import { auth, googleProvider } from '../firebase';
import { signInWithPopup, signOut, onAuthStateChanged, RecaptchaVerifier, signInWithPhoneNumber, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile } from 'firebase/auth';

/**
 * Signs in the user using Google Provider.
 * @returns {Promise<User>}
 */
export const signInWithGoogle = async () => {
    try {
        const result = await signInWithPopup(auth, googleProvider);
        return result.user;
    } catch (error) {
        console.error("Auth: Google Sign-In Error", error);
        throw error;
    }
};

export const signInWithEmail = async (email, password) => {
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
};

export const createEmailAccount = async (email, password, displayName) => {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName) await updateProfile(result.user, { displayName });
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

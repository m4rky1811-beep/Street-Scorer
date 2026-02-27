import { auth, googleProvider } from '../firebase';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';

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

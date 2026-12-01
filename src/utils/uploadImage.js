import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebase';

/**
 * Uploads an image file to Firebase Storage and returns the download URL.
 * @param {File} file - The image file to upload
 * @param {string} path - The folder path in storage (e.g., 'avatars', 'teamLogos')
 * @returns {Promise<string>} - The download URL of the uploaded image
 */
export const uploadImage = async (file, path) => {
    if (!file) throw new Error("No file provided");

    // Create a unique filename based on timestamp
    const timestamp = Date.now();
    const extension = file.name.split('.').pop() || 'jpg';
    const filename = `${timestamp}_${Math.random().toString(36).substring(7)}.${extension}`;
    const storageRef = ref(storage, `${path}/${filename}`);

    try {
        const snapshot = await uploadBytes(storageRef, file);
        const downloadURL = await getDownloadURL(snapshot.ref);
        return downloadURL;
    } catch (error) {
        console.error("Error uploading image to Firebase Storage:", error);
        throw error;
    }
};

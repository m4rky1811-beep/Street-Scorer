import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebase';

/**
 * Resizes and compresses an image file to JPEG using browser-native APIs.
 * Falls back to the original file if processing fails or does not reduce size.
 * @param {File} file
 * @param {{ maxSize?: number, quality?: number }} options
 * @returns {Promise<File>}
 */
const compressImage = async (file, { maxSize = 512, quality = 0.82 } = {}) => {
    if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
        return file;
    }

    let bitmap = null;
    try {
        bitmap = await createImageBitmap(file);
        const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
        const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
        const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) return file;

        ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

        const blob = await new Promise((resolve) => {
            canvas.toBlob(resolve, 'image/jpeg', quality);
        });

        if (!blob) return file;
        if (scale === 1 && blob.size >= file.size) return file;

        const baseName = (file.name || 'image').replace(/\.[^/.]+$/, '');
        return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    } catch (error) {
        console.warn("Image compression failed, falling back to original file:", error);
        return file;
    } finally {
        if (bitmap && typeof bitmap.close === 'function') {
            bitmap.close();
        }
    }
};

/**
 * Uploads an image file to Firebase Storage and returns the download URL.
 * @param {File} file - The image file to upload
 * @param {string} path - The folder path in storage (e.g., 'avatars', 'teamLogos')
 * @param {{ maxSize?: number, quality?: number }} [options] - Optional compression settings
 * @returns {Promise<string>} - The download URL of the uploaded image
 */
export const uploadImage = async (file, path, options = {}) => {
    if (!file) throw new Error("No file provided");

    const fileToUpload = options.maxSize ? await compressImage(file, options) : file;

    // Create a unique filename based on timestamp
    const timestamp = Date.now();
    const extension = fileToUpload.type === 'image/jpeg'
        ? 'jpg'
        : (fileToUpload.name?.split('.').pop() || 'jpg');
    const filename = `${timestamp}_${Math.random().toString(36).substring(7)}.${extension}`;
    const storageRef = ref(storage, `${path}/${filename}`);
    const metadata = fileToUpload.type ? { contentType: fileToUpload.type } : undefined;

    try {
        const snapshot = await uploadBytes(storageRef, fileToUpload, metadata);
        const downloadURL = await getDownloadURL(snapshot.ref);
        return downloadURL;
    } catch (error) {
        console.error("Error uploading image to Firebase Storage:", error);
        throw error;
    }
};

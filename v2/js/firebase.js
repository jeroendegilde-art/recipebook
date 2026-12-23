// Thin layer around Firebase. The rest of the app only knows `backend`.
// Same project, same SDK version and same paths as v1, so both versions
// work on the same recipes.
//
// Firestore keeps its own copy on the device (IndexedDB). A change made offline
// is still sent after you closed and reopened the app.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import {
    initializeFirestore, persistentLocalCache, persistentMultipleTabManager, waitForPendingWrites, terminate, clearIndexedDbPersistence,
    collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, deleteField,
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import {
    getAuth, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';

const firebaseConfig = {
    apiKey: 'AIzaSyA2MxTgLgzze1G-ukr9HG5WzmsOa76OK_g',
    authDomain: 'recipebook-323a6.firebaseapp.com',
    projectId: 'recipebook-323a6',
    storageBucket: 'recipebook-323a6.firebasestorage.app',
    messagingSenderId: '682711644168',
    appId: '1:682711644168:web:928464fbaa052ddb02b9bd',
};

const app = initializeApp(firebaseConfig);
// v3 uses the same database on this device, so both need the multiple tab manager.
// When the browser has no IndexedDB (private window), the SDK falls back to memory.
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const auth = getAuth(app);

// Also report when only the origin of the data moves from cache to server.
// Without this, "the server has the same" would never reach the store.
const LIVE = { includeMetadataChanges: true };

// The order of fields says nothing, so sort them before comparing.
const fingerprint = data => JSON.stringify(data, (key, value) => (
    value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
        : value));

export const backend = {
    /** cb receives { uid, displayName, email, photoURL } or null. */
    onAuth(cb) {
        return onAuthStateChanged(auth, user => cb(user ? {
            uid: user.uid,
            displayName: user.displayName || '',
            email: user.email || '',
            photoURL: user.photoURL || '',
        } : null));
    },

    signIn() {
        return signInWithPopup(auth, new GoogleAuthProvider());
    },

    /**
     * Sign out and remove Firestore's copy from this device: it also holds the API
     * key. When changes still wait to be sent the copy stays, or they would be lost.
     */
    async signOut() {
        const sent = await Promise.race([
            waitForPendingWrites(db).then(() => true, () => false),
            new Promise(resolve => setTimeout(() => resolve(false), 5000)),
        ]);
        await signOut(auth);
        if (!sent) return;
        try { await terminate(db); await clearIndexedDbPersistence(db); } catch { /* open in another tab: the copy stays */ }
        location.reload(); // a terminated database cannot be used again
    },

    /**
     * Watch a collection. cb receives an array of documents (plain objects) and
     * { fromCache, changed }. `changed` is false when only the sync status moved.
     */
    watchCollection(path, cb, onError) {
        let first = true;
        return onSnapshot(collection(db, ...path), LIVE, snapshot => {
            const docs = [];
            snapshot.forEach(d => docs.push({ ...d.data(), id: d.data().id || d.id }));
            const changed = first || snapshot.docChanges().length > 0;
            first = false;
            cb(docs, { fromCache: snapshot.metadata.fromCache, changed });
        }, onError);
    },

    /** Watch a single document. cb receives the object or null, and { fromCache, changed } as above. */
    watchDoc(path, cb, onError) {
        let previous;
        return onSnapshot(doc(db, ...path), LIVE, snapshot => {
            const data = snapshot.exists() ? snapshot.data() : null;
            const current = fingerprint(data);
            const changed = current !== previous;
            previous = current;
            cb(data, { fromCache: snapshot.metadata.fromCache, changed });
        }, onError);
    },

    /** Write a document. With merge only the given fields are changed. */
    set(path, data, { merge = false } = {}) {
        return setDoc(doc(db, ...path), data, merge ? { merge: true } : undefined);
    },

    /** Change fields of a document that exists. Never brings back a deleted one. */
    async update(path, data) {
        try { await updateDoc(doc(db, ...path), data); } catch (error) {
            // Deleted on another device in the meantime. Nothing left to change.
            if (error?.code !== 'not-found') throw error;
        }
    },

    remove(path) {
        return deleteDoc(doc(db, ...path));
    },

    /** Value that removes a field when written with merge. */
    removeField() {
        return deleteField();
    },
};

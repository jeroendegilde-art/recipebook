// Thin layer around Firebase. The rest of the app only knows `backend`.
// Same project, same SDK version and same paths as v1 and v2, so all versions
// work on the same recipes.
//
// Different from v2: Firestore keeps its own copy on the device. That makes
// the app readable without a connection, and a change made offline is still
// sent after you closed and reopened the app.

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
// When the browser has no IndexedDB (private window), the SDK falls back to memory.
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const auth = getAuth(app);
const LIVE = { includeMetadataChanges: true };
const meta = snapshot => ({ fromCache: snapshot.metadata.fromCache, pending: snapshot.metadata.hasPendingWrites });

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

    /** Sign out and take the copy off this device, unless changes still wait to be sent. */
    async signOut() {
        const sent = await Promise.race([
            waitForPendingWrites(db).then(() => true, () => false),
            new Promise(resolve => setTimeout(() => resolve(false), 5000)),
        ]);
        await signOut(auth);
        if (!sent) return;
        try { await terminate(db); await clearIndexedDbPersistence(db); } catch { /* open in another tab: the copy stays */ }
        location.reload();
    },

    /**
     * Watch a collection. cb receives (docs, { fromCache, pending, changed }).
     * `changed` is false when only the sync status moved.
     */
    watchCollection(path, cb, onError) {
        let first = true;
        return onSnapshot(collection(db, ...path), LIVE, snapshot => {
            const docs = [];
            snapshot.forEach(d => docs.push({ ...d.data(), id: d.data().id || d.id }));
            cb(docs, { ...meta(snapshot), changed: first || snapshot.docChanges().length > 0 });
            first = false;
        }, onError);
    },

    /** Watch a single document. cb receives (object or null, { fromCache, pending }). */
    watchDoc(path, cb, onError) {
        return onSnapshot(doc(db, ...path), snapshot => {
            cb(snapshot.exists() ? snapshot.data() : null, meta(snapshot));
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

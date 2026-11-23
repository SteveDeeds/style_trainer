import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getFirestore, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';

const app = initializeApp({
  apiKey: 'AIzaSyBIXIrIXepzOWAJvXgLUi5ohlF2Qdi3aqc',
  authDomain: 'style-trainer-45bc0.firebaseapp.com',
  projectId: 'style-trainer-45bc0',
  appId: '1:338750925549:web:e531f7df1b806a0688bae4',
});
const auth = getAuth(app);
const database = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });
auth.useDeviceLanguage();

const payloadOf = snapshot => {
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (data.schemaVersion !== 1 || typeof data.payload !== 'string') throw new Error('Unsupported cloud save format.');
  return data.payload;
};

export const observeAccount = (onChange, onError) => onAuthStateChanged(auth, onChange, onError);
export const signIn = () => signInWithPopup(auth, provider);
export const logOut = () => signOut(auth);
export function createProgressBackend(database) {
  const reference = uid => doc(database, 'users', uid, 'progress', 'mastery');
  return {
    watch(uid, onChange, onError) {
      return onSnapshot(reference(uid), { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
        try { onChange(payloadOf(snapshot)); }
        catch (error) { onError(error); }
      }, onError);
    },
    merge(uid, combine) {
      return runTransaction(database, async transaction => {
        const ref = reference(uid);
        const snapshot = await transaction.get(ref);
        const previous = payloadOf(snapshot);
        const payload = combine(previous);
        if (payload !== previous) transaction.set(ref, {
          schemaVersion: 1, payload, updatedAt: serverTimestamp(),
        });
        return payload;
      });
    },
  };
}

export const progressBackend = createProgressBackend(database);

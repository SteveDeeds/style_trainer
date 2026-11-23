import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, serverTimestamp, setDoc, terminate } from 'firebase/firestore';
import { createProgressBackend } from '../src/firebase-progress.js';
import { initialMasteryState, recordLoopToMastery } from '../src/mastery.js';
import { mergeProgress, parseProgress, progressPayload } from '../src/progress-sync.js';

test('Firestore rules isolate owners and reject malformed writes', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async t => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const projectId = process.env.GCLOUD_PROJECT;
  assert.ok(projectId?.startsWith('demo-'), 'Rules tests must use a demo project, never production.');
  const clients = ['alice', 'bob', null, 'alice'].map((uid, index) => {
    const app = initializeApp({ projectId, apiKey: 'demo-key' }, `rules-test-${index}`);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid } } : {});
    return { app, db };
  });
  const [alice, bob, guest, otherDevice] = clients.map(client => client.db);
  const target = database => doc(database, 'users', 'alice', 'progress', 'mastery');
  const valid = () => ({ schemaVersion: 1, payload: '{"version":2}', updatedAt: serverTimestamp() });
  const denied = promise => assert.rejects(promise, error => error.code === 'permission-denied');
  try {
    await t.test('owner can create, read and update progress', async () => {
      await setDoc(target(alice), valid());
      assert.equal((await getDoc(target(alice))).data().schemaVersion, 1);
      await setDoc(target(alice), { ...valid(), payload: '{"version":2,"styles":{}}' });
      assert.equal((await getDoc(target(alice))).data().payload, '{"version":2,"styles":{}}');
    });
    await t.test('another user and a signed-out client cannot read or write the owner save', async () => {
      await denied(getDoc(target(bob)));
      await denied(setDoc(target(bob), valid()));
      await denied(deleteDoc(target(bob)));
      await denied(getDoc(target(guest)));
      await denied(setDoc(target(guest), valid()));
    });
    await t.test('wrong schema, missing server timestamp, oversized data and extra fields are rejected', async () => {
      await denied(setDoc(target(alice), { ...valid(), schemaVersion: 2 }));
      await denied(setDoc(target(alice), { ...valid(), payload: {} }));
      await denied(setDoc(target(alice), { ...valid(), updatedAt: new Date(0) }));
      await denied(setDoc(target(alice), { ...valid(), payload: 'x'.repeat(750001) }));
      await denied(setDoc(target(alice), { ...valid(), admin: true }));
      await denied(setDoc(doc(alice, 'users', 'alice'), { public: true }));
    });
    await t.test('real concurrent Firebase transactions merge both devices and the server listener reads the save', async () => {
      const a = initialMasteryState(), b = initialMasteryState();
      recordLoopToMastery(a, { styleName: 'Test', score: 100, level: 2, counterId: 'device-a' });
      recordLoopToMastery(b, { styleName: 'Test', score: 100, level: 4, counterId: 'device-b' });
      const first = createProgressBackend(alice), second = createProgressBackend(otherDevice);
      await Promise.all([
        first.merge('alice', remote => progressPayload(mergeProgress(a, parseProgress(remote)))),
        second.merge('alice', remote => progressPayload(mergeProgress(b, parseProgress(remote)))),
      ]);
      let unsubscribe;
      const payload = await new Promise((resolve, reject) => {
        unsubscribe = first.watch('alice', resolve, reject);
      });
      unsubscribe();
      const saved = parseProgress(payload);
      assert.equal(saved.stats.total100Loops, 2);
      assert.equal(saved.styles.Test.highestLevel, 4);
      const previous = (await getDoc(target(alice))).data().updatedAt;
      await first.merge('alice', remote => progressPayload(mergeProgress(a, parseProgress(remote))));
      assert.ok(previous.isEqual((await getDoc(target(alice))).data().updatedAt), 'idempotent retries do not write');
    });
    await t.test('owner can delete their own save', async () => {
      await deleteDoc(target(alice));
      assert.equal((await getDoc(target(alice))).exists(), false);
    });
  } finally {
    await Promise.all(clients.map(async ({ app, db }) => {
      await terminate(db);
      await deleteApp(app);
    }));
  }
});

import { readFileSync } from 'node:fs';
import { test, before, after, beforeEach } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

let env;
const token = { email: 'owner@example.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const payload = (extra = {}) => ({ name: 'Mi marca', phone: '51999999999', message: 'Hola', logo: '', active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), revision: 1, ...extra });
const context = (uid, claims = token) => env.authenticatedContext(uid, claims).firestore();
const link = db => doc(db, 'whatsapp_links', 'mi-marca');
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-whatsapp-links', firestore: { rules: readFileSync('firebase-reviews/firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'private_link_config', 'admin'), { uid: 'owner' });
    await setDoc(link(db), payload());
  });
});
test('only owner can create, list and update links', async () => {
  const owner = context('owner');
  await assertSucceeds(getDocs(collection(owner, 'whatsapp_links')));
  await assertSucceeds(setDoc(doc(owner, 'whatsapp_links', 'otra-marca'), payload()));
  await assertSucceeds(updateDoc(link(owner), { phone: '5355555555', revision: 2, updatedAt: serverTimestamp() }));
  for (const db of [context('stranger'), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDocs(collection(db, 'whatsapp_links')));
    await assertFails(setDoc(doc(db, 'whatsapp_links', 'nueva-marca'), payload()));
    await assertFails(updateDoc(link(db), { active: false, revision: 3, updatedAt: serverTimestamp() }));
  }
});
test('visitors can resolve a known active link but cannot enumerate brands', async () => {
  const visitor = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(link(visitor)));
  await assertFails(getDocs(collection(visitor, 'whatsapp_links')));
  await assertFails(getDoc(doc(visitor, 'private_link_config', 'admin')));
});
test('inactive links are private and only the owner can reactivate them', async () => {
  const owner = context('owner');
  await assertSucceeds(updateDoc(link(owner), { active: false, updatedAt: serverTimestamp(), revision: 2 }));
  await assertFails(getDoc(link(env.unauthenticatedContext().firestore())));
  await assertFails(getDoc(link(context('stranger'))));
  await assertSucceeds(getDoc(link(owner)));
  await assertSucceeds(updateDoc(link(owner), { active: true, updatedAt: serverTimestamp(), revision: 3 }));
  await assertSucceeds(getDoc(link(env.unauthenticatedContext().firestore())));
});
test('users cannot appoint themselves administrator or change the owner', async () => {
  for (const uid of ['owner', 'stranger']) {
    const db = context(uid);
    await assertFails(setDoc(doc(db, 'private_link_config', 'admin'), { uid }));
    await assertFails(setDoc(doc(db, 'private_link_config', 'another'), { uid }));
  }
});
test('unverified owner and non-Google owner cannot administer', async () => {
  for (const claims of [{ ...token, email_verified: false }, { ...token, firebase: { sign_in_provider: 'password' } }]) {
    const db = context('owner', claims);
    await assertFails(getDocs(collection(db, 'whatsapp_links')));
    await assertFails(setDoc(doc(db, 'whatsapp_links', 'nueva-marca'), payload()));
  }
});
test('validation rejects malformed numbers, logos, fields, timestamps and slugs', async () => {
  const owner = context('owner');
  for (const extra of [
    { phone: '+51999999999' }, { phone: '0123456789' }, { phone: 'https://evil.org' },
    { logo: 'javascript:alert(1)' }, { logo: 'http://example.org/logo.png' },
    { logo: 'https://example.org/contains space' }, { active: 'true' },
    { name: '' }, { name: 'x'.repeat(81) }, { message: 'x'.repeat(1001) },
    { privateField: 'must-not-be-public' }, { revision: 2 }, { createdAt: Timestamp.fromMillis(0) }
  ]) await assertFails(setDoc(doc(owner, 'whatsapp_links', 'otra-marca'), payload(extra)));
  for (const slug of ['ab', 'Upper-case', 'a'.repeat(61), '-invalid']) {
    await assertFails(setDoc(doc(owner, 'whatsapp_links', slug), payload()));
  }
});
test('creation time, revision and permanent URL reservation are enforced', async () => {
  const owner = context('owner');
  await assertFails(updateDoc(link(owner), { createdAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp(), revision: 2 }));
  await assertFails(updateDoc(link(owner), { phone: '5355555555', updatedAt: serverTimestamp(), revision: 1 }));
  await assertFails(deleteDoc(link(owner)));
});
test('missing admin registration denies all management access', async () => {
  await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'private_link_config', 'admin')));
  await assertFails(getDocs(collection(context('owner'), 'whatsapp_links')));
  await assertFails(setDoc(doc(context('owner'), 'whatsapp_links', 'nueva-marca'), payload()));
});
test('existing review permissions remain intact', async () => {
  const user = context('reviewer', { ...token, name: 'Usuario' });
  await assertSucceeds(setDoc(doc(user, 'remittance_review_submissions', 'reviewer'), {
    rating: 5, comment: 'Excelente servicio', displayName: 'Anónimo', createdAt: serverTimestamp(), status: 'pending'
  }));
  await assertFails(getDocs(collection(user, 'remittance_review_submissions')));
  await assertFails(setDoc(doc(user, 'remittance_reviews_public', 'test'), { rating: 5 }));
});

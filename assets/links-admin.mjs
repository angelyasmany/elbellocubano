const $ = id => document.getElementById(id);
let auth, db, sdk, editing = null, records = [], busy = false, authorized = false;
const publicUrl = slug => `${location.origin}/w/${slug}`;
$('link-prefix').textContent = `${location.host}/w/`;
const notice = (text, error = false) => { $('notice').textContent = text; $('notice').dataset.error = String(error); };
function lock(value) {
  busy = value;
  document.querySelectorAll('#workspace button, #workspace input, #workspace textarea').forEach(node => { node.disabled = value; });
}
function resetForm() {
  editing = null;
  $('brand-form').reset();
  $('slug').readOnly = false;
  $('form-title').textContent = 'Nueva marca';
  $('save').textContent = 'Guardar marca';
  $('cancel').hidden = true;
}
function explain(error) {
  if (error?.message?.startsWith('form:')) return error.message.slice(5);
  if (error?.code === 'permission-denied') return 'La cuenta no tiene permiso o la sesión cambió. Vuelve a entrar con tu cuenta autorizada.';
  if (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request') return 'El acceso se canceló. Puedes intentarlo de nuevo.';
  if (error?.code === 'auth/popup-blocked') return 'Permite la ventana de acceso de Google en tu navegador e inténtalo de nuevo.';
  if (error?.code === 'auth/unauthorized-domain') return 'Esta dirección web todavía no está habilitada para el acceso. Falta completar la configuración.';
  return 'No se pudo completar la operación. Comprueba la conexión y vuelve a intentarlo.';
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function edit(record) {
  if (busy) return;
  editing = record;
  for (const field of ['name', 'slug', 'phone', 'message', 'logo']) $(field).value = record[field];
  $('active').checked = record.active;
  $('slug').readOnly = true;
  $('form-title').textContent = 'Editar marca';
  $('save').textContent = 'Guardar cambios';
  $('cancel').hidden = false;
  $('name').focus();
}
async function write(record, data, create = false) {
  const ref = sdk.doc(db, 'whatsapp_links', record.slug);
  await sdk.runTransaction(db, async transaction => {
    const existing = await transaction.get(ref);
    if (create && existing.exists()) throw new Error('form:Ese nombre de enlace ya existe. Elige otro.');
    if (!create && (!existing.exists() || existing.data().revision !== record.revision)) {
      throw new Error('form:La marca cambió en otra sesión. Actualiza la lista antes de volver a editar.');
    }
    if (create) transaction.set(ref, { ...data, createdAt: sdk.serverTimestamp(), updatedAt: sdk.serverTimestamp(), revision: 1 });
    else transaction.update(ref, { ...data, updatedAt: sdk.serverTimestamp(), revision: record.revision + 1 });
  });
}
async function toggle(record) {
  if (busy || !authorized) return;
  lock(true);
  try {
    await write(record, { active: !record.active });
    if (editing?.slug === record.slug) resetForm();
    await load();
    notice(record.active ? 'Enlace desactivado. Puedes volver a activarlo cuando quieras.' : 'Enlace activado.');
  } catch (error) { notice(explain(error), true); }
  finally { lock(false); }
}
function render() {
  $('brands').replaceChildren();
  $('empty').hidden = records.length !== 0;
  for (const record of records) {
    const card = element('article', undefined, 'card brand');
    const top = element('div', undefined, 'brand-top');
    if (record.logo && /^https:\/\//.test(record.logo)) {
      const image = document.createElement('img');
      image.src = record.logo; image.alt = ''; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => { image.hidden = true; });
      top.append(image);
    }
    const title = element('div');
    title.append(element('h3', record.name), element('span', record.active ? 'Activo' : 'Desactivado', record.active ? 'badge' : 'badge off'));
    top.append(title);
    const url = element('a', publicUrl(record.slug), 'brand-url');
    url.href = publicUrl(record.slug); url.target = '_blank'; url.rel = 'noopener noreferrer';
    const actions = element('div', undefined, 'actions');
    for (const [label, action] of [
      ['Copiar enlace', async () => {
        try { await navigator.clipboard.writeText(publicUrl(record.slug)); notice('Enlace copiado.'); }
        catch { notice('No pudimos copiarlo. Puedes seleccionar y copiar la dirección de la marca.', true); }
      }],
      ['Editar', () => edit(record)],
      [record.active ? 'Desactivar' : 'Activar', () => toggle(record)]
    ]) {
      const button = element('button', label, 'secondary');
      button.type = 'button'; button.addEventListener('click', action); actions.append(button);
    }
    card.append(top, url, element('p', `+${record.phone}`, 'brand-detail'));
    if (record.message) card.append(element('p', record.message, 'brand-detail'));
    card.append(actions); $('brands').append(card);
  }
}
async function load() {
  const userId = auth.currentUser?.uid;
  const snapshot = await sdk.getDocsFromServer(sdk.query(sdk.collection(db, 'whatsapp_links'), sdk.orderBy('name')));
  if (!authorized || auth.currentUser?.uid !== userId) return;
  records = snapshot.docs.map(doc => ({ ...doc.data(), slug: doc.id }));
  render();
}
$('cancel').addEventListener('click', resetForm);
$('refresh').addEventListener('click', async () => {
  if (busy || !authorized) return;
  lock(true);
  try { await load(); notice('Lista actualizada.'); }
  catch (error) { notice(explain(error), true); }
  finally { lock(false); }
});
$('brand-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !authorized) return;
  const data = {
    name: $('name').value.trim(), phone: $('phone').value.replace(/[\s()+-]/g, ''),
    message: $('message').value.trim(), logo: $('logo').value.trim(), active: $('active').checked
  };
  const slug = $('slug').value.trim();
  if (!data.name || !/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/.test(slug)) return notice('Revisa el nombre de la marca y del enlace.', true);
  if (!/^[1-9][0-9]{6,14}$/.test(data.phone)) return notice('Escribe un número de 7 a 15 dígitos, incluido el código del país.', true);
  if (data.logo) {
    try { const logo = new URL(data.logo); if (logo.protocol !== 'https:' || logo.username || logo.password) throw new Error(); }
    catch { return notice('El logo necesita una dirección HTTPS válida.', true); }
  }
  lock(true);
  try {
    await write(editing || { slug }, data, !editing);
    resetForm();
    notice('Marca guardada. Actualizando la lista…');
    await load();
    notice('Marca guardada. Su enlace ya está listo para compartir.');
  } catch (error) { notice(explain(error), true); }
  finally { lock(false); }
});
async function start() {
  const response = await fetch('/api/links-config', { cache: 'no-store' });
  if (!response.ok) throw new Error('setup');
  const config = await response.json();
  const [appSdk, authSdk, firestoreSdk] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js')
  ]);
  sdk = firestoreSdk;
  const app = appSdk.initializeApp(config);
  auth = authSdk.getAuth(app); db = sdk.getFirestore(app);
  await authSdk.setPersistence(auth, authSdk.browserSessionPersistence);
  $('login').addEventListener('click', async () => {
    $('login').disabled = true;
    try {
      const provider = new authSdk.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await authSdk.signInWithPopup(auth, provider);
    } catch (error) { notice(explain(error), true); }
    finally { $('login').disabled = false; }
  });
  $('logout').addEventListener('click', () => authSdk.signOut(auth).catch(error => notice(explain(error), true)));
  authSdk.onAuthStateChanged(auth, async user => {
    authorized = false; records = []; editing = null;
    $('workspace').hidden = true; $('access').hidden = !!user; $('logout').hidden = !user;
    $('brands').replaceChildren(); resetForm();
    if (!user) { notice('Entra con tu cuenta de administrador.'); return; }
    notice('Comprobando el acceso…');
    try {
      const admin = await sdk.getDocFromServer(sdk.doc(db, 'private_link_config', 'admin'));
      if (auth.currentUser?.uid !== user.uid) return;
      if (!admin.exists() || admin.data().uid !== user.uid) throw new Error('form:Esta cuenta no tiene acceso al panel. Cierra sesión y utiliza tu cuenta autorizada.');
      authorized = true;
      $('identity').textContent = `Administrador: ${user.email}`;
      $('workspace').hidden = false;
      lock(true);
      await load(); notice('Puedes crear y gestionar tus enlaces.');
    } catch (error) {
      authorized = false; $('workspace').hidden = true;
      notice(explain(error), true);
    } finally { lock(false); }
  });
}
start().catch(error => notice(error.message === 'setup' ? 'El panel todavía está pendiente de configuración. El acceso se habilitará al conectar la cuenta administradora.' : 'No pudimos preparar el acceso. Comprueba la conexión y vuelve a cargar la página.', true));

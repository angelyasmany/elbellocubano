'use strict';
let recoveryChannels={email:false,sms:false};
const recoveryFlow={reset:null,enroll:null};
const eyeMarkup='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="eye-slash" d="m3 3 18 18"/></svg>';
function hidePasswords(){
  document.querySelectorAll('.password-toggle').forEach(button=>{
    const input=$(button.getAttribute('aria-controls'));
    input.type='password';button.setAttribute('aria-pressed','false');
    button.setAttribute('aria-label','Mostrar contraseña');button.title='Mostrar contraseña';
  });
}
function addPasswordControls(){
  document.querySelectorAll('input[type=password]').forEach(input=>{
    const wrapper=el('div','password-field');wrapper.hidden=input.hidden;
    input.before(wrapper);wrapper.append(input);
    const button=el('button','password-toggle');button.type='button';
    button.innerHTML=eyeMarkup;button.title='Mostrar contraseña';
    button.setAttribute('aria-label','Mostrar contraseña');
    button.setAttribute('aria-controls',input.id);button.setAttribute('aria-pressed','false');
    button.onclick=()=>{
      const visible=input.type==='password';input.type=visible?'text':'password';
      const label=visible?'Ocultar contraseña':'Mostrar contraseña';
      button.setAttribute('aria-label',label);button.title=label;
      button.setAttribute('aria-pressed',String(visible));
    };wrapper.append(button);
  });
}
function flowIds(purpose){const prefix=purpose==='reset'?'recovery':'security';return {prefix,dialog:prefix+'-dialog',form:prefix+'-form',channel:purpose==='reset'?'reset-channel':'enroll-channel',submit:'submit-'+prefix};}
function channelValue(purpose){return document.querySelector('input[name="'+flowIds(purpose).channel+'"]:checked').value;}
function updateChannel(purpose){
  const {prefix,channel,submit}=flowIds(purpose);const method=channelValue(purpose);
  const input=$(prefix+'-contact');input.type=method==='email'?'email':'tel';
  input.autocomplete=method==='email'?'email':'tel';input.value='';
  input.placeholder=method==='email'?'tu@correo.com':'+51 999 999 999';
  document.querySelector('label[for="'+input.id+'"]').textContent=method==='email'?'Correo electrónico':'Teléfono con código de país';
  $(prefix+'-availability').textContent=recoveryChannels[method]?'':'El envío de códigos por '+(method==='email'?'correo':'SMS')+' aún no está activado. Podrás usarlo cuando se conecte el servicio de envío.';
  $(submit).disabled=!recoveryChannels[method];
  document.querySelectorAll('input[name="'+channel+'"]').forEach(r=>r.disabled=false);
}
function setCodeStep(purpose,on){
  const {prefix,channel,submit}=flowIds(purpose);
  show(prefix+'-contact-step',!on);show(prefix+'-code-step',on);
  $(prefix+'-contact').disabled=on;$(prefix+'-code').required=on;$(prefix+'-code').disabled=!on;
  if(purpose==='enroll'){$('security-password').disabled=on;$('security-password').required=!on;}
  if(purpose==='reset')for(const id of ['new-password','repeat-new-password']){$(id).required=on;$(id).disabled=!on;}
  document.querySelectorAll('input[name="'+channel+'"]').forEach(r=>r.disabled=on);
  $(submit).textContent=on?(purpose==='reset'?'Cambiar contraseña':'Verificar y guardar'):'Enviar código';
}
function resetFlow(purpose){
  const {form,prefix}=flowIds(purpose);$(form).reset();recoveryFlow[purpose]=null;
  error(prefix+'-error','');setCodeStep(purpose,false);updateChannel(purpose);hidePasswords();
}
async function loadSecurity(){
  const settings=await api('recovery-settings');recoveryChannels=settings.channels;
  $('verified-email').textContent='Correo: '+(settings.contacts.email||'sin verificar');
  $('verified-sms').textContent='Teléfono: '+(settings.contacts.sms||'sin verificar');
}
function closeAccountDialog(purpose){
  const {dialog}=flowIds(purpose);$(dialog).close();resetFlow(purpose);
}
async function submitAccountFlow(purpose,e){
  e.preventDefault();const {prefix,submit}=flowIds(purpose);
  error(prefix+'-error','');$(submit).disabled=true;
  try{
    const challenge=recoveryFlow[purpose];
    if(!challenge){
      const data={channel:channelValue(purpose),contact:$(prefix+'-contact').value};
      if(purpose==='enroll')data.currentPassword=$('security-password').value;
      const result=await api(purpose==='reset'?'recovery-start':'recovery-enroll-start',data);
      if(purpose==='enroll')$('security-password').value='';
      recoveryFlow[purpose]=result.challenge;$(prefix+'-delivery').textContent=result.message;
      setCodeStep(purpose,true);$(prefix+'-code').focus();
    }else{
      const data={challenge,code:$(prefix+'-code').value};
      if(purpose==='reset'){
        if($('new-password').value!==$('repeat-new-password').value)throw new Error('Las contraseñas no coinciden.');
        data.newPassword=$('new-password').value;
      }
      const result=await api(purpose==='reset'?'recovery-finish':'recovery-enroll-finish',data);
      closeAccountDialog(purpose);
      if(purpose==='reset'){
        csrf='';brands=[];$('auth-form').reset();showAuth(false);
        toast(result.message);$('username').focus();
      }else{
        await loadSecurity();await load();toast('Medio de recuperación verificado y guardado.');
      }
    }
  }catch(err){error(prefix+'-error',err.message);}
  finally{$(submit).disabled=!recoveryChannels[channelValue(purpose)];}
}
addPasswordControls();
$('forgot-password').onclick=()=>{resetFlow('reset');$('recovery-dialog').showModal();$('recovery-contact').focus();};
$('open-security').onclick=async()=>{
  try{await loadSecurity();resetFlow('enroll');$('security-dialog').showModal();$('security-contact').focus();}
  catch(e){toast(e.message);}
};
for(const purpose of ['reset','enroll']){
  const {prefix,form,dialog,channel}=flowIds(purpose);
  $(form).onsubmit=e=>submitAccountFlow(purpose,e);
  $('close-'+prefix).onclick=()=>closeAccountDialog(purpose);
  $('cancel-'+prefix).onclick=()=>closeAccountDialog(purpose);
  $(dialog).addEventListener('cancel',()=>resetFlow(purpose));
  document.querySelectorAll('input[name="'+channel+'"]').forEach(r=>r.onchange=()=>updateChannel(purpose));
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)hidePasswords();});

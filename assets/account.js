'use strict';
let recoveryChannels={email:false,sms:false};
const recoveryFlow={reset:null,enroll:null};
const resendUntil={reset:0,enroll:0};
const resendTimers={reset:null,enroll:null};
const flowBusy={reset:false,enroll:false};
const flowGeneration={reset:0,enroll:0};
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
function flowIds(purpose){const prefix=purpose==='reset'?'recovery':'security';return {prefix,dialog:prefix+'-dialog',form:prefix+'-form',submit:'submit-'+prefix,resend:'resend-'+prefix};}
function updateButtons(purpose){
  const {prefix,submit,resend}=flowIds(purpose);
  const seconds=Math.max(0,Math.ceil((resendUntil[purpose]-Date.now())/1000));
  $(submit).disabled=flowBusy[purpose]||!recoveryChannels.email;
  $(resend).disabled=flowBusy[purpose]||!recoveryFlow[purpose]||!recoveryChannels.email||seconds>0;
  $(resend).textContent=seconds>0?'Reenviar código ('+seconds+' s)':'Reenviar código';
  $(prefix+'-availability').textContent=recoveryChannels.email?'':'El envío de códigos por correo aún no está activado.';
}
function startCooldown(purpose,seconds=60){
  clearInterval(resendTimers[purpose]);
  resendUntil[purpose]=Date.now()+Math.max(1,Number(seconds)||60)*1000;
  resendTimers[purpose]=setInterval(()=>{
    updateButtons(purpose);
    if(Date.now()>=resendUntil[purpose])clearInterval(resendTimers[purpose]);
  },250);
  updateButtons(purpose);
}
function setCodeStep(purpose,on){
  const {prefix,submit}=flowIds(purpose);
  show(prefix+'-contact-step',!on);show(prefix+'-code-step',on);
  $(prefix+'-contact').disabled=on;$(prefix+'-code').required=on;$(prefix+'-code').disabled=!on;
  if(purpose==='enroll'){$('security-password').disabled=on;$('security-password').required=!on;}
  if(purpose==='reset')for(const id of ['new-password','repeat-new-password']){$(id).required=on;$(id).disabled=!on;}
  $(submit).textContent=on?(purpose==='reset'?'Cambiar contraseña':'Verificar y guardar'):'Enviar código';
  updateButtons(purpose);
}
function resetFlow(purpose){
  const {form,prefix}=flowIds(purpose);
  flowGeneration[purpose]++;flowBusy[purpose]=false;
  clearInterval(resendTimers[purpose]);resendUntil[purpose]=0;
  $(form).reset();recoveryFlow[purpose]=null;
  error(prefix+'-error','');setCodeStep(purpose,false);hidePasswords();
}
async function loadSecurity(){
  const settings=await api('recovery-settings');recoveryChannels=settings.channels;
  $('verified-email').textContent='Correo: '+(settings.contacts.email||'sin verificar');
}
function closeAccountDialog(purpose){
  const {dialog}=flowIds(purpose);$(dialog).close();resetFlow(purpose);
}
async function resendAccountCode(purpose){
  const {prefix}=flowIds(purpose);
  if(!recoveryFlow[purpose]||flowBusy[purpose]||Date.now()<resendUntil[purpose])return;
  const generation=flowGeneration[purpose];
  flowBusy[purpose]=true;updateButtons(purpose);error(prefix+'-error','');
  try{
    const result=await api(purpose==='reset'?'recovery-resend':'recovery-enroll-resend',{challenge:recoveryFlow[purpose]});
    if(generation!==flowGeneration[purpose])return;
    recoveryFlow[purpose]=result.challenge;$(prefix+'-delivery').textContent=result.message;
    $(prefix+'-code').value='';startCooldown(purpose,result.resendAfter);$(prefix+'-code').focus();
  }catch(err){if(generation===flowGeneration[purpose]){error(prefix+'-error',err.message);if(err.status===429||err.status===503)startCooldown(purpose,60);}}
  finally{if(generation===flowGeneration[purpose]){flowBusy[purpose]=false;updateButtons(purpose);}}
}
async function submitAccountFlow(purpose,e){
  e.preventDefault();const {prefix}=flowIds(purpose);
  if(flowBusy[purpose])return;
  const generation=flowGeneration[purpose];flowBusy[purpose]=true;
  error(prefix+'-error','');updateButtons(purpose);
  try{
    const challenge=recoveryFlow[purpose];
    if(!challenge){
      const data={channel:'email',contact:$(prefix+'-contact').value};
      if(purpose==='enroll')data.currentPassword=$('security-password').value;
      const result=await api(purpose==='reset'?'recovery-start':'recovery-enroll-start',data);
      if(generation!==flowGeneration[purpose])return;
      if(purpose==='enroll')$('security-password').value='';
      recoveryFlow[purpose]=result.challenge;$(prefix+'-delivery').textContent=result.message;
      setCodeStep(purpose,true);startCooldown(purpose,result.resendAfter);$(prefix+'-code').focus();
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
        await loadSecurity();await load();toast('Correo de recuperación verificado y guardado.');
      }
    }
  }catch(err){if(generation===flowGeneration[purpose])error(prefix+'-error',err.message);}
  finally{if(generation===flowGeneration[purpose]){flowBusy[purpose]=false;updateButtons(purpose);}}
}
addPasswordControls();
$('forgot-password').onclick=()=>{resetFlow('reset');$('recovery-dialog').showModal();$('recovery-contact').focus();};
$('open-security').onclick=async()=>{
  try{await loadSecurity();resetFlow('enroll');$('security-dialog').showModal();$('security-contact').focus();}
  catch(e){toast(e.message);}
};
for(const purpose of ['reset','enroll']){
  const {prefix,form,dialog,resend}=flowIds(purpose);
  $(form).onsubmit=e=>submitAccountFlow(purpose,e);
  $(resend).onclick=()=>resendAccountCode(purpose);
  $('close-'+prefix).onclick=()=>closeAccountDialog(purpose);
  $('cancel-'+prefix).onclick=()=>closeAccountDialog(purpose);
  $(dialog).addEventListener('cancel',()=>resetFlow(purpose));
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)hidePasswords();});

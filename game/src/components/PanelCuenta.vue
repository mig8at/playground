<script setup>
// LA CUENTA (2026-11-29, servidor/pintura.mjs «las cuentas»): proteger el nombre con una clave, entrar con ella o salir. No sabe del 3D: muestra
// `yo` (quién soy), `protegido` (el nombre tiene cuenta) y `sesion` (entré), y pide lo demás a lib/pinturaGuardada.js. Al cambiar de usuario
// recarga la página: la ciudad se arma para quien entra (su propiedad, sus borradores).
import {ref,onMounted,watch,nextTick} from 'vue';
import {cuenta,salirDeCuenta,leerConfig,cuentaGoogle,cuentaGoogleSimulada} from '../lib/pinturaGuardada.js';
const props=defineProps({yo:{type:String,required:true},protegido:{type:Boolean,default:false},sesion:{type:Boolean,default:false}});
const abierto=ref(false),nombre=ref(props.yo),clave=ref(''),aviso=ref(''),ocupado=ref(false);
const ir=()=>{const u=new URL(location.href);u.searchParams.delete('usuario');location.href=u.toString();};
async function pedir(accion){if(ocupado.value)return;ocupado.value=true;aviso.value='';const r=await cuenta(accion,nombre.value.trim(),clave.value);ocupado.value=false;clave.value='';if(!r?.ok){aviso.value=r?.razon||'No se pudo.';return;}ir();}
// ENTRAR CON GOOGLE (2026-11-29, Miguel: «multijugador con la cuenta de Google»): si el servidor trae su ID de cliente, el panel muestra el
// botón de Google (su guion se baja de accounts.google.com sólo entonces) y la clave propia queda escondida —sigue para las pruebas y para
// jugar sin conexión: ?clave=1 la muestra—. Google entrega un comprobante; el servidor lo verifica y abre la sesión (lib/pinturaGuardada.js).
const google=ref(null),cajaGoogle=ref(null),conClave=ref(true);let guion=null;
const cargarGoogle=()=>guion||(guion=new Promise((ok,no)=>{if(window.google?.accounts?.id)return ok();const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=()=>ok();s.onerror=()=>{guion=null;no(Error('No se pudo cargar Google.'));};document.head.appendChild(s);}));
async function alEntrarGoogle(resp){if(ocupado.value)return;ocupado.value=true;aviso.value='';const r=await cuentaGoogle(resp?.credential);ocupado.value=false;if(!r?.ok){aviso.value=r?.razon||'No se pudo entrar con Google.';return;}ir();}
// (GOOGLE SIMULADO —2026-11-29, Miguel: «una cuenta de Google simulada, para seguir en local»—: el servidor hace de Google; acá se escribe una
// cuenta inventada —un nombre o un correo— y se entra con ella por el mismo camino. Sin guion de Google ni internet)
const cuentaSim=ref('');async function entrarSimulado(){if(ocupado.value||!cuentaSim.value.trim())return;ocupado.value=true;aviso.value='';const r=await cuentaGoogleSimulada(cuentaSim.value);ocupado.value=false;if(!r?.ok){aviso.value=r?.razon||'No se pudo entrar.';return;}ir();}
async function ponerBoton(){if(!google.value||google.value.simulado||!abierto.value||props.sesion)return;await nextTick();if(!cajaGoogle.value)return;try{await cargarGoogle();window.google.accounts.id.initialize({client_id:google.value.clientId,callback:alEntrarGoogle,auto_select:false});
  cajaGoogle.value.replaceChildren();window.google.accounts.id.renderButton(cajaGoogle.value,{theme:'filled_black',size:'large',text:'signin_with',shape:'pill',locale:'es'});}catch(e){aviso.value=e.message;}}
onMounted(async()=>{const c=await leerConfig();google.value=c.google||null;try{conClave.value=!google.value||new URLSearchParams(location.search).get('clave')==='1';}catch{}ponerBoton();});watch(abierto,ponerBoton);
async function salir(){await salirDeCuenta();ir();}
</script>

<template>
 <div class="cuenta">
  <button class="ficha" :class="{ok:sesion,ojo:protegido&&!sesion}" :title="sesion?'Tu nombre está protegido con clave':protegido?'Este nombre tiene cuenta: entra con su clave':'Cualquiera puede usar este nombre: protégelo con una clave'" @click="abierto=!abierto">{{ yo }}<small>{{ sesion?'protegido':protegido?(google&&!conClave?'entra con Google':'entra con tu clave'):(google&&!conClave?'entra con Google':'sin clave') }}</small></button>
  <form v-if="abierto" class="caja" @submit.prevent="pedir(protegido?'entrar':'registrar')">
   <template v-if="sesion"><p>Entraste como <b>{{ yo }}</b>. Sólo con esta clave se pinta, se vota y se toma una propiedad con este nombre.</p><button type="button" @click="salir">Salir</button></template>
   <template v-else-if="google&&google.simulado&&!conClave"><p>Entra con una cuenta de Google <b>simulada</b>: escribe un nombre o un correo inventado. La misma cuenta vuelve siempre al mismo jugador, con su apartamento y su saldo.</p>
    <label>Cuenta simulada<input v-model="cuentaSim" placeholder="ana@gmail.com" autocomplete="off" maxlength="100" @keydown.enter.prevent="entrarSimulado"></label>
    <div class="fila"><button type="button" class="si" :disabled="ocupado||!cuentaSim.trim()" @click="entrarSimulado">Entrar con Google (simulado)</button></div><small v-if="aviso" class="aviso">{{ aviso }}</small></template>
   <template v-else-if="google&&!conClave"><p>Entra con tu cuenta de Google: tu apartamento, tu saldo y lo que pintes quedan a tu nombre, y nadie más puede usarlo.</p><div ref="cajaGoogle" class="google"></div><small v-if="aviso" class="aviso">{{ aviso }}</small></template>
   <template v-else>
    <p>{{ protegido?'Este nombre tiene cuenta. Entra con su clave para pintar con él.':'Ponle una clave a tu nombre para que nadie más pinte ni tome propiedades con él.' }}</p>
    <label>Nombre<input v-model="nombre" autocomplete="username" maxlength="40"></label>
    <label>Clave<input v-model="clave" type="password" :autocomplete="protegido?'current-password':'new-password'" minlength="6" maxlength="200"></label>
    <div class="fila"><button type="submit" class="si" :disabled="ocupado||clave.length<6||!nombre.trim()">{{ protegido?'Entrar':'Proteger' }}</button><button v-if="!protegido" type="button" :disabled="ocupado||clave.length<6||!nombre.trim()" @click="pedir('entrar')">Ya tengo cuenta</button></div>
    <div v-if="google&&!google.simulado" ref="cajaGoogle" class="google"></div>
    <small v-if="aviso" class="aviso">{{ aviso }}</small>
   </template>
  </form>
 </div>
</template>

<style scoped>
.cuenta{position:fixed;left:16px;bottom:52px;z-index:8;display:grid;gap:6px;justify-items:start;font:13px system-ui;color:#e8e4da}
.ficha{display:flex;gap:8px;align-items:baseline;border:1px solid rgba(255,255,255,.2);background:rgba(20,24,28,.72);color:#fff;border-radius:10px;padding:5px 10px;font:600 12px system-ui;cursor:pointer;backdrop-filter:blur(6px)}
.ficha small{font-weight:500;color:#cfd6d2}.ficha.ok{border-color:#2ee88a}.ficha.ok small{color:#c9ffe3}.ficha.ojo{border-color:#e8b84a}.ficha.ojo small{color:#f3d9a0}
.caja{order:-1;width:min(280px,calc(100vw - 32px));display:grid;gap:8px;padding:12px;border-radius:12px;background:rgba(20,24,28,.94);border:1px solid rgba(255,255,255,.15)}
.caja p{margin:0;line-height:1.4;color:#cfd6d2}.caja label{display:grid;gap:3px;font-size:12px;color:#cfd6d2}
.caja input{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:7px;padding:6px 8px;font:14px system-ui}
.caja button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:6px 10px;font:600 13px system-ui;cursor:pointer}.caja button:disabled{opacity:.45;cursor:default}
.caja .si{background:#2ee88a;border-color:#2ee88a;color:#0f2a1d}.fila{display:flex;gap:6px;flex-wrap:wrap}.google{min-height:44px}.aviso{color:#ffb4a8}
</style>

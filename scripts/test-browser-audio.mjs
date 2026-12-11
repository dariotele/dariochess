const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import { build } from 'esbuild'; import assert from 'node:assert/strict';
const bundled = await build({ entryPoints: ['src/lib/sound.ts'], bundle: true, format: 'iife', globalName: 'Sound', platform: 'browser', write: false });
const b=await chromium.launch({args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
for(const mobile of [false,true]){
 const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile});await p.addInitScript(()=>{});await p.setContent('<button>Run</button>');
 await p.evaluate(()=>{
 window.samples={before:[],after:[]};
 const intercept=(method,key)=>{const original=AudioContext.prototype[method];AudioContext.prototype[method]=function(){const n=original.call(this),a=this.createAnalyser();a.fftSize=256;const conn=n.connect.bind(n);n.connect=(...args)=>{conn(a);return conn(...args)};window[key]=a;return n}};
 intercept('createDynamicsCompressor','before');intercept('createWaveShaper','after');
 window.startSample=()=>{window.samples={before:[],after:[]};window.t=setInterval(()=>{for(const key of ['before','after']){let a=window[key];if(!a)continue;const v=new Float32Array(a.fftSize);a.getFloatTimeDomainData(v);window.samples[key].push(...v)}},2)};
 window.endSample=()=>{clearInterval(window.t);return Object.fromEntries(Object.entries(window.samples).map(([k,v])=>[k,Math.max(...v.map(Math.abs))]))};
 });
 await p.addScriptTag({content:bundled.outputFiles[0].text});
 await p.evaluate(()=>{const names=['move','capture','check','mate','castle','promotion','start','end','illegal','draw','resign','button'];window.names=names;window.config={sound:true,soundVolume:1,soundTheme:'arcade',soundEffects:Object.fromEntries(names.map(n=>[n,{enabled:true,volume:1}]))};Sound.configureSound(window.config);document.querySelector('button').onclick=()=>Sound.playSound('move',{preview:true})});
 await p.getByRole('button').click();await p.waitForTimeout(300);await p.evaluate(()=>{window.startSample();for(const n of window.names)for(let i=0;i<3;i++)Sound.playSound(n,{preview:true})});await p.waitForTimeout(1100);const peak=await p.evaluate(()=>window.endSample());console.log(mobile?'mobile':'desktop','36 overlapping effects:',peak);assert(peak.before>0.1 && peak.after>0.1);assert(peak.after<1,'limiter output exceeds digital full scale');
 for(const theme of ['classic','modern','soft','arcade','minimal']){await p.evaluate(theme=>{window.config.soundTheme=theme;Sound.configureSound(window.config);window.startSample();Sound.playSound('move',{preview:true})},theme);await p.waitForTimeout(300);const v=await p.evaluate(()=>window.endSample());assert(v.after>0.01 && v.after<1);console.log(theme,'peak',v.after.toFixed(4));}
 await p.close();
}
await b.close();

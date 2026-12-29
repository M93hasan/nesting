export type Appearance='system'|'light'|'dark';
export type Density='standard'|'compact';
export interface AppearancePrefs {theme:Appearance; density:Density; scale:number}
const key='serula-appearance-v1';
const sizes=[90,100,110,125,150];
export function readAppearance():AppearancePrefs{
 try{const p=JSON.parse(localStorage.getItem(key)||'{}');return {theme:['system','light','dark'].includes(p.theme)?p.theme:'system',density:p.density==='compact'?'compact':'standard',scale:sizes.includes(p.scale)?p.scale:100}}catch{return {theme:'system',density:'standard',scale:100}}
}
export function applyAppearance(p:AppearancePrefs){
 const root=document.documentElement;
 root.dataset.serulaTheme=p.theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p.theme;
 root.dataset.serulaDensity=p.density;
 root.style.setProperty('--zz-scale',String(p.scale/100));
}
export function saveAppearance(p:AppearancePrefs){try{localStorage.setItem(key,JSON.stringify(p))}catch{}applyAppearance(p);window.dispatchEvent(new Event('serula-appearance'))}
export function installAppearance(){applyAppearance(readAppearance());matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>applyAppearance(readAppearance()));window.addEventListener('storage',e=>{if(e.key===key){applyAppearance(readAppearance());window.dispatchEvent(new Event('serula-appearance'))}})}

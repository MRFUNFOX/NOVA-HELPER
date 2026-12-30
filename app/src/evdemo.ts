import '@fontsource-variable/manrope'; import './app.css'; import { mount } from 'svelte'; import N from './lib/components/EventNotice.svelte';
import ceh from './assets/events/ceh.webp'; import bg from './assets/events/control.webp';
document.body.style.cssText = `background:#000 url(${bg}) center/cover;`;
const root = document.getElementById('app')!; root.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;height:100%;backdrop-filter:brightness(.8)';
for (const v of ['a', 'b', 'c'] as const) { const d = document.createElement('div'); root.append(d); const l = document.createElement('div'); l.textContent = v.toUpperCase(); l.style.cssText = 'position:absolute;margin-left:-74px;font:800 34px "Manrope Variable";color:#fff;text-shadow:0 2px 12px #000'; d.append(l); mount(N, { target: d, props: { v, art: ceh, name: 'Подпольный цех', mins: 15, time: '13:15' } }); }

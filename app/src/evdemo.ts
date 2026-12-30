import '@fontsource-variable/manrope'; import './app.css'; import { mount } from 'svelte'; import N from './lib/components/EventNotice.svelte';
import ceh from './assets/events/ceh.webp'; import sub from './assets/events/airdrop.webp'; import bg from './assets/events/control.webp';
document.body.style.cssText = `background:#000 url(${bg}) center/cover;`;
const root = document.getElementById('app')!; root.style.cssText = 'display:grid;grid-template-columns:auto 520px 520px;gap:0 28px;place-content:space-evenly center;align-items:center;height:100%;backdrop-filter:brightness(.7)';
for (const v of [1, 2, 3, 4] as const) {
  const l = document.createElement('div'); l.textContent = String(v); l.style.cssText = 'font:800 38px "Manrope Variable";color:#fff;text-shadow:0 2px 12px #000'; root.append(l);
  for (const p of [{ art: ceh, name: 'Подпольный цех', mins: 15, time: '13:15' }, { art: sub, name: 'Аирдроп', mins: 5, time: '13:40' }]) { const d = document.createElement('div'); root.append(d); mount(N, { target: d, props: { v, ...p } }); }
}

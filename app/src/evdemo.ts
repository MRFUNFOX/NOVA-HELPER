import '@fontsource-variable/manrope'; import './app.css'; import { mount } from 'svelte'; import N from './lib/components/EventNoticeB.svelte';
import ceh from './assets/events/ceh.webp'; import air from './assets/events/airdrop.webp'; import fo from './assets/events/foundry.webp'; import sub from './assets/events/sub.webp'; import bg from './assets/events/control.webp';
document.body.style.cssText = `background:#000 url(${bg}) center/cover;`;
const root = document.getElementById('app')!; root.style.cssText = 'display:grid;grid-template-columns:52px 520px 64px 520px;gap:0 14px;place-content:space-evenly center;align-items:center;height:100%;backdrop-filter:brightness(.6)';
const E = [{ art: ceh, name: 'Подпольный цех', mins: 15, time: '13:15' }, { art: air, name: 'Аирдроп', mins: 5, time: '13:40' }, { art: fo, name: 'Литейный завод', mins: 10, time: '12:55' }, { art: sub, name: 'Субмарина', mins: 15, time: '21:35' }];
for (let v = 5; v <= 12; v++) {
  const l = document.createElement('div'); l.textContent = String(v); l.style.cssText = 'font:800 36px "Manrope Variable";color:#fff;text-align:right;text-shadow:0 2px 12px #000'; root.append(l);
  const d = document.createElement('div'); root.append(d); mount(N, { target: d, props: { v, ...E[[0, 1, 2, 3, 3, 0, 1, 2][v - 5]!]! } });
}

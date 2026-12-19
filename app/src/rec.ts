import '@fontsource-variable/manrope';
import { scrollCalm } from './lib/scrollCalm';
import { mount } from 'svelte';
import Rec from './Rec.svelte';
import { trackErrors } from './lib/stats';
trackErrors('Запись и откат');

// Панель «Запись и откат» слева поверх игры (окно «rec»)
if (!import.meta.env.DEV) window.addEventListener('contextmenu', (e) => e.preventDefault());

scrollCalm();
export default mount(Rec, { target: document.getElementById('app')! });

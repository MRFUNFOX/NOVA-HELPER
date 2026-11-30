import '@fontsource-variable/manrope';
import './app.css';
import './look.css';
import './fx.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { initFx } from './lib/fx.svelte';

// Контекстное меню браузера (Обновить, Просмотреть код) в программе не нужно
if (!import.meta.env.DEV) window.addEventListener('contextmenu', (e) => e.preventDefault());

initFx('desk');

export default mount(App, { target: document.getElementById('app')! });

import '@fontsource-variable/manrope';
import './app.css';
import './gfx.css';
import { mount } from 'svelte';
import GameMenu from './GameMenu.svelte';
import { initFx } from './lib/fx.svelte';
initFx('game');

// Меню поверх игры: свой прозрачный слой во весь монитор игры (окно «game»)
if (!import.meta.env.DEV) window.addEventListener('contextmenu', (e) => e.preventDefault());

export default mount(GameMenu, { target: document.getElementById('app')! });

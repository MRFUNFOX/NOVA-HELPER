import '@fontsource-variable/manrope';
import './app.css';
import './gfx.css';
import './assets/fonts/wiki-fonts.css';
import './game-look.css';
import { mount } from 'svelte';
import GameMenu from './GameMenu.svelte';
import { initFx } from './lib/fx.svelte';
import { trackErrors } from './lib/stats';
initFx('game');
trackErrors('Меню в игре');

// Меню поверх игры: свой прозрачный слой во весь монитор игры (окно «game»)
if (!import.meta.env.DEV) window.addEventListener('contextmenu', (e) => e.preventDefault());

export default mount(GameMenu, { target: document.getElementById('app')! });

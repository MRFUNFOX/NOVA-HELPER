import '@fontsource-variable/manrope';
import './app.css';
import './assets/fonts/wiki-fonts.css';
import './game-look.css';
import { scrollCalm } from './lib/scrollCalm';
import { mount } from 'svelte';
import GameMenu from './GameMenu.svelte';
import { trackErrors } from './lib/stats';
trackErrors('Меню в игре');

// Меню поверх игры: свой прозрачный слой во весь монитор игры (окно «game»)
if (!import.meta.env.DEV) window.addEventListener('contextmenu', (e) => e.preventDefault());

scrollCalm();
export default mount(GameMenu, { target: document.getElementById('app')! });

import '@fontsource-variable/manrope';
import './app.css';
import './assets/fonts/wiki-fonts.css';
import './game-look.css';
import { scrollCalm } from './lib/scrollCalm';
import { mount } from 'svelte';
import Pins from './Pins.svelte';
import { trackErrors } from './lib/stats';

window.addEventListener('contextmenu', (e) => e.preventDefault());
trackErrors('Окна поверх игры');

scrollCalm();
export default mount(Pins, { target: document.getElementById('pins')! });

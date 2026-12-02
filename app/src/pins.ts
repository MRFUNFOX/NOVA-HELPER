import '@fontsource-variable/manrope';
import './app.css';
import { mount } from 'svelte';
import Pins from './Pins.svelte';
import { trackErrors } from './lib/stats';

window.addEventListener('contextmenu', (e) => e.preventDefault());
trackErrors('Окна поверх игры');

export default mount(Pins, { target: document.getElementById('pins')! });

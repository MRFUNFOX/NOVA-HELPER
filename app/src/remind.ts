import '@fontsource-variable/manrope';
import './app.css';
import { mount } from 'svelte';
import Remind from './Remind.svelte';
import { trackErrors } from './lib/stats';

window.addEventListener('contextmenu', (e) => e.preventDefault());
trackErrors('Напоминания');

export default mount(Remind, { target: document.getElementById('remind')! });

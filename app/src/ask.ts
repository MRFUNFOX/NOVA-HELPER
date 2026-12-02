import '@fontsource-variable/manrope';
import './app.css';
import { mount } from 'svelte';
import Ask from './Ask.svelte';
import { trackErrors } from './lib/stats';

window.addEventListener('contextmenu', (e) => e.preventDefault());
trackErrors('Окно ответа');

export default mount(Ask, { target: document.getElementById('ask')! });

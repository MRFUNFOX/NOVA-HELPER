import '@fontsource-variable/manrope';
import './app.css';
import { mount } from 'svelte';
import Notice from './Notice.svelte';

window.addEventListener('contextmenu', (e) => e.preventDefault());

export default mount(Notice, { target: document.getElementById('notice')! });

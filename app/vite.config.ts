import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

// Окна: основное (index.html), подсказка о клавише в углу экрана (hint.html),
// слой закреплённых пунктов поверх игры (pins.html), меню поверх игры (game.html)
// ответ на вопрос голосом в игре (ask.html), уведомление сверху по центру (notice.html) новогоднее поздравление (newyear.html) и панель записи и отката (rec.html)
export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  resolve: {
    alias: {
      // Типы базы общие с парсером — один источник правды о формате
      '@shared': fileURLToPath(new URL('../parser/src', import.meta.url)),
    },
  },
  build: {
    target: 'es2022',
    cssMinify: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        hint: fileURLToPath(new URL('./hint.html', import.meta.url)),
        pins: fileURLToPath(new URL('./pins.html', import.meta.url)),
        game: fileURLToPath(new URL('./game.html', import.meta.url)),
        ask: fileURLToPath(new URL('./ask.html', import.meta.url)),
        notice: fileURLToPath(new URL('./notice.html', import.meta.url)),
        newyear: fileURLToPath(new URL('./newyear.html', import.meta.url)),
        rec: fileURLToPath(new URL('./rec.html', import.meta.url)),
      },
    },
  },
  test: { environment: 'node' },
});

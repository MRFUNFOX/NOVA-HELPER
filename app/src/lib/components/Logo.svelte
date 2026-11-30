<script lang="ts">
  /**
   * Знак NOVA HELPER (утверждён 30.11.2026): гранёная путеводная звезда (nova — «новая звезда») в наклонной
   * жёлтой рамке, наклон 11,3° — как у шрифта надписи. Рядом с надписью: высота знака = 2 высоты прописных,
   * центр — на середине прописных (см. Sidebar/TitleBar). Исходники и иконки — design/logo, src-tauri/icons.
   */
  let { size = 28 }: { size?: number } = $props();
</script>

<svg class="logo" width={Math.round(size * 1.18)} height={size} viewBox="11.20 17.20 77.60 65.60" aria-hidden="true" focusable="false">
  <path d="M26.00 20.00 L86.00 20.00 L74.00 80.00 L14.00 80.00 Z" fill="#17181C" stroke="#FFC300" stroke-width="5.2" stroke-linejoin="miter" /><g transform="translate(50 50) skewX(-11.3) translate(-50 -50)"><path d="M50.00 50.00 L50.00 43.20 L60.96 39.04 Z" fill="#B88000" /><path d="M50.00 50.00 L60.96 39.04 L56.80 50.00 Z" fill="#8A5F00" /><path d="M50.00 50.00 L56.80 50.00 L60.96 60.96 Z" fill="#B88000" /><path d="M50.00 50.00 L60.96 60.96 L50.00 56.80 Z" fill="#8A5F00" /><path d="M50.00 50.00 L50.00 56.80 L39.04 60.96 Z" fill="#B88000" /><path d="M50.00 50.00 L39.04 60.96 L43.20 50.00 Z" fill="#8A5F00" /><path d="M50.00 50.00 L43.20 50.00 L39.04 39.04 Z" fill="#B88000" /><path d="M50.00 50.00 L39.04 39.04 L50.00 43.20 Z" fill="#8A5F00" /><path d="M50.00 50.00 L44.56 44.56 L50.00 24.25 Z" fill="#FFD84A" /><path d="M50.00 50.00 L50.00 24.25 L55.44 44.56 Z" fill="#D08F00" /><path d="M50.00 50.00 L55.44 44.56 L75.75 50.00 Z" fill="#FFD84A" /><path d="M50.00 50.00 L75.75 50.00 L55.44 55.44 Z" fill="#D08F00" /><path d="M50.00 50.00 L55.44 55.44 L50.00 75.75 Z" fill="#FFD84A" /><path d="M50.00 50.00 L50.00 75.75 L44.56 55.44 Z" fill="#D08F00" /><path d="M50.00 50.00 L44.56 55.44 L24.25 50.00 Z" fill="#FFD84A" /><path d="M50.00 50.00 L24.25 50.00 L44.56 44.56 Z" fill="#D08F00" /></g>
</svg>

<style>
  .logo { display: block; flex-shrink: 0; overflow: visible; }
</style>

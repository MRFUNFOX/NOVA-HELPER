<script lang="ts">
  // Объявления: баннер для Discord (продажа, покупка, аренда, обмен) + готовая строка для объявления в игре.
  // МАКЕТ v5 19.12.2026: мастер по шагам (Профиль → Лоты → Вид → Готово), к любому шагу можно вернуться — правка прямо на баннере: нажали на лот или шапку — справа его настройки.
  // Лоты, контакты и оформление хранятся на компьютере (localStorage nova.ads), до 5 профилей.
  import '../../assets/fonts/wiki-fonts.css';
  import type { Thing } from '../catalogPick';
  import CatalogModal from './CatalogModal.svelte';
  import Logo from './Logo.svelte';
  import AdsArt from './AdsArt.svelte';
  import { BACK_ART, CARD_ART, THEMES, bigName, isArt } from '../adsArt';
  import triUrl from '../../assets/wiki-tri.svg';
  import { tick, untrack } from 'svelte';
  import { toPng, toSvg } from 'html-to-image';
  import { APP_CHANGELOG } from '../changelog';
  import { backend } from '../backend';
  import { CDN } from '../catalog.svelte';
  import { markSeen } from '../newmark.svelte';
  markSeen('ads');

  type Mode = 'sell' | 'buy' | 'rent' | 'swap';
  type Extra = 'mine' | 'yours' | 'none';
  const PARTS = [
    { k: 'engine', n: 'Двигатель', s: 'Двиг.' },
    { k: 'brakes', n: 'Тормоза', s: 'Торм.' },
    { k: 'susp', n: 'Подвеска', s: 'Подв.' },
    { k: 'trans', n: 'Трансмиссия', s: 'Транс.' },
    { k: 'tires', n: 'Покрышки', s: 'Шины' },
  ] as const;
  type PartKey = (typeof PARTS)[number]['k'];
  // Иконки деталей (свои, сплошные): двигатель — блок как лампа «check engine», тормоза — диск с суппортом,
  // подвеска — пружина, трансмиссия — схема рычага КПП, покрышки — колесо с протектором
  const ICON: Record<PartKey | 'radar', string> = {
    engine: 'M3 10h2l2-2h2V6h6v2h3v3h1V9h2v9h-2v-2h-1v3h-7l-2-2H5v-2H3z',
    brakes: 'M11 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 5.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM7 12a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm8 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm-4-4a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm0 8a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM14 2.6l4.8-.6 3.2 4.6-2.6 4.2-3.6-1.6z',
    susp: 'M5 2h14v2.6H5zm0 17.4h14V22H5zM7 6l10 2.2v2.6L7 8.6zm0 4.6 10 2.2v2.6L7 13.2zm0 4.6 10 2.2V18L7 17.8z',
    trans: 'M6.3 1.6a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zm5.7 0a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zm5.7 0a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8zM5 6h2.6v16H5zm5.7 0h2.6v16h-2.6zM16.4 6H19v8.3h-2.6zM7.6 11.7h3.1v2.6H7.6zm5.7 0h3.1v2.6h-3.1z',
    tires: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zm0 3.7a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM12 7.4l1 2.2h-2zm4.4 3.3-1.8 1.7-.6-2zm-8.8 0 2.4-.3-.6 2zm6.9 5-2.4-.6 1.6-1.4zm-5 0 .8-2 1.6 1.4z',
    radar: 'M12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM7.4 6.6l1.8 1.8a5 5 0 0 0 0 7.2l-1.8 1.8a7.6 7.6 0 0 1 0-10.8zm9.2 0a7.6 7.6 0 0 1 0 10.8l-1.8-1.8a5 5 0 0 0 0-7.2zM4.6 3.8l1.8 1.8a8.9 8.9 0 0 0 0 12.8l-1.8 1.8a11.5 11.5 0 0 1 0-16.4zm14.8 0a11.5 11.5 0 0 1 0 16.4l-1.8-1.8a8.9 8.9 0 0 0 0-12.8z',
  };

  interface Cell {
    id: number; mode: Mode; price: number; haggle: boolean; item: Thing | null;
    ft: boolean; parts: Record<PartKey, number>; radar: boolean;
    give: Thing[]; want: Thing[]; extra: Extra; extraSum: number;
  }
  const MODE: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Сдам', swap: 'Обмен' };
  const MODE_LINE: Record<Mode, string> = { sell: 'Продам', buy: 'Куплю', rent: 'Сдам в аренду', swap: 'Обменяю' };
  
  const noParts = (): Record<PartKey, number> => ({ engine: 0, brakes: 0, susp: 0, trans: 0, tires: 0 });
  const blank = (id: number): Cell => ({ id, mode: 'sell', price: 0, haggle: false, item: null, ft: false, parts: noParts(), radar: false, give: [], want: [], extra: 'none', extraSum: 0 });
  let seq = 3;
  let cells = $state<Cell[]>([blank(1)]);
  let accent = $state<string>('#ffc300');
    let nick = $state('');
  let phone = $state('');
  let discord = $state('');
  let show = $state({ nick: true, phone: true, discord: true });
  let size = $state<'1080' | '1440' | '4k'>('1080');
  let orient = $state<'v' | 'h'>('v');
  // Значки контактов: Discord — официальный знак (пакет simple-icons, CC0), телефон — Material Design Icons (Apache-2.0)
  const I_DISCORD = 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z';
  const I_PHONE = 'M6.62,10.79C8.06,13.62 10.38,15.94 13.21,17.38L15.41,15.18C15.69,14.9 16.08,14.82 16.43,14.93C17.55,15.3 18.75,15.5 20,15.5A1,1 0 0,1 21,16.5V20A1,1 0 0,1 20,21A17,17 0 0,1 3,4A1,1 0 0,1 4,3H7.5A1,1 0 0,1 8.5,4C8.5,5.25 8.7,6.45 9.07,7.57C9.18,7.92 9.1,8.31 8.82,8.59L6.62,10.79Z';
  // Баннер рисуется в своей ширине (как при сохранении) и уменьшается под окно
  let stageW = $state(0);
  // Ширина баннера — по лотам: машина и обмен занимают 2 колонки, остальное 1. Мало лотов — баннер уже, без пустых полей
  const FULL_W = $derived(orient === 'h' ? 1760 : 960);
  const COLS = $derived(orient === 'h' ? 6 : 4);
  const units = $derived(cells.reduce((n, c) => n + (isCar(c) || c.mode === 'swap' ? 2 : 1), 0));
  const perRow = $derived(Math.max(1, Math.min(COLS, units)));
  const COL_W = $derived((FULL_W - 44 - (COLS - 1) * 10) / COLS);
  const BW = $derived(Math.round(Math.max(orient === 'h' ? 700 : 520, Math.min(FULL_W, 44 + perRow * COL_W + (perRow - 1) * 10))));
  // Узкий баннер: контакты под ником; знак NOVA HELPER сверху только у широкого горизонтального
  const narrow = $derived(BW < (orient === 'h' ? 1100 : 760));
  const brandTop = $derived(orient === 'h' && !narrow);
  let capturing = $state(false);
  const fit = $derived(capturing || !stageW ? 1 : Math.min(1, (stageW - 40) / BW));
  // Оформление: рисунок в карточках (маска + свой цвет), фактура фона баннера, цвет надписей
  const svg = (w: number, h: number, body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;
  const SW = ['#ffc300', '#ff8a3d', '#ff4d5e', '#2ee59d', '#3ea6ff', '#b07cff', '#e8e8ec'];
  const MOTIFS = [
    { id: 'poly', n: 'Грани', at: 'right top' },
    { id: 'silk', n: 'Шёлк', at: 'center bottom' },
    { id: 'topo', n: 'Рельеф', at: 'right bottom' },
    { id: 'speed', n: 'Скорость', at: 'right center' },
    { id: 'dots', n: 'Растр', at: 'right top' },
    { id: 'corner', n: 'Свет из угла', at: '' },
    { id: 'none', n: 'Без рисунка', at: '' },
  ] as const;
  // Рисунок карточки: непрозрачное в SVG = видимая часть, цвет даёт CSS
  const MASK: Record<string, string> = {
    silk: svg(600, 600, "<defs><linearGradient id='gw' x2='0' y2='1'><stop offset='0'/><stop offset='1' stop-opacity='.15'/></linearGradient></defs><path d='M0 600 L0 330.0 L10 337.7 L20 345.2 L30 352.2 L40 358.6 L50 364.2 L60 368.9 L70 372.5 L80 375.1 L90 376.5 L100 376.9 L110 376.3 L120 374.9 L130 372.7 L140 369.9 L150 366.7 L160 363.3 L170 359.9 L180 356.6 L190 353.5 L200 350.9 L210 348.8 L220 347.2 L230 346.1 L240 345.6 L250 345.6 L260 345.9 L270 346.4 L280 347.0 L290 347.6 L300 347.9 L310 347.9 L320 347.3 L330 346.1 L340 344.2 L350 341.5 L360 338.0 L370 333.7 L380 328.7 L390 323.1 L400 317.1 L410 310.7 L420 304.2 L430 297.8 L440 291.8 L450 286.2 L460 281.3 L470 277.4 L480 274.4 L490 272.6 L500 272.0 L510 272.6 L520 274.4 L530 277.4 L540 281.3 L550 286.2 L560 291.8 L570 297.8 L580 304.2 L590 310.7 L600 317.1 L600 600Z' fill='url(#gw)' fill-opacity='0.18'/><path d='M0 330.0 L10 337.7 L20 345.2 L30 352.2 L40 358.6 L50 364.2 L60 368.9 L70 372.5 L80 375.1 L90 376.5 L100 376.9 L110 376.3 L120 374.9 L130 372.7 L140 369.9 L150 366.7 L160 363.3 L170 359.9 L180 356.6 L190 353.5 L200 350.9 L210 348.8 L220 347.2 L230 346.1 L240 345.6 L250 345.6 L260 345.9 L270 346.4 L280 347.0 L290 347.6 L300 347.9 L310 347.9 L320 347.3 L330 346.1 L340 344.2 L350 341.5 L360 338.0 L370 333.7 L380 328.7 L390 323.1 L400 317.1 L410 310.7 L420 304.2 L430 297.8 L440 291.8 L450 286.2 L460 281.3 L470 277.4 L480 274.4 L490 272.6 L500 272.0 L510 272.6 L520 274.4 L530 277.4 L540 281.3 L550 286.2 L560 291.8 L570 297.8 L580 304.2 L590 310.7 L600 317.1' fill='none' stroke='#000' stroke-opacity='0.5' stroke-width='1.6'/><path d='M0 600 L0 418.3 L10 422.6 L20 425.7 L30 427.6 L40 428.3 L50 427.9 L60 426.5 L70 424.2 L80 421.1 L90 417.5 L100 413.5 L110 409.3 L120 405.0 L130 401.0 L140 397.2 L150 393.8 L160 391.0 L170 388.7 L180 386.9 L190 385.6 L200 384.8 L210 384.3 L220 384.0 L230 383.8 L240 383.5 L250 383.0 L260 382.1 L270 380.7 L280 378.7 L290 376.0 L300 372.6 L310 368.5 L320 363.8 L330 358.4 L340 352.6 L350 346.4 L360 340.2 L370 334.0 L380 328.0 L390 322.6 L400 317.8 L410 313.8 L420 310.9 L430 309.1 L440 308.6 L450 309.3 L460 311.2 L470 314.4 L480 318.7 L490 324.0 L500 330.1 L510 336.9 L520 344.1 L530 351.4 L540 358.8 L550 366.0 L560 372.7 L570 378.9 L580 384.3 L590 389.0 L600 392.7 L600 600Z' fill='url(#gw)' fill-opacity='0.31'/><path d='M0 418.3 L10 422.6 L20 425.7 L30 427.6 L40 428.3 L50 427.9 L60 426.5 L70 424.2 L80 421.1 L90 417.5 L100 413.5 L110 409.3 L120 405.0 L130 401.0 L140 397.2 L150 393.8 L160 391.0 L170 388.7 L180 386.9 L190 385.6 L200 384.8 L210 384.3 L220 384.0 L230 383.8 L240 383.5 L250 383.0 L260 382.1 L270 380.7 L280 378.7 L290 376.0 L300 372.6 L310 368.5 L320 363.8 L330 358.4 L340 352.6 L350 346.4 L360 340.2 L370 334.0 L380 328.0 L390 322.6 L400 317.8 L410 313.8 L420 310.9 L430 309.1 L440 308.6 L450 309.3 L460 311.2 L470 314.4 L480 318.7 L490 324.0 L500 330.1 L510 336.9 L520 344.1 L530 351.4 L540 358.8 L550 366.0 L560 372.7 L570 378.9 L580 384.3 L590 389.0 L600 392.7' fill='none' stroke='#000' stroke-opacity='0.58' stroke-width='1.6'/><path d='M0 600 L0 477.7 L10 475.1 L20 471.7 L30 467.5 L40 462.8 L50 457.7 L60 452.5 L70 447.3 L80 442.3 L90 437.6 L100 433.4 L110 429.8 L120 426.7 L130 424.1 L140 422.1 L150 420.5 L160 419.3 L170 418.3 L180 417.3 L190 416.3 L200 415.1 L210 413.6 L220 411.5 L230 409.0 L240 405.8 L250 402.0 L260 397.6 L270 392.7 L280 387.3 L290 381.6 L300 375.8 L310 370.0 L320 364.4 L330 359.3 L340 354.8 L350 351.1 L360 348.4 L370 346.8 L380 346.5 L390 347.4 L400 349.6 L410 353.1 L420 357.8 L430 363.6 L440 370.3 L450 377.7 L460 385.7 L470 393.9 L480 402.2 L490 410.4 L500 418.2 L510 425.4 L520 432.0 L530 437.7 L540 442.5 L550 446.4 L560 449.3 L570 451.2 L580 452.4 L590 452.8 L600 452.7 L600 600Z' fill='url(#gw)' fill-opacity='0.44'/><path d='M0 477.7 L10 475.1 L20 471.7 L30 467.5 L40 462.8 L50 457.7 L60 452.5 L70 447.3 L80 442.3 L90 437.6 L100 433.4 L110 429.8 L120 426.7 L130 424.1 L140 422.1 L150 420.5 L160 419.3 L170 418.3 L180 417.3 L190 416.3 L200 415.1 L210 413.6 L220 411.5 L230 409.0 L240 405.8 L250 402.0 L260 397.6 L270 392.7 L280 387.3 L290 381.6 L300 375.8 L310 370.0 L320 364.4 L330 359.3 L340 354.8 L350 351.1 L360 348.4 L370 346.8 L380 346.5 L390 347.4 L400 349.6 L410 353.1 L420 357.8 L430 363.6 L440 370.3 L450 377.7 L460 385.7 L470 393.9 L480 402.2 L490 410.4 L500 418.2 L510 425.4 L520 432.0 L530 437.7 L540 442.5 L550 446.4 L560 449.3 L570 451.2 L580 452.4 L590 452.8 L600 452.7' fill='none' stroke='#000' stroke-opacity='0.66' stroke-width='1.6'/><path d='M0 600 L0 498.6 L10 492.2 L20 486.0 L30 480.0 L40 474.4 L50 469.3 L60 464.9 L70 461.0 L80 457.8 L90 455.1 L100 452.9 L110 451.1 L120 449.5 L130 448.0 L140 446.5 L150 444.9 L160 442.9 L170 440.5 L180 437.7 L190 434.4 L200 430.6 L210 426.2 L220 421.5 L230 416.5 L240 411.3 L250 406.2 L260 401.2 L270 396.6 L280 392.7 L290 389.4 L300 387.2 L310 386.0 L320 386.0 L330 387.3 L340 389.9 L350 393.8 L360 398.9 L370 405.2 L380 412.4 L390 420.5 L400 429.1 L410 438.2 L420 447.3 L430 456.4 L440 465.2 L450 473.5 L460 481.0 L470 487.7 L480 493.4 L490 498.0 L500 501.7 L510 504.2 L520 505.8 L530 506.4 L540 506.3 L550 505.6 L560 504.4 L570 502.9 L580 501.2 L590 499.6 L600 498.0 L600 600Z' fill='url(#gw)' fill-opacity='0.57'/><path d='M0 498.6 L10 492.2 L20 486.0 L30 480.0 L40 474.4 L50 469.3 L60 464.9 L70 461.0 L80 457.8 L90 455.1 L100 452.9 L110 451.1 L120 449.5 L130 448.0 L140 446.5 L150 444.9 L160 442.9 L170 440.5 L180 437.7 L190 434.4 L200 430.6 L210 426.2 L220 421.5 L230 416.5 L240 411.3 L250 406.2 L260 401.2 L270 396.6 L280 392.7 L290 389.4 L300 387.2 L310 386.0 L320 386.0 L330 387.3 L340 389.9 L350 393.8 L360 398.9 L370 405.2 L380 412.4 L390 420.5 L400 429.1 L410 438.2 L420 447.3 L430 456.4 L440 465.2 L450 473.5 L460 481.0 L470 487.7 L480 493.4 L490 498.0 L500 501.7 L510 504.2 L520 505.8 L530 506.4 L540 506.3 L550 505.6 L560 504.4 L570 502.9 L580 501.2 L590 499.6 L600 498.0' fill='none' stroke='#000' stroke-opacity='0.74' stroke-width='1.6'/><path d='M0 600 L0 501.5 L10 496.3 L20 491.9 L30 488.1 L40 484.9 L50 482.3 L60 480.1 L70 478.3 L80 476.6 L90 474.9 L100 473.1 L110 471.1 L120 468.7 L130 466.0 L140 462.9 L150 459.4 L160 455.6 L170 451.4 L180 447.2 L190 442.9 L200 438.8 L210 435.0 L220 431.7 L230 429.2 L240 427.5 L250 426.9 L260 427.4 L270 429.2 L280 432.2 L290 436.6 L300 442.1 L310 448.9 L320 456.7 L330 465.3 L340 474.6 L350 484.3 L360 494.2 L370 504.1 L380 513.7 L390 522.8 L400 531.1 L410 538.6 L420 545.1 L430 550.5 L440 554.6 L450 557.6 L460 559.5 L470 560.3 L480 560.1 L490 559.1 L500 557.4 L510 555.3 L520 552.8 L530 550.2 L540 547.6 L550 545.1 L560 542.8 L570 540.8 L580 539.1 L590 537.8 L600 536.7 L600 600Z' fill='url(#gw)' fill-opacity='0.7'/><path d='M0 501.5 L10 496.3 L20 491.9 L30 488.1 L40 484.9 L50 482.3 L60 480.1 L70 478.3 L80 476.6 L90 474.9 L100 473.1 L110 471.1 L120 468.7 L130 466.0 L140 462.9 L150 459.4 L160 455.6 L170 451.4 L180 447.2 L190 442.9 L200 438.8 L210 435.0 L220 431.7 L230 429.2 L240 427.5 L250 426.9 L260 427.4 L270 429.2 L280 432.2 L290 436.6 L300 442.1 L310 448.9 L320 456.7 L330 465.3 L340 474.6 L350 484.3 L360 494.2 L370 504.1 L380 513.7 L390 522.8 L400 531.1 L410 538.6 L420 545.1 L430 550.5 L440 554.6 L450 557.6 L460 559.5 L470 560.3 L480 560.1 L490 559.1 L500 557.4 L510 555.3 L520 552.8 L530 550.2 L540 547.6 L550 545.1 L560 542.8 L570 540.8 L580 539.1 L590 537.8 L600 536.7' fill='none' stroke='#000' stroke-opacity='0.82' stroke-width='1.6'/><path d='M0 600 L0 509.6 L10 507.4 L20 505.5 L30 503.9 L40 502.4 L50 500.8 L60 499.2 L70 497.2 L80 495.0 L90 492.5 L100 489.8 L110 486.7 L120 483.6 L130 480.4 L140 477.3 L150 474.6 L160 472.2 L170 470.6 L180 469.7 L190 469.7 L200 470.9 L210 473.2 L220 476.8 L230 481.6 L240 487.6 L250 494.8 L260 503.1 L270 512.2 L280 522.0 L290 532.2 L300 542.8 L310 553.3 L320 563.5 L330 573.2 L340 582.3 L350 590.4 L360 597.4 L370 603.3 L380 607.9 L390 611.2 L400 613.2 L410 613.9 L420 613.6 L430 612.2 L440 610.0 L450 607.1 L460 603.7 L470 600.0 L480 596.1 L490 592.3 L500 588.5 L510 585.1 L520 581.9 L530 579.0 L540 576.5 L550 574.3 L560 572.3 L570 570.3 L580 568.4 L590 566.3 L600 563.9 L600 600Z' fill='url(#gw)' fill-opacity='0.83'/><path d='M0 509.6 L10 507.4 L20 505.5 L30 503.9 L40 502.4 L50 500.8 L60 499.2 L70 497.2 L80 495.0 L90 492.5 L100 489.8 L110 486.7 L120 483.6 L130 480.4 L140 477.3 L150 474.6 L160 472.2 L170 470.6 L180 469.7 L190 469.7 L200 470.9 L210 473.2 L220 476.8 L230 481.6 L240 487.6 L250 494.8 L260 503.1 L270 512.2 L280 522.0 L290 532.2 L300 542.8 L310 553.3 L320 563.5 L330 573.2 L340 582.3 L350 590.4 L360 597.4 L370 603.3 L380 607.9 L390 611.2 L400 613.2 L410 613.9 L420 613.6 L430 612.2 L440 610.0 L450 607.1 L460 603.7 L470 600.0 L480 596.1 L490 592.3 L500 588.5 L510 585.1 L520 581.9 L530 579.0 L540 576.5 L550 574.3 L560 572.3 L570 570.3 L580 568.4 L590 566.3 L600 563.9' fill='none' stroke='#000' stroke-opacity='0.9' stroke-width='1.6'/>"),
    poly: svg(600, 600, "<path d='M0.0 0.0L45.1 0.0L0.0 58.4Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M45.1 0.0L63.6 46.6L0.0 58.4Z' fill-opacity='0.08' stroke='#000' stroke-opacity='0.13' stroke-width='.8'/><path d='M0.0 58.4L63.6 46.6L47.6 129.8Z' fill-opacity='0.05' stroke='#000' stroke-opacity='0.08' stroke-width='.8'/><path d='M0.0 58.4L47.6 129.8L0.0 117.0Z' fill-opacity='0.03' stroke='#000' stroke-opacity='0.06' stroke-width='.8'/><path d='M47.6 129.8L81.9 182.4L0.0 207.0Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M0.0 207.0L81.9 182.4L53.8 272.6Z' fill-opacity='0.04' stroke='#000' stroke-opacity='0.06' stroke-width='.8'/><path d='M45.1 0.0L124.4 0.0L148.1 51.8Z' fill-opacity='0.13' stroke='#000' stroke-opacity='0.2' stroke-width='.8'/><path d='M45.1 0.0L148.1 51.8L63.6 46.6Z' fill-opacity='0.07' stroke='#000' stroke-opacity='0.11' stroke-width='.8'/><path d='M63.6 46.6L148.1 51.8L47.6 129.8Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M148.1 51.8L137.1 139.8L47.6 129.8Z' fill-opacity='0.11' stroke='#000' stroke-opacity='0.17' stroke-width='.8'/><path d='M47.6 129.8L137.1 139.8L127.4 202.2Z' fill-opacity='0.09' stroke='#000' stroke-opacity='0.14' stroke-width='.8'/><path d='M47.6 129.8L127.4 202.2L81.9 182.4Z' fill-opacity='0.11' stroke='#000' stroke-opacity='0.18' stroke-width='.8'/><path d='M81.9 182.4L127.4 202.2L53.8 272.6Z' fill-opacity='0.11' stroke='#000' stroke-opacity='0.18' stroke-width='.8'/><path d='M127.4 202.2L112.9 246.1L53.8 272.6Z' fill-opacity='0.07' stroke='#000' stroke-opacity='0.12' stroke-width='.8'/><path d='M53.8 272.6L112.9 246.1L119.6 341.8Z' fill-opacity='0.08' stroke='#000' stroke-opacity='0.12' stroke-width='.8'/><path d='M53.8 272.6L119.6 341.8L87.6 336.9Z' fill-opacity='0.04' stroke='#000' stroke-opacity='0.07' stroke-width='.8'/><path d='M124.4 0.0L188.1 0.0L148.1 51.8Z' fill-opacity='0.26' stroke='#000' stroke-opacity='0.42' stroke-width='.8'/><path d='M188.1 0.0L203.5 67.8L148.1 51.8Z' fill-opacity='0.22' stroke='#000' stroke-opacity='0.35' stroke-width='.8'/><path d='M148.1 51.8L203.5 67.8L217.5 144.0Z' fill-opacity='0.26' stroke='#000' stroke-opacity='0.41' stroke-width='.8'/><path d='M148.1 51.8L217.5 144.0L137.1 139.8Z' fill-opacity='0.25' stroke='#000' stroke-opacity='0.4' stroke-width='.8'/><path d='M137.1 139.8L217.5 144.0L127.4 202.2Z' fill-opacity='0.1' stroke='#000' stroke-opacity='0.17' stroke-width='.8'/><path d='M217.5 144.0L190.1 222.4L127.4 202.2Z' fill-opacity='0.21' stroke='#000' stroke-opacity='0.33' stroke-width='.8'/><path d='M127.4 202.2L190.1 222.4L182.2 262.8Z' fill-opacity='0.21' stroke='#000' stroke-opacity='0.33' stroke-width='.8'/><path d='M127.4 202.2L182.2 262.8L112.9 246.1Z' fill-opacity='0.15' stroke='#000' stroke-opacity='0.25' stroke-width='.8'/><path d='M112.9 246.1L182.2 262.8L119.6 341.8Z' fill-opacity='0.12' stroke='#000' stroke-opacity='0.19' stroke-width='.8'/><path d='M182.2 262.8L212.0 317.1L119.6 341.8Z' fill-opacity='0.11' stroke='#000' stroke-opacity='0.17' stroke-width='.8'/><path d='M119.6 341.8L212.0 317.1L199.5 378.5Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M119.6 341.8L199.5 378.5L130.0 391.3Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M199.5 378.5L207.9 479.0L137.3 464.5Z' fill-opacity='0.03' stroke='#000' stroke-opacity='0.05' stroke-width='.8'/><path d='M188.1 0.0L275.8 0.0L271.1 70.4Z' fill-opacity='0.36' stroke='#000' stroke-opacity='0.57' stroke-width='.8'/><path d='M188.1 0.0L271.1 70.4L203.5 67.8Z' fill-opacity='0.18' stroke='#000' stroke-opacity='0.29' stroke-width='.8'/><path d='M203.5 67.8L271.1 70.4L217.5 144.0Z' fill-opacity='0.17' stroke='#000' stroke-opacity='0.27' stroke-width='.8'/><path d='M271.1 70.4L264.6 149.2L217.5 144.0Z' fill-opacity='0.19' stroke='#000' stroke-opacity='0.3' stroke-width='.8'/><path d='M217.5 144.0L264.6 149.2L287.4 198.8Z' fill-opacity='0.37' stroke='#000' stroke-opacity='0.59' stroke-width='.8'/><path d='M217.5 144.0L287.4 198.8L190.1 222.4Z' fill-opacity='0.3' stroke='#000' stroke-opacity='0.48' stroke-width='.8'/><path d='M190.1 222.4L287.4 198.8L182.2 262.8Z' fill-opacity='0.13' stroke='#000' stroke-opacity='0.21' stroke-width='.8'/><path d='M287.4 198.8L274.3 246.2L182.2 262.8Z' fill-opacity='0.29' stroke='#000' stroke-opacity='0.46' stroke-width='.8'/><path d='M182.2 262.8L274.3 246.2L276.1 340.2Z' fill-opacity='0.27' stroke='#000' stroke-opacity='0.44' stroke-width='.8'/><path d='M182.2 262.8L276.1 340.2L212.0 317.1Z' fill-opacity='0.18' stroke='#000' stroke-opacity='0.28' stroke-width='.8'/><path d='M212.0 317.1L276.1 340.2L199.5 378.5Z' fill-opacity='0.11' stroke='#000' stroke-opacity='0.18' stroke-width='.8'/><path d='M276.1 340.2L289.7 415.0L199.5 378.5Z' fill-opacity='0.13' stroke='#000' stroke-opacity='0.21' stroke-width='.8'/><path d='M199.5 378.5L289.7 415.0L256.6 461.3Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.09' stroke-width='.8'/><path d='M275.8 0.0L317.8 0.0L271.1 70.4Z' fill-opacity='0.32' stroke='#000' stroke-opacity='0.51' stroke-width='.8'/><path d='M317.8 0.0L315.5 46.1L271.1 70.4Z' fill-opacity='0.48' stroke='#000' stroke-opacity='0.77' stroke-width='.8'/><path d='M271.1 70.4L315.5 46.1L345.9 116.0Z' fill-opacity='0.47' stroke='#000' stroke-opacity='0.74' stroke-width='.8'/><path d='M271.1 70.4L345.9 116.0L264.6 149.2Z' fill-opacity='0.24' stroke='#000' stroke-opacity='0.38' stroke-width='.8'/><path d='M264.6 149.2L345.9 116.0L287.4 198.8Z' fill-opacity='0.24' stroke='#000' stroke-opacity='0.38' stroke-width='.8'/><path d='M345.9 116.0L321.6 194.9L287.4 198.8Z' fill-opacity='0.26' stroke='#000' stroke-opacity='0.41' stroke-width='.8'/><path d='M287.4 198.8L321.6 194.9L350.7 247.1Z' fill-opacity='0.22' stroke='#000' stroke-opacity='0.36' stroke-width='.8'/><path d='M287.4 198.8L350.7 247.1L274.3 246.2Z' fill-opacity='0.3' stroke='#000' stroke-opacity='0.47' stroke-width='.8'/><path d='M274.3 246.2L350.7 247.1L276.1 340.2Z' fill-opacity='0.18' stroke='#000' stroke-opacity='0.29' stroke-width='.8'/><path d='M350.7 247.1L331.0 335.6L276.1 340.2Z' fill-opacity='0.21' stroke='#000' stroke-opacity='0.34' stroke-width='.8'/><path d='M276.1 340.2L331.0 335.6L351.2 414.9Z' fill-opacity='0.12' stroke='#000' stroke-opacity='0.19' stroke-width='.8'/><path d='M276.1 340.2L351.2 414.9L289.7 415.0Z' fill-opacity='0.21' stroke='#000' stroke-opacity='0.34' stroke-width='.8'/><path d='M289.7 415.0L351.2 414.9L256.6 461.3Z' fill-opacity='0.1' stroke='#000' stroke-opacity='0.15' stroke-width='.8'/><path d='M351.2 414.9L350.3 456.3L256.6 461.3Z' fill-opacity='0.11' stroke='#000' stroke-opacity='0.17' stroke-width='.8'/><path d='M256.6 461.3L350.3 456.3L329.4 526.7Z' fill-opacity='0.08' stroke='#000' stroke-opacity='0.13' stroke-width='.8'/><path d='M256.6 461.3L329.4 526.7L274.5 511.1Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M317.8 0.0L421.4 0.0L383.7 51.6Z' fill-opacity='0.43' stroke='#000' stroke-opacity='0.69' stroke-width='.8'/><path d='M317.8 0.0L383.7 51.6L315.5 46.1Z' fill-opacity='0.41' stroke='#000' stroke-opacity='0.65' stroke-width='.8'/><path d='M315.5 46.1L383.7 51.6L345.9 116.0Z' fill-opacity='0.4' stroke='#000' stroke-opacity='0.65' stroke-width='.8'/><path d='M383.7 51.6L387.5 120.9L345.9 116.0Z' fill-opacity='0.22' stroke='#000' stroke-opacity='0.35' stroke-width='.8'/><path d='M345.9 116.0L387.5 120.9L399.3 204.2Z' fill-opacity='0.37' stroke='#000' stroke-opacity='0.59' stroke-width='.8'/><path d='M345.9 116.0L399.3 204.2L321.6 194.9Z' fill-opacity='0.25' stroke='#000' stroke-opacity='0.39' stroke-width='.8'/><path d='M321.6 194.9L399.3 204.2L350.7 247.1Z' fill-opacity='0.17' stroke='#000' stroke-opacity='0.27' stroke-width='.8'/><path d='M399.3 204.2L388.9 243.5L350.7 247.1Z' fill-opacity='0.43' stroke='#000' stroke-opacity='0.69' stroke-width='.8'/><path d='M350.7 247.1L388.9 243.5L396.2 327.2Z' fill-opacity='0.2' stroke='#000' stroke-opacity='0.33' stroke-width='.8'/><path d='M350.7 247.1L396.2 327.2L331.0 335.6Z' fill-opacity='0.25' stroke='#000' stroke-opacity='0.41' stroke-width='.8'/><path d='M331.0 335.6L396.2 327.2L351.2 414.9Z' fill-opacity='0.26' stroke='#000' stroke-opacity='0.41' stroke-width='.8'/><path d='M396.2 327.2L403.1 421.1L351.2 414.9Z' fill-opacity='0.21' stroke='#000' stroke-opacity='0.34' stroke-width='.8'/><path d='M351.2 414.9L403.1 421.1L408.9 467.4Z' fill-opacity='0.13' stroke='#000' stroke-opacity='0.21' stroke-width='.8'/><path d='M351.2 414.9L408.9 467.4L350.3 456.3Z' fill-opacity='0.14' stroke='#000' stroke-opacity='0.22' stroke-width='.8'/><path d='M350.3 456.3L408.9 467.4L329.4 526.7Z' fill-opacity='0.1' stroke='#000' stroke-opacity='0.17' stroke-width='.8'/><path d='M408.9 467.4L405.5 541.6L329.4 526.7Z' fill-opacity='0.1' stroke='#000' stroke-opacity='0.16' stroke-width='.8'/><path d='M421.4 0.0L485.3 0.0L383.7 51.6Z' fill-opacity='0.37' stroke='#000' stroke-opacity='0.6' stroke-width='.8'/><path d='M485.3 0.0L479.7 84.1L383.7 51.6Z' fill-opacity='0.4' stroke='#000' stroke-opacity='0.64' stroke-width='.8'/><path d='M383.7 51.6L479.7 84.1L480.6 128.3Z' fill-opacity='0.61' stroke='#000' stroke-opacity='0.98' stroke-width='.8'/><path d='M383.7 51.6L480.6 128.3L387.5 120.9Z' fill-opacity='0.46' stroke='#000' stroke-opacity='0.73' stroke-width='.8'/><path d='M387.5 120.9L480.6 128.3L399.3 204.2Z' fill-opacity='0.45' stroke='#000' stroke-opacity='0.72' stroke-width='.8'/><path d='M480.6 128.3L462.0 181.5L399.3 204.2Z' fill-opacity='0.54' stroke='#000' stroke-opacity='0.86' stroke-width='.8'/><path d='M399.3 204.2L462.0 181.5L472.9 246.2Z' fill-opacity='0.55' stroke='#000' stroke-opacity='0.88' stroke-width='.8'/><path d='M399.3 204.2L472.9 246.2L388.9 243.5Z' fill-opacity='0.34' stroke='#000' stroke-opacity='0.55' stroke-width='.8'/><path d='M388.9 243.5L472.9 246.2L396.2 327.2Z' fill-opacity='0.36' stroke='#000' stroke-opacity='0.58' stroke-width='.8'/><path d='M472.9 246.2L446.5 319.7L396.2 327.2Z' fill-opacity='0.31' stroke='#000' stroke-opacity='0.5' stroke-width='.8'/><path d='M396.2 327.2L446.5 319.7L450.9 392.5Z' fill-opacity='0.27' stroke='#000' stroke-opacity='0.42' stroke-width='.8'/><path d='M396.2 327.2L450.9 392.5L403.1 421.1Z' fill-opacity='0.26' stroke='#000' stroke-opacity='0.42' stroke-width='.8'/><path d='M403.1 421.1L450.9 392.5L408.9 467.4Z' fill-opacity='0.17' stroke='#000' stroke-opacity='0.27' stroke-width='.8'/><path d='M450.9 392.5L445.8 443.3L408.9 467.4Z' fill-opacity='0.18' stroke='#000' stroke-opacity='0.29' stroke-width='.8'/><path d='M408.9 467.4L445.8 443.3L450.4 514.7Z' fill-opacity='0.13' stroke='#000' stroke-opacity='0.21' stroke-width='.8'/><path d='M408.9 467.4L450.4 514.7L405.5 541.6Z' fill-opacity='0.14' stroke='#000' stroke-opacity='0.22' stroke-width='.8'/><path d='M405.5 541.6L450.4 514.7L379.2 600.0Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M450.4 514.7L460.3 600.0L379.2 600.0Z' fill-opacity='0.05' stroke='#000' stroke-opacity='0.08' stroke-width='.8'/><path d='M485.3 0.0L511.2 0.0L550.8 72.0Z' fill-opacity='0.83' stroke='#000' stroke-opacity='1' stroke-width='.8'/><path d='M485.3 0.0L550.8 72.0L479.7 84.1Z' fill-opacity='0.43' stroke='#000' stroke-opacity='0.69' stroke-width='.8'/><path d='M479.7 84.1L550.8 72.0L480.6 128.3Z' fill-opacity='0.56' stroke='#000' stroke-opacity='0.9' stroke-width='.8'/><path d='M550.8 72.0L516.9 121.8L480.6 128.3Z' fill-opacity='0.75' stroke='#000' stroke-opacity='1' stroke-width='.8'/><path d='M480.6 128.3L516.9 121.8L526.2 193.7Z' fill-opacity='0.65' stroke='#000' stroke-opacity='1' stroke-width='.8'/><path d='M480.6 128.3L526.2 193.7L462.0 181.5Z' fill-opacity='0.3' stroke='#000' stroke-opacity='0.48' stroke-width='.8'/><path d='M462.0 181.5L526.2 193.7L472.9 246.2Z' fill-opacity='0.27' stroke='#000' stroke-opacity='0.43' stroke-width='.8'/><path d='M526.2 193.7L515.7 283.0L472.9 246.2Z' fill-opacity='0.38' stroke='#000' stroke-opacity='0.6' stroke-width='.8'/><path d='M472.9 246.2L515.7 283.0L556.3 331.7Z' fill-opacity='0.21' stroke='#000' stroke-opacity='0.33' stroke-width='.8'/><path d='M472.9 246.2L556.3 331.7L446.5 319.7Z' fill-opacity='0.25' stroke='#000' stroke-opacity='0.4' stroke-width='.8'/><path d='M446.5 319.7L556.3 331.7L450.9 392.5Z' fill-opacity='0.17' stroke='#000' stroke-opacity='0.27' stroke-width='.8'/><path d='M556.3 331.7L532.6 380.7L450.9 392.5Z' fill-opacity='0.31' stroke='#000' stroke-opacity='0.5' stroke-width='.8'/><path d='M450.9 392.5L532.6 380.7L514.8 459.3Z' fill-opacity='0.28' stroke='#000' stroke-opacity='0.45' stroke-width='.8'/><path d='M450.9 392.5L514.8 459.3L445.8 443.3Z' fill-opacity='0.27' stroke='#000' stroke-opacity='0.42' stroke-width='.8'/><path d='M445.8 443.3L514.8 459.3L450.4 514.7Z' fill-opacity='0.1' stroke='#000' stroke-opacity='0.16' stroke-width='.8'/><path d='M514.8 459.3L522.4 548.7L450.4 514.7Z' fill-opacity='0.14' stroke='#000' stroke-opacity='0.23' stroke-width='.8'/><path d='M450.4 514.7L522.4 548.7L517.5 600.0Z' fill-opacity='0.08' stroke='#000' stroke-opacity='0.13' stroke-width='.8'/><path d='M450.4 514.7L517.5 600.0L460.3 600.0Z' fill-opacity='0.03' stroke='#000' stroke-opacity='0.05' stroke-width='.8'/><path d='M511.2 0.0L600.0 0.0L550.8 72.0Z' fill-opacity='0.85' stroke='#000' stroke-opacity='1' stroke-width='.8'/><path d='M600.0 0.0L600.0 44.4L550.8 72.0Z' fill-opacity='0.91' stroke='#000' stroke-opacity='1' stroke-width='.8'/><path d='M550.8 72.0L600.0 44.4L600.0 154.4Z' fill-opacity='0.42' stroke='#000' stroke-opacity='0.67' stroke-width='.8'/><path d='M550.8 72.0L600.0 154.4L516.9 121.8Z' fill-opacity='0.78' stroke='#000' stroke-opacity='1' stroke-width='.8'/><path d='M516.9 121.8L600.0 154.4L526.2 193.7Z' fill-opacity='0.45' stroke='#000' stroke-opacity='0.72' stroke-width='.8'/><path d='M600.0 154.4L600.0 201.3L526.2 193.7Z' fill-opacity='0.47' stroke='#000' stroke-opacity='0.75' stroke-width='.8'/><path d='M526.2 193.7L600.0 201.3L600.0 250.2Z' fill-opacity='0.65' stroke='#000' stroke-opacity='1' stroke-width='.8'/><path d='M526.2 193.7L600.0 250.2L515.7 283.0Z' fill-opacity='0.54' stroke='#000' stroke-opacity='0.86' stroke-width='.8'/><path d='M515.7 283.0L600.0 250.2L556.3 331.7Z' fill-opacity='0.24' stroke='#000' stroke-opacity='0.39' stroke-width='.8'/><path d='M600.0 250.2L600.0 335.3L556.3 331.7Z' fill-opacity='0.32' stroke='#000' stroke-opacity='0.52' stroke-width='.8'/><path d='M556.3 331.7L600.0 335.3L600.0 377.9Z' fill-opacity='0.31' stroke='#000' stroke-opacity='0.49' stroke-width='.8'/><path d='M556.3 331.7L600.0 377.9L532.6 380.7Z' fill-opacity='0.24' stroke='#000' stroke-opacity='0.38' stroke-width='.8'/><path d='M532.6 380.7L600.0 377.9L514.8 459.3Z' fill-opacity='0.17' stroke='#000' stroke-opacity='0.27' stroke-width='.8'/><path d='M600.0 377.9L600.0 468.0L514.8 459.3Z' fill-opacity='0.17' stroke='#000' stroke-opacity='0.27' stroke-width='.8'/><path d='M514.8 459.3L600.0 468.0L600.0 555.7Z' fill-opacity='0.18' stroke='#000' stroke-opacity='0.28' stroke-width='.8'/><path d='M514.8 459.3L600.0 555.7L522.4 548.7Z' fill-opacity='0.06' stroke='#000' stroke-opacity='0.1' stroke-width='.8'/><path d='M522.4 548.7L600.0 555.7L517.5 600.0Z' fill-opacity='0.07' stroke='#000' stroke-opacity='0.11' stroke-width='.8'/><path d='M600.0 555.7L600.0 600.0L517.5 600.0Z' fill-opacity='0.04' stroke='#000' stroke-opacity='0.07' stroke-width='.8'/>"),
    topo: svg(600, 600, "<path d='M500.7 470.0 L501.7 472.2 L502.5 474.6 L502.7 477.0 L502.3 479.4 L501.2 481.6 L499.4 483.6 L497.0 485.1 L494.2 486.2 L491.2 487.0 L488.2 487.4 L485.5 487.7 L482.9 487.9 L480.7 488.3 L478.6 488.9 L476.6 489.6 L474.5 490.5 L472.4 491.5 L470.0 492.4 L467.5 493.0 L464.8 493.4 L462.2 493.4 L459.5 493.1 L456.9 492.4 L454.4 491.6 L452.0 490.5 L449.7 489.4 L447.4 488.1 L445.1 486.7 L442.9 485.2 L440.9 483.5 L439.2 481.5 L437.9 479.3 L437.3 477.0 L437.4 474.6 L438.1 472.2 L439.4 470.0 L441.0 468.0 L442.9 466.2 L444.6 464.6 L446.2 463.1 L447.5 461.6 L448.4 460.0 L449.0 458.2 L449.6 456.3 L450.2 454.2 L451.1 452.0 L452.4 449.9 L454.1 448.0 L456.3 446.5 L458.8 445.5 L461.6 444.9 L464.4 444.8 L467.3 445.0 L470.0 445.4 L472.6 446.0 L475.2 446.5 L477.7 447.1 L480.1 447.7 L482.6 448.4 L485.0 449.2 L487.3 450.2 L489.4 451.5 L491.2 453.0 L492.7 454.7 L493.9 456.6 L494.9 458.5 L495.7 460.4 L496.5 462.3 L497.3 464.1 L498.3 466.0 L499.5 467.9 L500.7 470.0Z' fill='none' stroke='#000' stroke-opacity='0.94' stroke-width='1'/><path d='M529.8 470.0 L530.7 474.2 L531.4 478.7 L531.5 483.2 L530.9 487.7 L529.2 492.1 L526.4 496.1 L522.5 499.4 L517.7 502.0 L512.3 503.8 L506.7 504.9 L501.1 505.6 L496.0 506.0 L491.3 506.6 L487.1 507.5 L483.1 509.0 L479.0 511.0 L474.8 513.4 L470.0 515.9 L464.7 518.2 L459.0 519.9 L453.0 520.7 L447.0 520.5 L441.3 519.3 L436.0 517.1 L431.4 514.1 L427.3 510.7 L423.9 506.9 L420.8 503.0 L418.1 499.1 L415.6 495.1 L413.4 491.1 L411.7 487.0 L410.5 482.8 L410.0 478.5 L410.4 474.2 L411.8 470.0 L413.9 466.1 L416.5 462.5 L419.4 459.2 L422.2 456.1 L424.7 453.1 L426.7 450.0 L428.1 446.6 L429.3 442.7 L430.5 438.4 L432.1 433.8 L434.3 429.2 L437.4 424.8 L441.5 421.1 L446.5 418.3 L452.1 416.6 L458.1 416.2 L464.2 416.8 L470.0 418.3 L475.4 420.4 L480.4 422.7 L485.1 425.0 L489.5 427.0 L494.0 428.9 L498.4 430.6 L503.0 432.3 L507.5 434.3 L511.8 436.6 L515.8 439.3 L519.2 442.5 L521.9 446.0 L524.1 449.8 L525.6 453.8 L526.8 457.8 L527.8 461.8 L528.8 465.9 L529.8 470.0Z' fill='none' stroke='#000' stroke-opacity='0.88' stroke-width='1'/><path d='M560.2 470.0 L559.6 476.3 L558.9 482.5 L558.0 488.9 L556.5 495.2 L554.4 501.5 L551.2 507.5 L546.7 513.0 L541.1 517.7 L534.4 521.5 L527.0 524.3 L519.2 526.2 L511.5 527.5 L504.1 528.5 L497.2 529.7 L490.5 531.3 L484.0 533.7 L477.3 536.7 L470.0 540.1 L462.0 543.4 L453.2 546.2 L443.9 547.9 L434.5 548.0 L425.5 546.4 L417.3 543.0 L410.5 538.0 L405.1 531.9 L401.1 525.1 L398.4 518.1 L396.5 511.2 L395.1 504.6 L393.7 498.5 L392.3 492.6 L390.7 487.0 L389.1 481.4 L387.9 475.7 L387.3 470.0 L387.5 464.2 L388.6 458.5 L390.5 453.0 L393.1 447.6 L396.1 442.4 L399.1 437.3 L402.1 432.0 L404.9 426.3 L407.8 420.3 L411.1 413.9 L415.1 407.3 L420.1 400.9 L426.4 395.2 L433.9 390.8 L442.5 387.9 L451.7 386.9 L461.0 387.8 L470.0 390.4 L478.3 394.2 L485.7 398.8 L492.2 403.6 L498.2 408.1 L503.8 412.0 L509.6 415.2 L515.7 417.8 L522.2 420.2 L529.1 422.7 L536.1 425.6 L542.8 429.2 L548.6 433.7 L553.4 438.9 L556.9 444.7 L559.1 450.9 L560.2 457.3 L560.4 463.7 L560.2 470.0Z' fill='none' stroke='#000' stroke-opacity='0.82' stroke-width='1'/><path d='M596.4 470.0 L593.5 478.6 L589.9 486.9 L586.1 494.9 L582.2 502.7 L578.2 510.4 L573.9 518.0 L568.9 525.4 L562.9 532.4 L555.8 538.7 L547.6 544.0 L538.5 548.2 L528.7 551.3 L518.7 553.5 L508.8 555.2 L499.0 556.7 L489.5 558.5 L479.9 560.7 L470.0 563.4 L459.5 566.3 L448.2 568.9 L436.3 570.6 L424.1 570.9 L412.2 569.2 L401.3 565.3 L391.9 559.2 L384.7 551.3 L379.7 542.2 L376.8 532.5 L375.6 522.9 L375.2 513.8 L375.0 505.4 L374.3 497.9 L372.6 490.9 L369.9 484.1 L366.5 477.2 L362.7 470.0 L359.3 462.3 L356.9 454.0 L356.0 445.6 L356.8 437.0 L359.3 428.7 L363.3 420.7 L368.4 413.1 L374.4 405.9 L381.0 398.8 L388.1 391.9 L395.7 385.1 L404.0 378.5 L413.2 372.6 L423.4 367.6 L434.6 364.2 L446.4 362.8 L458.4 363.5 L470.0 366.3 L480.8 371.1 L490.5 377.1 L498.9 383.8 L506.2 390.4 L513.0 396.3 L519.7 401.2 L526.9 405.0 L535.1 408.0 L544.3 410.6 L554.4 413.4 L564.8 416.9 L574.9 421.6 L583.8 427.5 L590.9 434.8 L595.7 443.1 L598.0 451.9 L598.1 461.0 L596.4 470.0Z' fill='none' stroke='#000' stroke-opacity='0.76' stroke-width='1.8'/><path d='M638.5 470.0 L632.9 481.4 L625.4 491.9 L617.1 501.5 L608.7 510.4 L600.8 518.8 L593.5 527.1 L586.8 535.4 L580.0 543.9 L572.8 552.3 L564.7 560.3 L555.3 567.4 L544.7 573.5 L533.0 578.2 L520.7 581.5 L508.1 583.6 L495.3 585.0 L482.7 586.0 L470.0 586.9 L457.1 587.9 L443.8 588.8 L430.0 589.4 L415.9 589.0 L401.7 587.1 L388.2 583.3 L376.1 577.3 L366.0 569.1 L358.5 559.2 L353.6 548.1 L351.2 536.6 L350.4 525.3 L350.3 514.6 L350.1 504.9 L348.7 496.0 L345.7 487.5 L341.0 479.0 L335.1 470.0 L328.7 460.1 L323.0 449.3 L318.9 437.6 L317.4 425.6 L318.9 413.6 L323.6 402.4 L331.2 392.3 L341.1 383.5 L352.6 376.0 L364.9 369.8 L377.7 364.5 L390.6 359.9 L403.5 355.8 L416.5 352.3 L429.7 349.6 L443.1 348.1 L456.7 348.0 L470.0 349.6 L482.8 353.1 L494.7 358.1 L505.4 364.3 L515.0 371.0 L523.9 377.6 L532.4 383.5 L541.3 388.5 L551.2 392.6 L562.5 396.0 L575.2 399.4 L589.0 403.3 L603.0 408.6 L616.2 415.5 L627.5 424.1 L635.8 434.5 L640.4 446.0 L641.2 458.0 L638.5 470.0Z' fill='none' stroke='#000' stroke-opacity='0.71' stroke-width='1'/><path d='M678.5 470.0 L671.0 484.1 L660.1 496.8 L647.3 508.0 L633.8 517.7 L621.0 526.3 L609.5 534.5 L599.8 542.7 L591.5 551.5 L583.9 561.1 L576.3 571.3 L567.8 581.7 L557.7 591.5 L545.9 600.2 L532.3 607.0 L517.5 611.8 L501.8 614.5 L485.9 615.4 L470.0 614.9 L454.3 613.5 L438.8 611.6 L423.3 609.5 L407.7 607.0 L392.0 603.8 L376.6 599.4 L361.9 593.5 L348.6 585.8 L337.3 576.1 L328.7 564.9 L322.8 552.5 L319.4 539.6 L317.7 526.8 L317.0 514.6 L316.0 503.0 L313.9 492.0 L310.1 481.2 L304.7 470.0 L298.1 458.0 L291.5 444.8 L286.0 430.6 L283.1 415.6 L283.8 400.6 L288.8 386.3 L297.9 373.6 L310.8 363.1 L326.5 355.2 L343.9 349.8 L361.8 346.4 L379.4 344.5 L396.2 343.4 L412.0 342.4 L426.9 341.3 L441.4 340.0 L455.6 338.8 L470.0 337.9 L484.4 338.0 L498.8 339.3 L512.8 342.1 L526.3 346.3 L539.1 351.4 L551.4 357.2 L563.5 363.2 L575.9 369.0 L589.1 374.8 L603.3 380.5 L618.5 386.8 L634.1 394.2 L649.3 403.1 L662.8 413.9 L673.3 426.4 L679.8 440.4 L681.6 455.2 L678.5 470.0Z' fill='none' stroke='#000' stroke-opacity='0.65' stroke-width='1'/><path d='M705.7 470.0 L698.3 486.0 L686.7 500.6 L672.1 513.3 L655.9 524.1 L639.8 533.4 L625.1 541.6 L612.5 549.8 L602.2 558.7 L593.8 569.1 L586.4 580.9 L578.7 594.2 L569.6 608.0 L558.3 621.4 L544.3 633.3 L527.8 642.6 L509.4 648.7 L489.8 651.3 L470.0 650.6 L450.6 647.4 L432.0 642.2 L414.4 636.1 L397.5 629.4 L381.0 622.7 L364.8 615.8 L348.8 608.5 L333.4 600.3 L319.0 590.8 L306.3 579.9 L295.9 567.6 L288.1 554.0 L282.9 539.8 L280.0 525.3 L278.4 511.1 L277.3 497.2 L275.7 483.6 L273.1 470.0 L269.4 456.0 L265.1 441.1 L261.1 425.2 L258.8 408.5 L259.5 391.5 L264.1 374.9 L273.4 359.9 L287.1 347.2 L304.6 337.7 L324.8 331.6 L346.2 328.6 L367.5 328.0 L387.8 328.9 L406.4 330.2 L423.4 330.8 L439.2 330.1 L454.5 328.0 L470.0 324.8 L486.3 321.1 L503.6 317.7 L521.7 315.7 L540.2 315.7 L558.6 317.9 L576.4 322.6 L593.2 329.3 L608.9 337.6 L623.8 347.0 L638.0 357.2 L651.9 368.1 L665.6 379.7 L678.6 392.2 L690.4 405.8 L700.0 420.7 L706.3 436.7 L708.4 453.3 L705.7 470.0Z' fill='none' stroke='#000' stroke-opacity='0.59' stroke-width='1'/><path d='M716.3 470.0 L711.5 486.9 L703.0 502.9 L691.4 517.5 L677.5 530.4 L662.4 541.8 L647.4 551.9 L633.6 561.7 L621.7 571.8 L611.6 583.3 L602.7 596.6 L594.1 611.8 L584.4 628.5 L572.4 645.6 L557.3 661.8 L538.9 675.6 L517.5 685.6 L494.2 690.9 L470.0 691.2 L446.3 686.8 L424.0 678.6 L403.7 667.8 L385.5 655.7 L368.9 643.4 L353.3 631.6 L338.1 620.7 L322.8 610.4 L307.3 600.2 L292.0 589.5 L277.5 577.8 L264.7 564.8 L254.3 550.5 L246.8 535.0 L242.0 518.9 L239.7 502.5 L239.0 486.2 L239.1 470.0 L239.3 453.9 L239.3 437.5 L239.3 420.5 L239.9 403.0 L242.2 385.0 L247.2 367.1 L255.8 350.0 L268.7 334.9 L285.6 322.5 L305.9 313.6 L328.5 308.3 L351.9 306.4 L374.9 306.8 L396.5 308.6 L416.5 310.2 L434.8 310.5 L452.4 308.8 L470.0 305.0 L488.6 299.5 L508.9 293.3 L531.1 287.7 L554.6 284.1 L578.7 283.5 L602.3 286.7 L624.2 293.8 L643.7 304.4 L660.1 317.9 L673.6 333.3 L684.6 349.8 L693.5 366.8 L700.9 383.9 L707.3 400.9 L712.5 418.0 L716.2 435.3 L717.7 452.7 L716.3 470.0Z' fill='none' stroke='#000' stroke-opacity='0.53' stroke-width='1.8'/><path d='M717.9 470.0 L717.4 487.3 L715.2 504.6 L710.8 521.6 L703.7 538.0 L694.0 553.6 L682.5 568.1 L669.7 581.9 L656.6 595.3 L643.7 608.9 L631.0 623.5 L618.2 639.3 L604.4 656.3 L588.8 673.9 L570.6 691.1 L549.1 706.3 L524.7 718.1 L497.9 725.0 L470.0 726.2 L442.5 721.5 L416.8 711.4 L393.9 697.1 L374.4 680.2 L357.8 662.4 L343.5 645.2 L330.3 629.7 L316.8 616.1 L302.2 604.2 L286.2 593.4 L268.9 582.6 L251.3 571.0 L234.4 557.9 L219.8 542.8 L208.5 526.1 L201.0 507.9 L197.6 489.1 L197.6 470.0 L200.3 451.1 L204.6 432.6 L209.9 414.3 L215.8 396.0 L222.3 377.6 L230.0 359.2 L239.8 341.0 L252.3 323.9 L268.1 308.5 L287.3 295.8 L309.4 286.5 L333.4 280.7 L358.2 278.1 L382.7 278.1 L406.1 279.3 L428.2 280.5 L449.3 280.4 L470.0 278.5 L491.4 274.4 L514.3 269.0 L539.3 263.2 L566.2 258.6 L594.3 256.8 L622.3 259.0 L648.7 265.9 L671.7 277.7 L690.4 293.7 L704.0 312.9 L712.6 334.1 L717.1 355.9 L718.6 377.3 L718.5 397.7 L717.9 416.9 L717.6 435.1 L717.8 452.7 L717.9 470.0Z' fill='none' stroke='#000' stroke-opacity='0.47' stroke-width='1'/><path d='M725.4 470.0 L728.2 488.1 L732.1 507.0 L735.3 526.9 L736.5 547.6 L734.3 568.6 L728.1 589.2 L717.9 608.8 L704.0 627.1 L687.4 643.9 L668.8 659.6 L648.9 674.4 L627.9 688.7 L605.7 702.7 L582.0 716.1 L556.4 728.1 L529.0 737.6 L499.9 743.5 L470.0 744.6 L440.4 740.3 L412.6 730.5 L387.6 715.9 L366.4 697.7 L348.9 677.7 L334.6 657.6 L322.1 639.0 L309.9 622.6 L296.3 608.9 L280.2 597.4 L261.1 587.0 L239.4 576.5 L216.4 564.6 L193.9 550.4 L174.1 533.4 L158.6 513.9 L149.0 492.5 L145.5 470.0 L148.0 447.5 L155.4 425.6 L166.3 404.9 L179.3 385.3 L193.2 366.7 L207.4 348.7 L222.0 331.1 L237.2 313.8 L253.9 297.1 L272.6 281.8 L293.8 268.6 L317.2 258.2 L342.4 251.1 L368.6 247.1 L394.9 245.9 L420.7 246.5 L445.7 247.7 L470.0 248.5 L494.3 248.1 L519.3 246.4 L545.8 243.8 L574.0 241.4 L603.7 240.6 L634.0 242.8 L663.2 249.3 L689.6 260.7 L711.4 276.9 L727.3 297.3 L736.9 320.5 L740.5 345.0 L739.4 369.5 L735.4 392.7 L730.5 414.2 L726.5 433.8 L724.7 452.2 L725.4 470.0Z' fill='none' stroke='#000' stroke-opacity='0.41' stroke-width='1'/><path d='M749.1 470.0 L751.9 489.7 L757.6 510.6 L764.7 533.2 L771.1 557.7 L774.5 583.6 L772.9 609.9 L765.3 635.4 L751.3 658.9 L731.6 679.3 L707.2 696.1 L679.6 709.4 L650.2 719.7 L620.1 727.6 L590.0 733.8 L560.0 738.8 L530.1 742.5 L500.0 744.7 L470.0 744.5 L440.3 741.2 L411.7 734.3 L385.1 723.5 L361.2 709.1 L340.5 692.2 L322.9 673.9 L307.5 655.7 L293.1 638.6 L278.1 623.6 L260.8 610.4 L240.3 598.7 L216.2 587.2 L189.5 574.6 L161.7 559.8 L135.3 541.7 L112.9 520.4 L96.9 496.1 L89.0 470.0 L89.7 443.4 L98.6 417.6 L114.4 393.8 L134.9 372.4 L157.9 353.6 L181.5 336.7 L204.3 321.2 L225.8 306.1 L246.2 291.0 L266.2 275.7 L286.8 260.7 L308.8 246.6 L332.7 234.4 L358.5 225.0 L385.8 218.6 L413.9 215.5 L442.1 215.1 L470.0 216.6 L497.5 219.0 L524.8 221.5 L552.5 223.7 L581.1 225.8 L610.8 228.4 L641.4 232.5 L671.8 239.4 L700.6 250.1 L726.1 265.1 L746.5 284.4 L760.6 307.2 L768.1 332.3 L769.4 358.3 L766.0 383.8 L760.2 407.8 L754.1 429.9 L750.0 450.4 L749.1 470.0Z' fill='none' stroke='#000' stroke-opacity='0.35' stroke-width='1'/><path d='M787.8 470.0 L786.8 492.2 L789.2 515.0 L794.2 539.5 L800.0 566.1 L804.3 594.7 L804.5 624.5 L798.6 654.1 L785.3 681.6 L764.4 705.5 L736.7 724.3 L704.1 737.5 L668.5 745.0 L632.0 747.9 L596.2 747.3 L562.1 744.9 L529.9 741.9 L499.4 739.1 L470.0 736.8 L441.1 734.6 L412.3 731.7 L383.8 727.3 L356.0 720.5 L329.5 711.0 L304.8 698.8 L282.1 684.6 L261.1 669.2 L240.9 653.3 L220.4 637.5 L198.6 622.0 L174.7 606.4 L148.8 589.8 L121.6 571.4 L95.0 550.4 L71.5 526.2 L53.5 499.1 L43.5 470.0 L43.0 440.1 L52.4 411.1 L70.9 384.5 L96.6 361.3 L126.9 342.0 L158.9 326.3 L190.1 313.2 L218.8 301.4 L244.3 289.5 L266.9 276.3 L287.6 261.6 L307.9 245.3 L329.3 228.6 L352.9 212.6 L379.2 198.8 L407.9 188.4 L438.5 182.2 L470.0 180.2 L501.5 182.0 L532.5 186.6 L562.7 193.1 L592.5 200.7 L622.2 208.9 L652.1 217.7 L682.0 227.8 L711.4 239.9 L739.1 254.7 L763.6 272.9 L783.3 294.5 L797.2 318.9 L804.7 345.1 L806.3 372.1 L803.4 398.5 L797.8 423.8 L792.0 447.5 L787.8 470.0Z' fill='none' stroke='#000' stroke-opacity='0.29' stroke-width='1.8'/><path d='M832.2 470.0 L826.7 495.0 L823.1 519.8 L821.8 545.4 L822.1 572.5 L822.5 601.5 L820.8 632.0 L814.7 663.1 L802.2 693.0 L782.3 719.9 L755.0 741.8 L721.5 757.3 L683.6 766.0 L643.7 768.0 L604.1 764.8 L566.5 758.2 L531.8 750.4 L499.9 743.3 L470.0 738.3 L440.9 735.9 L411.4 735.8 L380.7 736.8 L348.4 737.3 L315.0 735.9 L281.5 731.3 L248.9 722.6 L218.3 710.0 L190.3 693.7 L165.1 674.7 L142.0 653.7 L120.6 631.4 L100.0 608.0 L80.1 583.5 L61.1 557.7 L44.2 530.1 L31.2 500.7 L23.9 470.0 L24.2 438.8 L33.2 408.4 L51.0 380.2 L76.7 355.5 L108.2 335.0 L142.9 318.9 L177.9 306.4 L210.8 296.0 L240.0 286.0 L265.1 274.7 L286.7 260.6 L306.3 243.2 L326.0 223.0 L347.6 201.1 L372.7 179.5 L401.8 160.4 L434.5 145.7 L470.0 137.0 L506.7 134.7 L543.0 138.7 L577.9 147.9 L610.6 160.9 L641.2 176.3 L670.1 192.8 L697.8 209.8 L724.8 227.1 L751.1 245.1 L776.2 264.4 L799.0 285.7 L818.2 309.2 L832.5 334.8 L841.3 361.9 L844.5 389.7 L843.0 417.4 L838.3 444.2 L832.2 470.0Z' fill='none' stroke='#000' stroke-opacity='0.24' stroke-width='1'/><path d='M875.0 470.0 L869.1 497.9 L861.7 525.3 L854.1 552.3 L847.1 579.8 L840.5 608.2 L833.4 637.8 L824.1 668.3 L810.7 698.7 L791.9 727.5 L766.5 752.7 L734.9 772.6 L697.9 785.8 L657.6 791.9 L616.2 791.3 L575.7 785.5 L537.6 776.6 L502.5 767.2 L470.0 759.3 L438.9 754.6 L407.5 753.6 L374.4 755.6 L338.4 759.2 L299.6 762.3 L258.8 762.7 L217.5 758.5 L177.8 748.5 L141.9 732.5 L111.2 710.9 L86.5 684.8 L67.8 655.8 L54.3 625.1 L44.8 593.8 L38.2 562.6 L33.5 531.6 L30.8 500.7 L30.4 470.0 L33.6 439.5 L41.4 409.5 L55.0 381.0 L74.6 354.9 L99.7 331.8 L128.9 312.4 L160.3 296.5 L191.8 283.2 L221.4 271.1 L248.2 258.5 L271.9 243.7 L293.5 225.4 L314.7 203.5 L337.4 178.5 L363.6 152.3 L394.4 127.2 L430.2 106.0 L470.0 91.0 L512.2 84.2 L554.6 86.2 L595.0 96.7 L631.8 114.3 L664.2 136.9 L692.0 162.3 L716.3 188.6 L738.3 214.2 L759.4 238.5 L780.4 261.7 L801.5 284.3 L822.2 307.3 L841.4 331.4 L857.6 357.1 L869.5 384.4 L876.2 412.7 L877.8 441.5 L875.0 470.0Z' fill='none' stroke='#000' stroke-opacity='0.18' stroke-width='1'/><path d='M917.5 470.0 L917.9 501.4 L912.5 532.4 L902.5 562.7 L889.4 592.1 L874.7 621.0 L859.1 649.7 L842.3 678.6 L823.8 707.5 L802.4 735.9 L776.8 762.5 L746.4 785.8 L711.1 804.1 L671.8 816.3 L630.0 821.7 L587.5 820.8 L546.0 814.8 L506.7 805.8 L470.0 796.1 L435.2 787.9 L401.1 782.5 L366.0 780.6 L328.3 781.5 L287.3 783.5 L243.2 784.3 L197.3 781.6 L151.9 773.2 L109.9 758.1 L74.0 735.9 L46.2 707.4 L27.8 674.3 L18.4 638.5 L16.8 601.9 L20.9 566.3 L28.3 532.3 L36.7 500.3 L44.9 470.0 L52.2 440.8 L59.3 412.1 L67.3 383.7 L77.5 355.7 L91.3 328.7 L109.0 303.3 L130.8 280.0 L155.7 259.0 L182.5 240.0 L210.0 222.2 L237.4 204.3 L264.4 185.2 L291.6 164.0 L320.2 140.7 L351.5 116.1 L386.6 91.8 L426.3 70.3 L470.0 54.2 L516.4 45.9 L563.3 46.9 L608.1 57.8 L648.4 77.8 L682.7 105.2 L710.2 137.2 L731.5 171.2 L748.3 204.6 L762.9 235.7 L777.4 263.6 L793.8 288.6 L812.9 311.6 L834.4 334.1 L857.0 357.3 L878.7 382.4 L897.2 409.7 L910.5 439.2 L917.5 470.0Z' fill='none' stroke='#000' stroke-opacity='0.15' stroke-width='1'/>"),
    speed: svg(600, 600, "<defs><linearGradient id='gv' x2='0' y2='1'><stop offset='0'/><stop offset='.7' stop-opacity='.25'/><stop offset='1' stop-opacity='0'/></linearGradient></defs><path d='M300 0h90l-220 600h-90z' fill='url(#gv)' fill-opacity='0.9'/><path d='M420 0h46l-220 600h-46z' fill='url(#gv)' fill-opacity='0.7'/><path d='M492 0h22l-220 600h-22z' fill='url(#gv)' fill-opacity='0.5'/><path d='M540 0h10l-220 600h-10z' fill='url(#gv)' fill-opacity='0.35'/><path d='M200 0h26l-220 600h-26z' fill='url(#gv)' fill-opacity='0.35'/><path d='M150 0h10l-220 600h-10z' fill='url(#gv)' fill-opacity='0.2'/>"),
    dots: svg(600, 600, "<circle cx='80' cy='0' r='0.7'/><circle cx='96' cy='0' r='0.9'/><circle cx='112' cy='0' r='1.1'/><circle cx='128' cy='0' r='1.3'/><circle cx='144' cy='0' r='1.5'/><circle cx='160' cy='0' r='1.8'/><circle cx='176' cy='0' r='2.0'/><circle cx='192' cy='0' r='2.2'/><circle cx='208' cy='0' r='2.4'/><circle cx='224' cy='0' r='2.6'/><circle cx='240' cy='0' r='2.8'/><circle cx='256' cy='0' r='3.0'/><circle cx='272' cy='0' r='3.3'/><circle cx='288' cy='0' r='3.5'/><circle cx='304' cy='0' r='3.7'/><circle cx='320' cy='0' r='3.9'/><circle cx='336' cy='0' r='4.1'/><circle cx='352' cy='0' r='4.3'/><circle cx='368' cy='0' r='4.6'/><circle cx='384' cy='0' r='4.8'/><circle cx='400' cy='0' r='5.0'/><circle cx='416' cy='0' r='5.2'/><circle cx='432' cy='0' r='5.4'/><circle cx='448' cy='0' r='5.6'/><circle cx='464' cy='0' r='5.8'/><circle cx='480' cy='0' r='6.1'/><circle cx='496' cy='0' r='6.3'/><circle cx='512' cy='0' r='6.5'/><circle cx='528' cy='0' r='6.7'/><circle cx='544' cy='0' r='6.9'/><circle cx='560' cy='0' r='7.1'/><circle cx='576' cy='0' r='7.4'/><circle cx='592' cy='0' r='7.6'/><circle cx='88.0' cy='16' r='0.8'/><circle cx='104.0' cy='16' r='1.0'/><circle cx='120.0' cy='16' r='1.2'/><circle cx='136.0' cy='16' r='1.4'/><circle cx='152.0' cy='16' r='1.6'/><circle cx='168.0' cy='16' r='1.9'/><circle cx='184.0' cy='16' r='2.1'/><circle cx='200.0' cy='16' r='2.3'/><circle cx='216.0' cy='16' r='2.5'/><circle cx='232.0' cy='16' r='2.7'/><circle cx='248.0' cy='16' r='2.9'/><circle cx='264.0' cy='16' r='3.1'/><circle cx='280.0' cy='16' r='3.4'/><circle cx='296.0' cy='16' r='3.6'/><circle cx='312.0' cy='16' r='3.8'/><circle cx='328.0' cy='16' r='4.0'/><circle cx='344.0' cy='16' r='4.2'/><circle cx='360.0' cy='16' r='4.4'/><circle cx='376.0' cy='16' r='4.7'/><circle cx='392.0' cy='16' r='4.9'/><circle cx='408.0' cy='16' r='5.1'/><circle cx='424.0' cy='16' r='5.3'/><circle cx='440.0' cy='16' r='5.5'/><circle cx='456.0' cy='16' r='5.7'/><circle cx='472.0' cy='16' r='5.9'/><circle cx='488.0' cy='16' r='6.2'/><circle cx='504.0' cy='16' r='6.4'/><circle cx='520.0' cy='16' r='6.6'/><circle cx='536.0' cy='16' r='6.8'/><circle cx='552.0' cy='16' r='7.0'/><circle cx='568.0' cy='16' r='7.2'/><circle cx='584.0' cy='16' r='7.4'/><circle cx='600.0' cy='16' r='7.5'/><circle cx='80' cy='32' r='0.7'/><circle cx='96' cy='32' r='0.9'/><circle cx='112' cy='32' r='1.1'/><circle cx='128' cy='32' r='1.3'/><circle cx='144' cy='32' r='1.5'/><circle cx='160' cy='32' r='1.7'/><circle cx='176' cy='32' r='2.0'/><circle cx='192' cy='32' r='2.2'/><circle cx='208' cy='32' r='2.4'/><circle cx='224' cy='32' r='2.6'/><circle cx='240' cy='32' r='2.8'/><circle cx='256' cy='32' r='3.0'/><circle cx='272' cy='32' r='3.2'/><circle cx='288' cy='32' r='3.5'/><circle cx='304' cy='32' r='3.7'/><circle cx='320' cy='32' r='3.9'/><circle cx='336' cy='32' r='4.1'/><circle cx='352' cy='32' r='4.3'/><circle cx='368' cy='32' r='4.5'/><circle cx='384' cy='32' r='4.7'/><circle cx='400' cy='32' r='5.0'/><circle cx='416' cy='32' r='5.2'/><circle cx='432' cy='32' r='5.4'/><circle cx='448' cy='32' r='5.6'/><circle cx='464' cy='32' r='5.8'/><circle cx='480' cy='32' r='6.0'/><circle cx='496' cy='32' r='6.2'/><circle cx='512' cy='32' r='6.4'/><circle cx='528' cy='32' r='6.6'/><circle cx='544' cy='32' r='6.8'/><circle cx='560' cy='32' r='7.0'/><circle cx='576' cy='32' r='7.1'/><circle cx='592' cy='32' r='7.2'/><circle cx='88.0' cy='48' r='0.8'/><circle cx='104.0' cy='48' r='1.0'/><circle cx='120.0' cy='48' r='1.2'/><circle cx='136.0' cy='48' r='1.4'/><circle cx='152.0' cy='48' r='1.6'/><circle cx='168.0' cy='48' r='1.8'/><circle cx='184.0' cy='48' r='2.0'/><circle cx='200.0' cy='48' r='2.3'/><circle cx='216.0' cy='48' r='2.5'/><circle cx='232.0' cy='48' r='2.7'/><circle cx='248.0' cy='48' r='2.9'/><circle cx='264.0' cy='48' r='3.1'/><circle cx='280.0' cy='48' r='3.3'/><circle cx='296.0' cy='48' r='3.5'/><circle cx='312.0' cy='48' r='3.7'/><circle cx='328.0' cy='48' r='4.0'/><circle cx='344.0' cy='48' r='4.2'/><circle cx='360.0' cy='48' r='4.4'/><circle cx='376.0' cy='48' r='4.6'/><circle cx='392.0' cy='48' r='4.8'/><circle cx='408.0' cy='48' r='5.0'/><circle cx='424.0' cy='48' r='5.2'/><circle cx='440.0' cy='48' r='5.4'/><circle cx='456.0' cy='48' r='5.6'/><circle cx='472.0' cy='48' r='5.8'/><circle cx='488.0' cy='48' r='6.0'/><circle cx='504.0' cy='48' r='6.2'/><circle cx='520.0' cy='48' r='6.4'/><circle cx='536.0' cy='48' r='6.6'/><circle cx='552.0' cy='48' r='6.8'/><circle cx='568.0' cy='48' r='6.9'/><circle cx='584.0' cy='48' r='7.0'/><circle cx='600.0' cy='48' r='7.0'/><circle cx='80' cy='64' r='0.6'/><circle cx='96' cy='64' r='0.8'/><circle cx='112' cy='64' r='1.0'/><circle cx='128' cy='64' r='1.3'/><circle cx='144' cy='64' r='1.5'/><circle cx='160' cy='64' r='1.7'/><circle cx='176' cy='64' r='1.9'/><circle cx='192' cy='64' r='2.1'/><circle cx='208' cy='64' r='2.3'/><circle cx='224' cy='64' r='2.5'/><circle cx='240' cy='64' r='2.8'/><circle cx='256' cy='64' r='3.0'/><circle cx='272' cy='64' r='3.2'/><circle cx='288' cy='64' r='3.4'/><circle cx='304' cy='64' r='3.6'/><circle cx='320' cy='64' r='3.8'/><circle cx='336' cy='64' r='4.0'/><circle cx='352' cy='64' r='4.2'/><circle cx='368' cy='64' r='4.4'/><circle cx='384' cy='64' r='4.6'/><circle cx='400' cy='64' r='4.9'/><circle cx='416' cy='64' r='5.1'/><circle cx='432' cy='64' r='5.3'/><circle cx='448' cy='64' r='5.5'/><circle cx='464' cy='64' r='5.7'/><circle cx='480' cy='64' r='5.8'/><circle cx='496' cy='64' r='6.0'/><circle cx='512' cy='64' r='6.2'/><circle cx='528' cy='64' r='6.4'/><circle cx='544' cy='64' r='6.5'/><circle cx='560' cy='64' r='6.7'/><circle cx='576' cy='64' r='6.8'/><circle cx='592' cy='64' r='6.8'/><circle cx='88.0' cy='80' r='0.7'/><circle cx='104.0' cy='80' r='0.9'/><circle cx='120.0' cy='80' r='1.1'/><circle cx='136.0' cy='80' r='1.3'/><circle cx='152.0' cy='80' r='1.5'/><circle cx='168.0' cy='80' r='1.8'/><circle cx='184.0' cy='80' r='2.0'/><circle cx='200.0' cy='80' r='2.2'/><circle cx='216.0' cy='80' r='2.4'/><circle cx='232.0' cy='80' r='2.6'/><circle cx='248.0' cy='80' r='2.8'/><circle cx='264.0' cy='80' r='3.0'/><circle cx='280.0' cy='80' r='3.2'/><circle cx='296.0' cy='80' r='3.4'/><circle cx='312.0' cy='80' r='3.7'/><circle cx='328.0' cy='80' r='3.9'/><circle cx='344.0' cy='80' r='4.1'/><circle cx='360.0' cy='80' r='4.3'/><circle cx='376.0' cy='80' r='4.5'/><circle cx='392.0' cy='80' r='4.7'/><circle cx='408.0' cy='80' r='4.9'/><circle cx='424.0' cy='80' r='5.1'/><circle cx='440.0' cy='80' r='5.3'/><circle cx='456.0' cy='80' r='5.5'/><circle cx='472.0' cy='80' r='5.6'/><circle cx='488.0' cy='80' r='5.8'/><circle cx='504.0' cy='80' r='6.0'/><circle cx='520.0' cy='80' r='6.2'/><circle cx='536.0' cy='80' r='6.3'/><circle cx='552.0' cy='80' r='6.4'/><circle cx='568.0' cy='80' r='6.5'/><circle cx='584.0' cy='80' r='6.6'/><circle cx='600.0' cy='80' r='6.6'/><circle cx='96' cy='96' r='0.8'/><circle cx='112' cy='96' r='1.0'/><circle cx='128' cy='96' r='1.2'/><circle cx='144' cy='96' r='1.4'/><circle cx='160' cy='96' r='1.6'/><circle cx='176' cy='96' r='1.8'/><circle cx='192' cy='96' r='2.0'/><circle cx='208' cy='96' r='2.2'/><circle cx='224' cy='96' r='2.5'/><circle cx='240' cy='96' r='2.7'/><circle cx='256' cy='96' r='2.9'/><circle cx='272' cy='96' r='3.1'/><circle cx='288' cy='96' r='3.3'/><circle cx='304' cy='96' r='3.5'/><circle cx='320' cy='96' r='3.7'/><circle cx='336' cy='96' r='3.9'/><circle cx='352' cy='96' r='4.1'/><circle cx='368' cy='96' r='4.3'/><circle cx='384' cy='96' r='4.5'/><circle cx='400' cy='96' r='4.7'/><circle cx='416' cy='96' r='4.9'/><circle cx='432' cy='96' r='5.1'/><circle cx='448' cy='96' r='5.3'/><circle cx='464' cy='96' r='5.4'/><circle cx='480' cy='96' r='5.6'/><circle cx='496' cy='96' r='5.8'/><circle cx='512' cy='96' r='5.9'/><circle cx='528' cy='96' r='6.1'/><circle cx='544' cy='96' r='6.2'/><circle cx='560' cy='96' r='6.3'/><circle cx='576' cy='96' r='6.3'/><circle cx='592' cy='96' r='6.4'/><circle cx='88.0' cy='112' r='0.6'/><circle cx='104.0' cy='112' r='0.8'/><circle cx='120.0' cy='112' r='1.0'/><circle cx='136.0' cy='112' r='1.2'/><circle cx='152.0' cy='112' r='1.5'/><circle cx='168.0' cy='112' r='1.7'/><circle cx='184.0' cy='112' r='1.9'/><circle cx='200.0' cy='112' r='2.1'/><circle cx='216.0' cy='112' r='2.3'/><circle cx='232.0' cy='112' r='2.5'/><circle cx='248.0' cy='112' r='2.7'/><circle cx='264.0' cy='112' r='2.9'/><circle cx='280.0' cy='112' r='3.1'/><circle cx='296.0' cy='112' r='3.3'/><circle cx='312.0' cy='112' r='3.5'/><circle cx='328.0' cy='112' r='3.7'/><circle cx='344.0' cy='112' r='3.9'/><circle cx='360.0' cy='112' r='4.1'/><circle cx='376.0' cy='112' r='4.3'/><circle cx='392.0' cy='112' r='4.5'/><circle cx='408.0' cy='112' r='4.7'/><circle cx='424.0' cy='112' r='4.9'/><circle cx='440.0' cy='112' r='5.0'/><circle cx='456.0' cy='112' r='5.2'/><circle cx='472.0' cy='112' r='5.4'/><circle cx='488.0' cy='112' r='5.5'/><circle cx='504.0' cy='112' r='5.7'/><circle cx='520.0' cy='112' r='5.8'/><circle cx='536.0' cy='112' r='5.9'/><circle cx='552.0' cy='112' r='6.0'/><circle cx='568.0' cy='112' r='6.1'/><circle cx='584.0' cy='112' r='6.2'/><circle cx='600.0' cy='112' r='6.2'/><circle cx='96' cy='128' r='0.7'/><circle cx='112' cy='128' r='0.9'/><circle cx='128' cy='128' r='1.1'/><circle cx='144' cy='128' r='1.3'/><circle cx='160' cy='128' r='1.5'/><circle cx='176' cy='128' r='1.7'/><circle cx='192' cy='128' r='1.9'/><circle cx='208' cy='128' r='2.1'/><circle cx='224' cy='128' r='2.3'/><circle cx='240' cy='128' r='2.5'/><circle cx='256' cy='128' r='2.7'/><circle cx='272' cy='128' r='2.9'/><circle cx='288' cy='128' r='3.1'/><circle cx='304' cy='128' r='3.3'/><circle cx='320' cy='128' r='3.5'/><circle cx='336' cy='128' r='3.7'/><circle cx='352' cy='128' r='3.9'/><circle cx='368' cy='128' r='4.1'/><circle cx='384' cy='128' r='4.3'/><circle cx='400' cy='128' r='4.5'/><circle cx='416' cy='128' r='4.7'/><circle cx='432' cy='128' r='4.8'/><circle cx='448' cy='128' r='5.0'/><circle cx='464' cy='128' r='5.2'/><circle cx='480' cy='128' r='5.3'/><circle cx='496' cy='128' r='5.5'/><circle cx='512' cy='128' r='5.6'/><circle cx='528' cy='128' r='5.7'/><circle cx='544' cy='128' r='5.8'/><circle cx='560' cy='128' r='5.9'/><circle cx='576' cy='128' r='5.9'/><circle cx='592' cy='128' r='6.0'/><circle cx='104.0' cy='144' r='0.7'/><circle cx='120.0' cy='144' r='0.9'/><circle cx='136.0' cy='144' r='1.1'/><circle cx='152.0' cy='144' r='1.3'/><circle cx='168.0' cy='144' r='1.5'/><circle cx='184.0' cy='144' r='1.7'/><circle cx='200.0' cy='144' r='2.0'/><circle cx='216.0' cy='144' r='2.2'/><circle cx='232.0' cy='144' r='2.4'/><circle cx='248.0' cy='144' r='2.6'/><circle cx='264.0' cy='144' r='2.8'/><circle cx='280.0' cy='144' r='3.0'/><circle cx='296.0' cy='144' r='3.1'/><circle cx='312.0' cy='144' r='3.3'/><circle cx='328.0' cy='144' r='3.5'/><circle cx='344.0' cy='144' r='3.7'/><circle cx='360.0' cy='144' r='3.9'/><circle cx='376.0' cy='144' r='4.1'/><circle cx='392.0' cy='144' r='4.3'/><circle cx='408.0' cy='144' r='4.4'/><circle cx='424.0' cy='144' r='4.6'/><circle cx='440.0' cy='144' r='4.8'/><circle cx='456.0' cy='144' r='4.9'/><circle cx='472.0' cy='144' r='5.1'/><circle cx='488.0' cy='144' r='5.2'/><circle cx='504.0' cy='144' r='5.3'/><circle cx='520.0' cy='144' r='5.5'/><circle cx='536.0' cy='144' r='5.6'/><circle cx='552.0' cy='144' r='5.6'/><circle cx='568.0' cy='144' r='5.7'/><circle cx='584.0' cy='144' r='5.7'/><circle cx='600.0' cy='144' r='5.7'/><circle cx='112' cy='160' r='0.8'/><circle cx='128' cy='160' r='1.0'/><circle cx='144' cy='160' r='1.2'/><circle cx='160' cy='160' r='1.4'/><circle cx='176' cy='160' r='1.6'/><circle cx='192' cy='160' r='1.8'/><circle cx='208' cy='160' r='2.0'/><circle cx='224' cy='160' r='2.2'/><circle cx='240' cy='160' r='2.4'/><circle cx='256' cy='160' r='2.6'/><circle cx='272' cy='160' r='2.8'/><circle cx='288' cy='160' r='3.0'/><circle cx='304' cy='160' r='3.1'/><circle cx='320' cy='160' r='3.3'/><circle cx='336' cy='160' r='3.5'/><circle cx='352' cy='160' r='3.7'/><circle cx='368' cy='160' r='3.9'/><circle cx='384' cy='160' r='4.1'/><circle cx='400' cy='160' r='4.2'/><circle cx='416' cy='160' r='4.4'/><circle cx='432' cy='160' r='4.6'/><circle cx='448' cy='160' r='4.7'/><circle cx='464' cy='160' r='4.9'/><circle cx='480' cy='160' r='5.0'/><circle cx='496' cy='160' r='5.1'/><circle cx='512' cy='160' r='5.2'/><circle cx='528' cy='160' r='5.3'/><circle cx='544' cy='160' r='5.4'/><circle cx='560' cy='160' r='5.5'/><circle cx='576' cy='160' r='5.5'/><circle cx='592' cy='160' r='5.5'/><circle cx='120.0' cy='176' r='0.8'/><circle cx='136.0' cy='176' r='1.0'/><circle cx='152.0' cy='176' r='1.2'/><circle cx='168.0' cy='176' r='1.4'/><circle cx='184.0' cy='176' r='1.6'/><circle cx='200.0' cy='176' r='1.8'/><circle cx='216.0' cy='176' r='2.0'/><circle cx='232.0' cy='176' r='2.2'/><circle cx='248.0' cy='176' r='2.4'/><circle cx='264.0' cy='176' r='2.6'/><circle cx='280.0' cy='176' r='2.8'/><circle cx='296.0' cy='176' r='2.9'/><circle cx='312.0' cy='176' r='3.1'/><circle cx='328.0' cy='176' r='3.3'/><circle cx='344.0' cy='176' r='3.5'/><circle cx='360.0' cy='176' r='3.7'/><circle cx='376.0' cy='176' r='3.8'/><circle cx='392.0' cy='176' r='4.0'/><circle cx='408.0' cy='176' r='4.2'/><circle cx='424.0' cy='176' r='4.3'/><circle cx='440.0' cy='176' r='4.5'/><circle cx='456.0' cy='176' r='4.6'/><circle cx='472.0' cy='176' r='4.7'/><circle cx='488.0' cy='176' r='4.9'/><circle cx='504.0' cy='176' r='5.0'/><circle cx='520.0' cy='176' r='5.1'/><circle cx='536.0' cy='176' r='5.2'/><circle cx='552.0' cy='176' r='5.2'/><circle cx='568.0' cy='176' r='5.3'/><circle cx='584.0' cy='176' r='5.3'/><circle cx='600.0' cy='176' r='5.3'/><circle cx='112' cy='192' r='0.6'/><circle cx='128' cy='192' r='0.8'/><circle cx='144' cy='192' r='1.0'/><circle cx='160' cy='192' r='1.2'/><circle cx='176' cy='192' r='1.4'/><circle cx='192' cy='192' r='1.6'/><circle cx='208' cy='192' r='1.8'/><circle cx='224' cy='192' r='2.0'/><circle cx='240' cy='192' r='2.2'/><circle cx='256' cy='192' r='2.4'/><circle cx='272' cy='192' r='2.6'/><circle cx='288' cy='192' r='2.7'/><circle cx='304' cy='192' r='2.9'/><circle cx='320' cy='192' r='3.1'/><circle cx='336' cy='192' r='3.3'/><circle cx='352' cy='192' r='3.5'/><circle cx='368' cy='192' r='3.6'/><circle cx='384' cy='192' r='3.8'/><circle cx='400' cy='192' r='3.9'/><circle cx='416' cy='192' r='4.1'/><circle cx='432' cy='192' r='4.2'/><circle cx='448' cy='192' r='4.4'/><circle cx='464' cy='192' r='4.5'/><circle cx='480' cy='192' r='4.6'/><circle cx='496' cy='192' r='4.7'/><circle cx='512' cy='192' r='4.8'/><circle cx='528' cy='192' r='4.9'/><circle cx='544' cy='192' r='5.0'/><circle cx='560' cy='192' r='5.0'/><circle cx='576' cy='192' r='5.1'/><circle cx='592' cy='192' r='5.1'/><circle cx='120.0' cy='208' r='0.6'/><circle cx='136.0' cy='208' r='0.8'/><circle cx='152.0' cy='208' r='1.0'/><circle cx='168.0' cy='208' r='1.2'/><circle cx='184.0' cy='208' r='1.4'/><circle cx='200.0' cy='208' r='1.6'/><circle cx='216.0' cy='208' r='1.8'/><circle cx='232.0' cy='208' r='2.0'/><circle cx='248.0' cy='208' r='2.2'/><circle cx='264.0' cy='208' r='2.4'/><circle cx='280.0' cy='208' r='2.5'/><circle cx='296.0' cy='208' r='2.7'/><circle cx='312.0' cy='208' r='2.9'/><circle cx='328.0' cy='208' r='3.1'/><circle cx='344.0' cy='208' r='3.2'/><circle cx='360.0' cy='208' r='3.4'/><circle cx='376.0' cy='208' r='3.6'/><circle cx='392.0' cy='208' r='3.7'/><circle cx='408.0' cy='208' r='3.9'/><circle cx='424.0' cy='208' r='4.0'/><circle cx='440.0' cy='208' r='4.1'/><circle cx='456.0' cy='208' r='4.3'/><circle cx='472.0' cy='208' r='4.4'/><circle cx='488.0' cy='208' r='4.5'/><circle cx='504.0' cy='208' r='4.6'/><circle cx='520.0' cy='208' r='4.7'/><circle cx='536.0' cy='208' r='4.7'/><circle cx='552.0' cy='208' r='4.8'/><circle cx='568.0' cy='208' r='4.8'/><circle cx='584.0' cy='208' r='4.9'/><circle cx='600.0' cy='208' r='4.9'/><circle cx='128' cy='224' r='0.6'/><circle cx='144' cy='224' r='0.8'/><circle cx='160' cy='224' r='1.0'/><circle cx='176' cy='224' r='1.2'/><circle cx='192' cy='224' r='1.4'/><circle cx='208' cy='224' r='1.6'/><circle cx='224' cy='224' r='1.8'/><circle cx='240' cy='224' r='2.0'/><circle cx='256' cy='224' r='2.1'/><circle cx='272' cy='224' r='2.3'/><circle cx='288' cy='224' r='2.5'/><circle cx='304' cy='224' r='2.7'/><circle cx='320' cy='224' r='2.8'/><circle cx='336' cy='224' r='3.0'/><circle cx='352' cy='224' r='3.2'/><circle cx='368' cy='224' r='3.3'/><circle cx='384' cy='224' r='3.5'/><circle cx='400' cy='224' r='3.6'/><circle cx='416' cy='224' r='3.8'/><circle cx='432' cy='224' r='3.9'/><circle cx='448' cy='224' r='4.0'/><circle cx='464' cy='224' r='4.1'/><circle cx='480' cy='224' r='4.3'/><circle cx='496' cy='224' r='4.4'/><circle cx='512' cy='224' r='4.4'/><circle cx='528' cy='224' r='4.5'/><circle cx='544' cy='224' r='4.6'/><circle cx='560' cy='224' r='4.6'/><circle cx='576' cy='224' r='4.6'/><circle cx='592' cy='224' r='4.7'/><circle cx='136.0' cy='240' r='0.6'/><circle cx='152.0' cy='240' r='0.8'/><circle cx='168.0' cy='240' r='1.0'/><circle cx='184.0' cy='240' r='1.2'/><circle cx='200.0' cy='240' r='1.4'/><circle cx='216.0' cy='240' r='1.6'/><circle cx='232.0' cy='240' r='1.8'/><circle cx='248.0' cy='240' r='1.9'/><circle cx='264.0' cy='240' r='2.1'/><circle cx='280.0' cy='240' r='2.3'/><circle cx='296.0' cy='240' r='2.5'/><circle cx='312.0' cy='240' r='2.6'/><circle cx='328.0' cy='240' r='2.8'/><circle cx='344.0' cy='240' r='3.0'/><circle cx='360.0' cy='240' r='3.1'/><circle cx='376.0' cy='240' r='3.3'/><circle cx='392.0' cy='240' r='3.4'/><circle cx='408.0' cy='240' r='3.5'/><circle cx='424.0' cy='240' r='3.7'/><circle cx='440.0' cy='240' r='3.8'/><circle cx='456.0' cy='240' r='3.9'/><circle cx='472.0' cy='240' r='4.0'/><circle cx='488.0' cy='240' r='4.1'/><circle cx='504.0' cy='240' r='4.2'/><circle cx='520.0' cy='240' r='4.3'/><circle cx='536.0' cy='240' r='4.3'/><circle cx='552.0' cy='240' r='4.4'/><circle cx='568.0' cy='240' r='4.4'/><circle cx='584.0' cy='240' r='4.4'/><circle cx='600.0' cy='240' r='4.4'/><circle cx='144' cy='256' r='0.6'/><circle cx='160' cy='256' r='0.8'/><circle cx='176' cy='256' r='1.0'/><circle cx='192' cy='256' r='1.2'/><circle cx='208' cy='256' r='1.4'/><circle cx='224' cy='256' r='1.6'/><circle cx='240' cy='256' r='1.7'/><circle cx='256' cy='256' r='1.9'/><circle cx='272' cy='256' r='2.1'/><circle cx='288' cy='256' r='2.2'/><circle cx='304' cy='256' r='2.4'/><circle cx='320' cy='256' r='2.6'/><circle cx='336' cy='256' r='2.7'/><circle cx='352' cy='256' r='2.9'/><circle cx='368' cy='256' r='3.0'/><circle cx='384' cy='256' r='3.2'/><circle cx='400' cy='256' r='3.3'/><circle cx='416' cy='256' r='3.4'/><circle cx='432' cy='256' r='3.6'/><circle cx='448' cy='256' r='3.7'/><circle cx='464' cy='256' r='3.8'/><circle cx='480' cy='256' r='3.9'/><circle cx='496' cy='256' r='4.0'/><circle cx='512' cy='256' r='4.0'/><circle cx='528' cy='256' r='4.1'/><circle cx='544' cy='256' r='4.1'/><circle cx='560' cy='256' r='4.2'/><circle cx='576' cy='256' r='4.2'/><circle cx='592' cy='256' r='4.2'/><circle cx='152.0' cy='272' r='0.6'/><circle cx='168.0' cy='272' r='0.8'/><circle cx='184.0' cy='272' r='1.0'/><circle cx='200.0' cy='272' r='1.2'/><circle cx='216.0' cy='272' r='1.3'/><circle cx='232.0' cy='272' r='1.5'/><circle cx='248.0' cy='272' r='1.7'/><circle cx='264.0' cy='272' r='1.9'/><circle cx='280.0' cy='272' r='2.0'/><circle cx='296.0' cy='272' r='2.2'/><circle cx='312.0' cy='272' r='2.3'/><circle cx='328.0' cy='272' r='2.5'/><circle cx='344.0' cy='272' r='2.6'/><circle cx='360.0' cy='272' r='2.8'/><circle cx='376.0' cy='272' r='2.9'/><circle cx='392.0' cy='272' r='3.1'/><circle cx='408.0' cy='272' r='3.2'/><circle cx='424.0' cy='272' r='3.3'/><circle cx='440.0' cy='272' r='3.4'/><circle cx='456.0' cy='272' r='3.5'/><circle cx='472.0' cy='272' r='3.6'/><circle cx='488.0' cy='272' r='3.7'/><circle cx='504.0' cy='272' r='3.8'/><circle cx='520.0' cy='272' r='3.9'/><circle cx='536.0' cy='272' r='3.9'/><circle cx='552.0' cy='272' r='4.0'/><circle cx='568.0' cy='272' r='4.0'/><circle cx='584.0' cy='272' r='4.0'/><circle cx='600.0' cy='272' r='4.0'/><circle cx='176' cy='288' r='0.8'/><circle cx='192' cy='288' r='1.0'/><circle cx='208' cy='288' r='1.1'/><circle cx='224' cy='288' r='1.3'/><circle cx='240' cy='288' r='1.5'/><circle cx='256' cy='288' r='1.6'/><circle cx='272' cy='288' r='1.8'/><circle cx='288' cy='288' r='2.0'/><circle cx='304' cy='288' r='2.1'/><circle cx='320' cy='288' r='2.3'/><circle cx='336' cy='288' r='2.4'/><circle cx='352' cy='288' r='2.6'/><circle cx='368' cy='288' r='2.7'/><circle cx='384' cy='288' r='2.8'/><circle cx='400' cy='288' r='3.0'/><circle cx='416' cy='288' r='3.1'/><circle cx='432' cy='288' r='3.2'/><circle cx='448' cy='288' r='3.3'/><circle cx='464' cy='288' r='3.4'/><circle cx='480' cy='288' r='3.5'/><circle cx='496' cy='288' r='3.6'/><circle cx='512' cy='288' r='3.6'/><circle cx='528' cy='288' r='3.7'/><circle cx='544' cy='288' r='3.7'/><circle cx='560' cy='288' r='3.8'/><circle cx='576' cy='288' r='3.8'/><circle cx='592' cy='288' r='3.8'/><circle cx='184.0' cy='304' r='0.7'/><circle cx='200.0' cy='304' r='0.9'/><circle cx='216.0' cy='304' r='1.1'/><circle cx='232.0' cy='304' r='1.2'/><circle cx='248.0' cy='304' r='1.4'/><circle cx='264.0' cy='304' r='1.6'/><circle cx='280.0' cy='304' r='1.7'/><circle cx='296.0' cy='304' r='1.9'/><circle cx='312.0' cy='304' r='2.0'/><circle cx='328.0' cy='304' r='2.2'/><circle cx='344.0' cy='304' r='2.3'/><circle cx='360.0' cy='304' r='2.5'/><circle cx='376.0' cy='304' r='2.6'/><circle cx='392.0' cy='304' r='2.7'/><circle cx='408.0' cy='304' r='2.8'/><circle cx='424.0' cy='304' r='2.9'/><circle cx='440.0' cy='304' r='3.1'/><circle cx='456.0' cy='304' r='3.1'/><circle cx='472.0' cy='304' r='3.2'/><circle cx='488.0' cy='304' r='3.3'/><circle cx='504.0' cy='304' r='3.4'/><circle cx='520.0' cy='304' r='3.4'/><circle cx='536.0' cy='304' r='3.5'/><circle cx='552.0' cy='304' r='3.5'/><circle cx='568.0' cy='304' r='3.6'/><circle cx='584.0' cy='304' r='3.6'/><circle cx='600.0' cy='304' r='3.6'/><circle cx='192' cy='320' r='0.7'/><circle cx='208' cy='320' r='0.9'/><circle cx='224' cy='320' r='1.0'/><circle cx='240' cy='320' r='1.2'/><circle cx='256' cy='320' r='1.3'/><circle cx='272' cy='320' r='1.5'/><circle cx='288' cy='320' r='1.7'/><circle cx='304' cy='320' r='1.8'/><circle cx='320' cy='320' r='2.0'/><circle cx='336' cy='320' r='2.1'/><circle cx='352' cy='320' r='2.2'/><circle cx='368' cy='320' r='2.4'/><circle cx='384' cy='320' r='2.5'/><circle cx='400' cy='320' r='2.6'/><circle cx='416' cy='320' r='2.7'/><circle cx='432' cy='320' r='2.8'/><circle cx='448' cy='320' r='2.9'/><circle cx='464' cy='320' r='3.0'/><circle cx='480' cy='320' r='3.1'/><circle cx='496' cy='320' r='3.1'/><circle cx='512' cy='320' r='3.2'/><circle cx='528' cy='320' r='3.3'/><circle cx='544' cy='320' r='3.3'/><circle cx='560' cy='320' r='3.3'/><circle cx='576' cy='320' r='3.4'/><circle cx='592' cy='320' r='3.4'/><circle cx='200.0' cy='336' r='0.6'/><circle cx='216.0' cy='336' r='0.8'/><circle cx='232.0' cy='336' r='1.0'/><circle cx='248.0' cy='336' r='1.1'/><circle cx='264.0' cy='336' r='1.3'/><circle cx='280.0' cy='336' r='1.4'/><circle cx='296.0' cy='336' r='1.6'/><circle cx='312.0' cy='336' r='1.7'/><circle cx='328.0' cy='336' r='1.9'/><circle cx='344.0' cy='336' r='2.0'/><circle cx='360.0' cy='336' r='2.1'/><circle cx='376.0' cy='336' r='2.2'/><circle cx='392.0' cy='336' r='2.4'/><circle cx='408.0' cy='336' r='2.5'/><circle cx='424.0' cy='336' r='2.6'/><circle cx='440.0' cy='336' r='2.7'/><circle cx='456.0' cy='336' r='2.8'/><circle cx='472.0' cy='336' r='2.8'/><circle cx='488.0' cy='336' r='2.9'/><circle cx='504.0' cy='336' r='3.0'/><circle cx='520.0' cy='336' r='3.0'/><circle cx='536.0' cy='336' r='3.1'/><circle cx='552.0' cy='336' r='3.1'/><circle cx='568.0' cy='336' r='3.1'/><circle cx='584.0' cy='336' r='3.1'/><circle cx='600.0' cy='336' r='3.2'/><circle cx='224' cy='352' r='0.7'/><circle cx='240' cy='352' r='0.9'/><circle cx='256' cy='352' r='1.0'/><circle cx='272' cy='352' r='1.2'/><circle cx='288' cy='352' r='1.3'/><circle cx='304' cy='352' r='1.5'/><circle cx='320' cy='352' r='1.6'/><circle cx='336' cy='352' r='1.8'/><circle cx='352' cy='352' r='1.9'/><circle cx='368' cy='352' r='2.0'/><circle cx='384' cy='352' r='2.1'/><circle cx='400' cy='352' r='2.2'/><circle cx='416' cy='352' r='2.3'/><circle cx='432' cy='352' r='2.4'/><circle cx='448' cy='352' r='2.5'/><circle cx='464' cy='352' r='2.6'/><circle cx='480' cy='352' r='2.7'/><circle cx='496' cy='352' r='2.7'/><circle cx='512' cy='352' r='2.8'/><circle cx='528' cy='352' r='2.8'/><circle cx='544' cy='352' r='2.9'/><circle cx='560' cy='352' r='2.9'/><circle cx='576' cy='352' r='2.9'/><circle cx='592' cy='352' r='2.9'/><circle cx='232.0' cy='368' r='0.7'/><circle cx='248.0' cy='368' r='0.8'/><circle cx='264.0' cy='368' r='1.0'/><circle cx='280.0' cy='368' r='1.1'/><circle cx='296.0' cy='368' r='1.2'/><circle cx='312.0' cy='368' r='1.4'/><circle cx='328.0' cy='368' r='1.5'/><circle cx='344.0' cy='368' r='1.6'/><circle cx='360.0' cy='368' r='1.8'/><circle cx='376.0' cy='368' r='1.9'/><circle cx='392.0' cy='368' r='2.0'/><circle cx='408.0' cy='368' r='2.1'/><circle cx='424.0' cy='368' r='2.2'/><circle cx='440.0' cy='368' r='2.3'/><circle cx='456.0' cy='368' r='2.4'/><circle cx='472.0' cy='368' r='2.4'/><circle cx='488.0' cy='368' r='2.5'/><circle cx='504.0' cy='368' r='2.6'/><circle cx='520.0' cy='368' r='2.6'/><circle cx='536.0' cy='368' r='2.6'/><circle cx='552.0' cy='368' r='2.7'/><circle cx='568.0' cy='368' r='2.7'/><circle cx='584.0' cy='368' r='2.7'/><circle cx='600.0' cy='368' r='2.7'/><circle cx='256' cy='384' r='0.7'/><circle cx='272' cy='384' r='0.9'/><circle cx='288' cy='384' r='1.0'/><circle cx='304' cy='384' r='1.1'/><circle cx='320' cy='384' r='1.3'/><circle cx='336' cy='384' r='1.4'/><circle cx='352' cy='384' r='1.5'/><circle cx='368' cy='384' r='1.6'/><circle cx='384' cy='384' r='1.7'/><circle cx='400' cy='384' r='1.8'/><circle cx='416' cy='384' r='1.9'/><circle cx='432' cy='384' r='2.0'/><circle cx='448' cy='384' r='2.1'/><circle cx='464' cy='384' r='2.2'/><circle cx='480' cy='384' r='2.3'/><circle cx='496' cy='384' r='2.3'/><circle cx='512' cy='384' r='2.4'/><circle cx='528' cy='384' r='2.4'/><circle cx='544' cy='384' r='2.5'/><circle cx='560' cy='384' r='2.5'/><circle cx='576' cy='384' r='2.5'/><circle cx='592' cy='384' r='2.5'/><circle cx='264.0' cy='400' r='0.6'/><circle cx='280.0' cy='400' r='0.8'/><circle cx='296.0' cy='400' r='0.9'/><circle cx='312.0' cy='400' r='1.0'/><circle cx='328.0' cy='400' r='1.2'/><circle cx='344.0' cy='400' r='1.3'/><circle cx='360.0' cy='400' r='1.4'/><circle cx='376.0' cy='400' r='1.5'/><circle cx='392.0' cy='400' r='1.6'/><circle cx='408.0' cy='400' r='1.7'/><circle cx='424.0' cy='400' r='1.8'/><circle cx='440.0' cy='400' r='1.9'/><circle cx='456.0' cy='400' r='2.0'/><circle cx='472.0' cy='400' r='2.0'/><circle cx='488.0' cy='400' r='2.1'/><circle cx='504.0' cy='400' r='2.1'/><circle cx='520.0' cy='400' r='2.2'/><circle cx='536.0' cy='400' r='2.2'/><circle cx='552.0' cy='400' r='2.3'/><circle cx='568.0' cy='400' r='2.3'/><circle cx='584.0' cy='400' r='2.3'/><circle cx='600.0' cy='400' r='2.3'/><circle cx='288' cy='416' r='0.7'/><circle cx='304' cy='416' r='0.8'/><circle cx='320' cy='416' r='0.9'/><circle cx='336' cy='416' r='1.0'/><circle cx='352' cy='416' r='1.2'/><circle cx='368' cy='416' r='1.3'/><circle cx='384' cy='416' r='1.4'/><circle cx='400' cy='416' r='1.5'/><circle cx='416' cy='416' r='1.6'/><circle cx='432' cy='416' r='1.6'/><circle cx='448' cy='416' r='1.7'/><circle cx='464' cy='416' r='1.8'/><circle cx='480' cy='416' r='1.8'/><circle cx='496' cy='416' r='1.9'/><circle cx='512' cy='416' r='2.0'/><circle cx='528' cy='416' r='2.0'/><circle cx='544' cy='416' r='2.0'/><circle cx='560' cy='416' r='2.0'/><circle cx='576' cy='416' r='2.1'/><circle cx='592' cy='416' r='2.1'/><circle cx='312.0' cy='432' r='0.7'/><circle cx='328.0' cy='432' r='0.8'/><circle cx='344.0' cy='432' r='0.9'/><circle cx='360.0' cy='432' r='1.0'/><circle cx='376.0' cy='432' r='1.1'/><circle cx='392.0' cy='432' r='1.2'/><circle cx='408.0' cy='432' r='1.3'/><circle cx='424.0' cy='432' r='1.4'/><circle cx='440.0' cy='432' r='1.5'/><circle cx='456.0' cy='432' r='1.5'/><circle cx='472.0' cy='432' r='1.6'/><circle cx='488.0' cy='432' r='1.7'/><circle cx='504.0' cy='432' r='1.7'/><circle cx='520.0' cy='432' r='1.8'/><circle cx='536.0' cy='432' r='1.8'/><circle cx='552.0' cy='432' r='1.8'/><circle cx='568.0' cy='432' r='1.8'/><circle cx='584.0' cy='432' r='1.9'/><circle cx='600.0' cy='432' r='1.9'/><circle cx='336' cy='448' r='0.7'/><circle cx='352' cy='448' r='0.8'/><circle cx='368' cy='448' r='0.9'/><circle cx='384' cy='448' r='1.0'/><circle cx='400' cy='448' r='1.1'/><circle cx='416' cy='448' r='1.2'/><circle cx='432' cy='448' r='1.2'/><circle cx='448' cy='448' r='1.3'/><circle cx='464' cy='448' r='1.4'/><circle cx='480' cy='448' r='1.4'/><circle cx='496' cy='448' r='1.5'/><circle cx='512' cy='448' r='1.5'/><circle cx='528' cy='448' r='1.6'/><circle cx='544' cy='448' r='1.6'/><circle cx='560' cy='448' r='1.6'/><circle cx='576' cy='448' r='1.6'/><circle cx='592' cy='448' r='1.6'/><circle cx='360.0' cy='464' r='0.6'/><circle cx='376.0' cy='464' r='0.7'/><circle cx='392.0' cy='464' r='0.8'/><circle cx='408.0' cy='464' r='0.9'/><circle cx='424.0' cy='464' r='1.0'/><circle cx='440.0' cy='464' r='1.1'/><circle cx='456.0' cy='464' r='1.1'/><circle cx='472.0' cy='464' r='1.2'/><circle cx='488.0' cy='464' r='1.2'/><circle cx='504.0' cy='464' r='1.3'/><circle cx='520.0' cy='464' r='1.3'/><circle cx='536.0' cy='464' r='1.4'/><circle cx='552.0' cy='464' r='1.4'/><circle cx='568.0' cy='464' r='1.4'/><circle cx='584.0' cy='464' r='1.4'/><circle cx='600.0' cy='464' r='1.4'/><circle cx='400' cy='480' r='0.7'/><circle cx='416' cy='480' r='0.8'/><circle cx='432' cy='480' r='0.8'/><circle cx='448' cy='480' r='0.9'/><circle cx='464' cy='480' r='1.0'/><circle cx='480' cy='480' r='1.0'/><circle cx='496' cy='480' r='1.1'/><circle cx='512' cy='480' r='1.1'/><circle cx='528' cy='480' r='1.1'/><circle cx='544' cy='480' r='1.2'/><circle cx='560' cy='480' r='1.2'/><circle cx='576' cy='480' r='1.2'/><circle cx='592' cy='480' r='1.2'/><circle cx='440.0' cy='496' r='0.7'/><circle cx='456.0' cy='496' r='0.7'/><circle cx='472.0' cy='496' r='0.8'/><circle cx='488.0' cy='496' r='0.8'/><circle cx='504.0' cy='496' r='0.9'/><circle cx='520.0' cy='496' r='0.9'/><circle cx='536.0' cy='496' r='0.9'/><circle cx='552.0' cy='496' r='1.0'/><circle cx='568.0' cy='496' r='1.0'/><circle cx='584.0' cy='496' r='1.0'/><circle cx='600.0' cy='496' r='1.0'/><circle cx='496' cy='512' r='0.6'/><circle cx='512' cy='512' r='0.7'/><circle cx='528' cy='512' r='0.7'/><circle cx='544' cy='512' r='0.7'/><circle cx='560' cy='512' r='0.8'/><circle cx='576' cy='512' r='0.8'/><circle cx='592' cy='512' r='0.8'/>"),
  };
  const TEXTURES = [
    { id: 'tri', n: 'Треугольники', bg: `url("${triUrl}")`, sz: '34px 30px', op: 0.06 },
    { id: 'hex', n: 'Соты', bg: svg(28, 48, "<path d='M14 0l14 8v16L14 32 0 24V8zM14 32v16' fill='none' stroke='#fff' stroke-width='1.2'/>"), sz: '28px 48px', op: 0.06 },
    { id: 'carbon', n: 'Карбон', bg: svg(12, 12, "<rect width='6' height='6' fill='#fff'/><rect x='6' y='6' width='6' height='6' fill='#fff'/>"), sz: '6px 6px', op: 0.025 },
    { id: 'dots', n: 'Точки', bg: svg(16, 16, "<circle cx='8' cy='8' r='1.5' fill='#fff'/>"), sz: '16px 16px', op: 0.09 },
    { id: 'diag', n: 'Диагональ', bg: svg(14, 14, "<path d='M-2 16L16 -2M-2 2L2 -2M12 16l4-4' stroke='#fff' stroke-width='1.6'/>"), sz: '14px 14px', op: 0.045 },
    { id: 'plain', n: 'Ровный', bg: 'none', sz: 'auto', op: 0 },
  ] as const;
  let motif = $state<(typeof MOTIFS)[number]['id'] | (typeof CARD_ART)[number]['id']>('poly');
  const motAt = $derived(MOTIFS.find((x) => x.id === motif)?.at ?? '');
  let motifColor = $state('#ffc300');
  let texture = $state<(typeof TEXTURES)[number]['id'] | (typeof BACK_ART)[number]['id']>('tri');
  let backColor = $state('#ffc300');
  const tex = $derived(TEXTURES.find((x) => x.id === texture));
  const themeOn = (t: (typeof THEMES)[number]) => motif === t.motif && texture === t.texture && motifColor === t.c && backColor === t.b;
  function useTheme(t: (typeof THEMES)[number]) { motif = t.motif; texture = t.texture; motifColor = t.c; backColor = t.b; }
  // «Имя во весь рост»: размер строки — чтобы влезала в ширину карточки
  const nameOf = (c: Cell): [string, string] => (c.mode === 'swap' ? [bigName(c.give[0]?.n ?? 'Обмен')[0], bigName(c.want[0]?.n ?? 'Обмен')[0]] : bigName(c.item?.n ?? ''));
  const cardW = (c: Cell) => (c.mode !== 'swap' && isCar(c) && tuned(c) ? -48 : 0) + ((isCar(c) || c.mode === 'swap') && perRow > 1 ? COL_W * 2 + 10 : perRow < 2 ? BW - 44 : COL_W);
  const fitName = (t: string, w: number) => Math.round(Math.min(118, (w - 24) / Math.max(1, t.length * 0.84)));
  // Надписи: по типу лота (продам жёлтым, куплю голубым…) или одним цветом акцента
  let tint = $state<'mode' | 'one'>('mode');
  let sel = $state<number | null>(null);
  let step = $state(0);
  let seen = $state(0); // до какого шага уже дошли
  const STEPS = ['Профиль', 'Лоты', 'Вид', 'Готово'];
  function go(n: number) { step = n; seen = Math.max(seen, n); sel = null; }
  

  let pickFor = $state<{ id: number; slot: 'item' | 'give' | 'want' } | null>(null);
  function picked(t0: Thing, color?: string) {
    // Выбранный цвет одежды: его картинка и номер в названии (у вариантов на вики своих имён нет)
    const ci = color && t0.colors ? t0.colors.indexOf(color) : -1;
    const t: Thing = ci >= 0 ? { ...t0, img: color!, n: `${t0.n} (цвет ${ci + 1})`, colors: undefined } : t0;
    const c = cells.find((x) => x.id === pickFor?.id);
    if (c && pickFor) {
      if (pickFor.slot === 'item') { c.item = t; if (t.group !== 'vehicles') { c.ft = false; c.parts = noParts(); c.radar = false; if (c.mode === 'rent') c.mode = 'sell'; } }
      else c[pickFor.slot] = [...c[pickFor.slot], t];
    }
    pickFor = null;
  }
  const isCar = (c: Cell) => c.item?.group === 'vehicles';
  const tuned = (c: Cell) => c.ft || PARTS.some((p) => c.parts[p.k] > 0) || c.radar;
  const MAX = 8;
  function addCell() { if (cells.length >= MAX) return; const c = blank(seq++); cells.push(c); sel = c.id; }
  const smallCount = $derived(cells.filter((c, i) => i > 0 && c.mode !== 'swap').length);
  const curLot = $derived(cells.find((c) => c.id === sel));
  function delCell(id: number) { const i = cells.findIndex((c) => c.id === id); cells.splice(i, 1); sel = null; }
  const MODE_TAB: Record<Mode, string> = { sell: 'Продажа', buy: 'Покупка', rent: 'Аренда', swap: 'Обмен' };
  const toggle = (id: number) => (sel = sel === id ? null : id);
  const money = (n: number) => `$${n.toLocaleString('ru-RU').replace(/\u00a0/g, ' ')}`;
  const lvl = (c: Cell, k: PartKey) => (c.ft ? 4 : c.parts[k]);

  function lineOf(c: Cell): string {
    if (c.mode === 'swap') {
      const g = c.give.map((t) => `«${t.n}»`).join(', ') || '…';
      const w = c.want.map((t) => `«${t.n}»`).join(', ') || '…';
      const ex = c.extra === 'mine' ? ` с моей доплатой ${money(c.extraSum)}` : c.extra === 'yours' ? ` с вашей доплатой ${money(c.extraSum)}` : '';
      return `Обменяю ${g} на ${w}${ex}`;
    }
    const name = c.item ? `«${c.item.n}»` : '«…»';
    const tags = !isCar(c) ? '' : c.ft ? ' [F/T]' : PARTS.filter((p) => c.parts[p.k] > 0).map((p) => ` [${p.n} ${c.parts[p.k]}]`).join('');
    const radar = isCar(c) && c.radar ? ' [Антирадар]' : '';
    const price = c.price ? `. ${c.mode === 'buy' ? 'Бюджет' : c.mode === 'rent' ? 'Цена в сутки' : 'Цена'}: ${money(c.price)}` : '';
    return `${MODE_LINE[c.mode]} ${name}${tags}${radar}${price}${c.haggle ? ', торг' : ''}`;
  }
  let copied = $state(false);
  async function copyText() {
    try { await navigator.clipboard.writeText(cells.map(lineOf).join('\n')); copied = true; setTimeout(() => (copied = false), 1500); } catch { /* макет */ }
  }
  // ── Сохранение и профили ──
  const KEY = 'nova.ads';
  const PMAX = 5;
  type Design = {
    cells: Cell[]; nick: string; phone: string; discord: string; show: { nick: boolean; phone: boolean; discord: boolean };
    size: '1080' | '1440' | '4k'; orient: 'v' | 'h'; motif: string; motifColor: string; texture: string; backColor: string; tint: 'mode' | 'one'; accent: string;
  };
  type Prof = { id: string; name: string; d: Design };
  const snap = (): Design => $state.snapshot({ cells, nick, phone, discord, show, size, orient, motif, motifColor, texture, backColor, tint, accent }) as Design;
  function apply(d: Partial<Design>) {
    cells = d.cells?.length ? d.cells : [blank(1)];
    seq = Math.max(0, ...cells.map((c) => c.id)) + 1;
    nick = d.nick ?? ''; phone = d.phone ?? ''; discord = d.discord ?? '';
    show = { nick: true, phone: true, discord: true, ...d.show };
    size = d.size ?? '1080'; orient = d.orient ?? 'v';
    motif = ([...MOTIFS, ...CARD_ART].some((x) => x.id === d.motif) ? d.motif : 'poly') as typeof motif;
    texture = ([...TEXTURES, ...BACK_ART].some((x) => x.id === d.texture) ? d.texture : 'tri') as typeof texture;
    motifColor = d.motifColor ?? '#ffc300'; backColor = d.backColor ?? '#ffc300'; tint = d.tint ?? 'mode'; accent = d.accent ?? '#ffc300';
  }
  function read(): { active: string; profiles: Prof[] } | null {
    try {
      const j = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (j && Array.isArray(j.profiles) && j.profiles.length) return j;
    } catch { /* повреждено — начнём заново */ }
    return null;
  }
  const saved = read();
  let profiles = $state<Prof[]>(saved?.profiles ?? [{ id: 'p1', name: 'Основной', d: snap() }]);
  let active = $state(saved && saved.profiles.some((p) => p.id === saved.active) ? saved.active : profiles[0]!.id);
  if (saved) { apply(profiles.find((p) => p.id === active)!.d); seen = 3; }
  // Любое изменение — в текущий профиль и на диск
  $effect(() => {
    const d = snap();
    const id = active;
    untrack(() => {
      const p = profiles.find((x) => x.id === id);
      if (!p) return;
      p.d = d;
      try { localStorage.setItem(KEY, JSON.stringify({ active: id, profiles: $state.snapshot(profiles) })); } catch { /* место кончилось — останется до перезапуска */ }
    });
  });
  function useProf(id: string) { if (id === active) return; active = id; apply(profiles.find((p) => p.id === id)!.d); sel = null; }
  function addProf() {
    if (profiles.length >= PMAX) return;
    let n = profiles.length + 1;
    while (profiles.some((p) => p.name === `Профиль ${n}`)) n++;
    // Новый профиль — копия контактов и оформления, лоты пустые
    const d = { ...snap(), cells: [blank(1)] };
    const id = `p${Date.now()}`;
    profiles.push({ id, name: `Профиль ${n}`, d });
    active = id; apply(d); sel = null; go(1);
  }
  let renaming = $state(false);
  function delProf(id: string) {
    if (profiles.length < 2) return;
    const i = profiles.findIndex((p) => p.id === id);
    profiles.splice(i, 1);
    if (active === id) { active = profiles[Math.max(0, i - 1)]!.id; apply(profiles.find((p) => p.id === active)!.d); }
  }
  // ── Картинка: PNG в «Загрузки» и в буфер обмена ──
  const OUT_W = { v: { '1080': 1080, '1440': 1440, '4k': 2160 }, h: { '1080': 1920, '1440': 2560, '4k': 3840 } } as const;
  let bannerEl = $state<HTMLDivElement>();
  let saving = $state(false);
  let outFile = $state<{ path: string; copied: boolean } | null>(null);
  let saveErr = $state('');
  const dataUrls = new Map<string, string>();
  // Если какая-то картинка не загрузится — прозрачная точка вместо неё, а не ошибка всей сборки
  const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  // Журнал сохранения: что делали и что сломалось — кнопкой копируется для автора
  let logLines: string[] = [];
  let logCopied = $state(false);
  const t0 = { v: 0 };
  const kb = (n: number) => `${Math.round(n / 1024)} КБ`;
  function log(m: string) { logLines.push(`${String(Math.round(performance.now() - t0.v)).padStart(6)} мс  ${m}`); }
  async function copyLog() {
    try { await navigator.clipboard.writeText(logLines.join('\n')); logCopied = true; setTimeout(() => (logCopied = false), 1500); } catch { /* буфер недоступен */ }
  }
  // Картинку с CDN уменьшаем до нужного размера и пережимаем в WebP — так снимок баннера весит в разы меньше
  async function shrink(d: string, maxW: number): Promise<string> {
    const im = new Image();
    im.src = d;
    await im.decode();
    const r = Math.min(1, maxW / im.naturalWidth);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(im.naturalWidth * r)); cv.height = Math.max(1, Math.round(im.naturalHeight * r));
    cv.getContext('2d')!.drawImage(im, 0, 0, cv.width, cv.height);
    const out = cv.toDataURL('image/webp', 0.92);
    return out.startsWith('data:image/webp') ? out : cv.toDataURL('image/png');
  }
  async function inlineImages(root: HTMLElement, k: number) {
    // Картинки CDN подменяем на data:URL — иначе браузер не даст собрать из них PNG
    const imgs = [...root.querySelectorAll('img')];
    log(`картинок на баннере: ${imgs.length}`);
    await Promise.all(imgs.map(async (im) => {
      const src = im.dataset.src ?? im.getAttribute('src') ?? '';
      if (src.startsWith('data:')) return;
      if (!src.startsWith('https://')) { log(`картинка с непонятным адресом: «${src.slice(0, 80)}»`); return; }
      const need = Math.ceil(im.getBoundingClientRect().width * k);
      const key = `${src}|${need}`;
      let d = dataUrls.get(key);
      if (!d) {
        const raw = await backend.adsImage(src).catch((e) => { log(`картинка ${src.replace(CDN, '')}: не скачалась — ${why(e)}`); throw e; });
        d = await shrink(raw, need);
        log(`картинка ${src.replace(CDN, '')}: ${raw.slice(5, raw.indexOf(';'))} ${kb(raw.length)} → ${kb(d.length)} (ширина ${need})`);
        dataUrls.set(key, d);
      }
      im.dataset.src = src;
      im.src = d;
      await im.decode().catch(() => {});
    }));
  }
  // data:URL → Blob без fetch (fetch к data: запрещён правилами безопасности программы)
  function dataToBlob(url: string): Blob {
    const i = url.indexOf(',');
    const head = url.slice(5, i);
    const type = head.split(';')[0] || 'application/octet-stream';
    if (head.includes(';base64')) {
      const bin = atob(url.slice(i + 1));
      const a = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k);
      return new Blob([a], { type });
    }
    return new Blob([decodeURIComponent(url.slice(i + 1))], { type });
  }
  function why(e: unknown): string {
    if (e instanceof Event) {
      const t = e.target as HTMLImageElement | null;
      const src = t?.src ?? '';
      return `${e.type} у ${t?.tagName ?? '?'} (${src.slice(0, 32)}… ${src.length} симв.)`;
    }
    return e instanceof Error ? e.message : String(e);
  }
  // После сбоя: снимок как SVG — сколько весит и открывается ли он вообще; затем проба в маленьком размере
  async function diagnose(node: HTMLElement) {
    try {
      const svg = await toSvg(node, { cacheBust: false, imagePlaceholder: BLANK });
      log(`SVG-снимок: ${kb(svg.length)}`);
      const ok = await new Promise<string>((res) => { const im = new Image(); im.onload = () => res(`открывается (${im.naturalWidth}×${im.naturalHeight})`); im.onerror = (ev) => res(`НЕ открывается: ${why(ev)}`); im.src = svg; });
      log(`SVG-снимок ${ok}`);
    } catch (e) { log(`SVG-снимок не собрался: ${why(e)}`); }
    try {
      const small = await toPng(node, { pixelRatio: 1, cacheBust: false, skipAutoScale: true, imagePlaceholder: BLANK });
      log(`проба 1:1 — получилось, ${kb(small.length)}`);
    } catch (e) { log(`проба 1:1 — тоже не вышло: ${why(e)}`); }
    try {
      const bare = await toPng(node, { pixelRatio: 1, cacheBust: false, skipAutoScale: true, skipFonts: true, filter: (n) => !(n instanceof HTMLImageElement) });
      log(`проба без шрифтов и картинок — получилось, ${kb(bare.length)}`);
    } catch (e) { log(`проба без шрифтов и картинок — тоже не вышло: ${why(e)}`); }
  }
  let stage = '';
  async function saveImage() {
    if (!bannerEl || saving) return;
    saving = true; saveErr = ''; outFile = null; sel = null;
    logLines = []; t0.v = performance.now();
    log(`NOVA HELPER ${APP_CHANGELOG[0]?.version ?? '?'} · ${navigator.userAgent}`);
    log(`формат ${orient === 'h' ? 'горизонтальный' : 'вертикальный'}, размер ${size}, лотов ${cells.length}, рисунок ${motif}, фон ${texture}`);
    try {
      capturing = true;
      await tick();
      const k = OUT_W[orient][size] / FULL_W;
      stage = 'картинки лотов';
      await inlineImages(bannerEl, k);
      await document.fonts.ready;
      const w = Math.round(BW * k), h = Math.round(bannerEl.offsetHeight * k);
      log(`шрифты: ${document.fonts.status}, холст ${w}×${h}, баннер ${BW}×${bannerEl.offsetHeight}`);
      stage = 'сборка картинки';
      let png: string;
      try {
        png = await toPng(bannerEl, { pixelRatio: 1, canvasWidth: w, canvasHeight: h, cacheBust: false, skipAutoScale: true, imagePlaceholder: BLANK });
        log(`PNG собран: ${kb(png.length)}`);
      } catch (e1) {
        log(`toPng не смог: ${why(e1)}`);
        await diagnose(bannerEl);
        throw e1;
      }
      capturing = false;
      stage = 'запись в «Загрузки»';
      const name = `NOVA объявление ${profiles.find((p) => p.id === active)?.name ?? ''}`.trim();
      const path = await backend.adsSave(name, png);
      log(`записан: ${path}`);
      let copiedImg = false;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': dataToBlob(png) })]);
        copiedImg = true;
      } catch { /* буфер недоступен — файл всё равно сохранён */ }
      outFile = { path, copied: copiedImg };
    } catch (e) {
      saveErr = `Не получилось сохранить картинку (${stage}): ${why(e)}`;
      log(`ОШИБКА на шаге «${stage}»: ${why(e)}${e instanceof Error && e.stack ? `\n${e.stack}` : ''}`);
    } finally {
      capturing = false; saving = false;
    }
  }
  const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;
</script>

<div class="ads">
  <!-- Профили: разные наборы лотов и оформления -->
  <div class="profs" role="tablist" aria-label="Профили объявлений">
    {#each profiles as p (p.id)}
      {#if p.id === active && renaming}
        <!-- svelte-ignore a11y_autofocus -->
        <input class="pren" bind:value={p.name} maxlength="24" autofocus onblur={() => { p.name = p.name.trim() || 'Профиль'; renaming = false; }} onkeydown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.currentTarget as HTMLInputElement).blur(); }} />
      {:else}
        <span class="pr0" class:on={p.id === active}>
          <button role="tab" aria-selected={p.id === active} onclick={() => useProf(p.id)} ondblclick={() => { if (p.id === active) renaming = true; }}>{p.name}</button>
          {#if p.id === active}
            <button class="pi" title="Переименовать" aria-label="Переименовать профиль" onclick={() => (renaming = true)}><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg></button>
            {#if profiles.length > 1}<button class="pi" title="Удалить" aria-label="Удалить профиль" onclick={() => delProf(p.id)}><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg></button>{/if}
          {/if}
        </span>
      {/if}
    {/each}
    {#if profiles.length < PMAX}<button class="padd" onclick={addProf}><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>Новый профиль</button>{/if}
    <span class="pcnt">{profiles.length} из {PMAX}</span>
  </div>
  <!-- Шаги -->
  <ol class="steps">
    {#each STEPS as n, i (n)}
      <li class:on={step === i} class:done={i < step || (i <= seen && i !== step)}>
        <button disabled={i > seen} onclick={() => go(i)} aria-current={step === i ? 'step' : undefined}>
          <span class="sn">{#if i < seen && step !== i}<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg>{:else}{i + 1}{/if}</span>
          <span class="st">{n}</span>
        </button>
      </li>
    {/each}
  </ol>

  <div class="body" class:final={step === 3}>
    {#if step < 3}
      <section class="pane">
        {#if step === 0}
          <h2>Кто продаёт</h2>
          <p class="hint">Эти данные будут в шапке баннера. Ненужное можно скрыть.</p>
          {#each [{ k: 'nick', n: 'Ник в игре', ph: 'Имя Фамилия' }, { k: 'phone', n: 'Телефон в игре', ph: '000-00-00' }, { k: 'discord', n: 'Discord', ph: 'ваш ник' }] as const as f (f.k)}
            <label class="big" class:off={!show[f.k]}>
              <span class="bl2"><span class="cl">{f.n}</span>
                {#if f.k === 'nick'}<input bind:value={nick} placeholder={f.ph} />{:else if f.k === 'phone'}<input bind:value={phone} placeholder={f.ph} />{:else}<input bind:value={discord} placeholder={f.ph} />{/if}
              </span>
              <button class="tg" class:on={show[f.k]} role="switch" aria-checked={show[f.k]} aria-label="Показывать «{f.n}» на баннере" onclick={(e) => { e.preventDefault(); show[f.k] = !show[f.k]; }}><i></i></button>
            </label>
          {/each}

        {:else if step === 1 && !curLot}
          <h2>Что в объявлении</h2>
          <p class="hint">Добавьте вещи, которые продаёте, покупаете, сдаёте или меняете.</p>
          <div class="list">
            {#each cells as c (c.id)}
              <div class="lrow">
                <button class="lopen" onclick={() => (sel = c.id)}>
                  <span class="th">{#if c.mode === 'swap'}<svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>{:else if c.item}<img src={c.item.img} alt="" />{:else}<i>?</i>{/if}</span>
                  <span class="lt"><b>{c.mode === 'swap' ? `${c.give[0]?.n ?? '…'} → ${c.want[0]?.n ?? '…'}` : (c.item?.n ?? 'Предмет не выбран')}</b><small><em class="mb m-{c.mode}">{MODE_TAB[c.mode]}</em>{#if c.mode !== 'swap' && c.price}{money(c.price)}{/if}</small></span>
                  <span class="ed">Изменить</span>
                </button>
                <button class="x" aria-label="Удалить лот" onclick={() => delCell(c.id)}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
              </div>
            {/each}
            {#if cells.length < MAX}<button class="addlot" onclick={addCell}><span>+</span>Добавить лот <small>{cells.length} из {MAX}</small></button>{:else}<p class="hint">Максимум {MAX} лотов на одном баннере.</p>{/if}
          </div>

        {:else if step === 1 && curLot}
          {@const c = curLot}
          <button class="back" onclick={() => (sel = null)}><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg>Все лоты</button>
          <h2>Лот {cells.indexOf(c) + 1}</h2>
          <span class="cl">Что делаем</span>
          <div class="modes" role="radiogroup" aria-label="Тип лота">
            {#each ['sell', 'buy', 'rent', 'swap'] as const as m (m)}{#if m !== 'rent' || !c.item || isCar(c)}
              <button role="radio" aria-checked={c.mode === m} class:on={c.mode === m} class="m-{m}" onclick={() => (c.mode = m)}><b>{MODE_TAB[m]}</b></button>
            {/if}{/each}
          </div>
          {#if c.mode === 'swap'}
            <div class="sw2">
              {#each [['give', 'Отдаю'], ['want', 'Хочу взамен']] as const as [slot, n] (slot)}
                <div class="sd"><span class="cl">{n}</span>
                  {#each c[slot] as t, j (t.r + j)}<div class="mi"><img src={t.img} alt="" /><span>{t.n}</span><button class="x sm" aria-label="Убрать {t.n}" onclick={() => c[slot].splice(j, 1)}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>{/each}
                  <button class="addi" onclick={() => (pickFor = { id: c.id, slot })}>+ Из каталога</button>
                </div>
              {/each}
            </div>
            <span class="cl">Доплата</span>
            <div class="seg" role="radiogroup" aria-label="Доплата">{#each [['none', 'Без доплаты'], ['mine', 'Доплачу я'], ['yours', 'Доплатите вы']] as const as [k, n] (k)}<button role="radio" aria-checked={c.extra === k} class:on={c.extra === k} onclick={() => (c.extra = k)}>{n}</button>{/each}</div>
            {#if c.extra !== 'none'}<label class="big"><span class="bl2"><span class="cl">Сумма доплаты, $</span><input type="number" min="0" step="10000" bind:value={c.extraSum} /></span></label>{/if}
          {:else}
            <span class="cl">Предмет</span>
            <button class="item" onclick={() => (pickFor = { id: c.id, slot: 'item' })}>
              {#if c.item}<img src={c.item.img} alt="" /><span><b>{c.item.n}</b><small>{c.item.sub}</small></span><em>Сменить</em>
              {:else}<i>+</i><span><b>Выбрать из каталога NOVA</b><small>Транспорт, предметы, одежда, тюнинг</small></span>{/if}
            </button>
            <div class="pr">
              <label class="big"><span class="bl2"><span class="cl">{c.mode === 'buy' ? 'Бюджет, $' : c.mode === 'rent' ? 'Цена за сутки, $' : 'Цена, $'}</span><input type="number" min="0" step="10000" bind:value={c.price} /></span></label>
              <button class="chk" class:on={c.haggle} role="switch" aria-checked={c.haggle} onclick={() => (c.haggle = !c.haggle)}><i></i>Торг</button>
            </div>
            {#if isCar(c)}
              <details class="tune" open={tuned(c)}>
                <summary><span>Тюнинг машины</span><small>{c.ft ? 'F/T' : PARTS.filter((p) => c.parts[p.k]).length ? `${PARTS.filter((p) => c.parts[p.k]).length} из 5 деталей` : 'Сток'}{c.radar ? ' · антирадар' : ''}</small><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></summary>
                <div class="tr"><button class="chk" class:on={c.ft} role="switch" aria-checked={c.ft} onclick={() => (c.ft = !c.ft)}><i></i>F/T — полный тюнинг</button><button class="chk" class:on={c.radar} role="switch" aria-checked={c.radar} onclick={() => (c.radar = !c.radar)}><i></i>Антирадар</button></div>
                {#each PARTS as p (p.k)}
                  <div class="pe" class:dim={c.ft}>
                    <span>{p.n}</span>
                    <span class="lv" role="radiogroup" aria-label={p.n}>{#each [0, 1, 2, 3, 4] as n (n)}<button role="radio" aria-checked={lvl(c, p.k) === n} class:fill={n > 0 && lvl(c, p.k) >= n} class:on={lvl(c, p.k) === n} disabled={c.ft} onclick={() => (c.parts[p.k] = n)}>{n === 0 ? 'Сток' : n}</button>{/each}</span>
                  </div>
                {/each}
              </details>
            {/if}
          {/if}

        {:else if step === 2}
          <h2>Как выглядит</h2>
          <p class="hint">Выбери оформление под себя. Баннер справа меняется сразу.</p>
          <div class="dz">
            <div class="dh"><b>Готовые темы</b></div>
            <div class="tiles" role="group" aria-label="Готовые темы">{#each THEMES as t (t.n)}<button aria-pressed={themeOn(t)} class:on={themeOn(t)} onclick={() => useTheme(t)}><i class="thm" style="--cc: {t.c}"><AdsArt kind="b" id={t.texture} color={t.b} small /><u>{#if t.motif === 'a-name'}<span class="big2 mini"><b>918</b><b class="o">Spyder</b></span>{:else}<AdsArt kind="c" id={t.motif} color={t.c} small />{/if}</u></i><small>{t.n}</small></button>{/each}</div>
          </div>
          <div class="dz">
            <div class="dh"><b>Рисунок в карточках</b><span class="sws">{#each SW as c (c)}<button class:on={motifColor === c} style="--c: {c}" aria-label="Цвет {c}" onclick={() => (motifColor = c)}></button>{/each}<label class="own" class:on={!SW.includes(motifColor)} title="Свой цвет"><input type="color" bind:value={motifColor} /></label></span></div>
            <div class="tiles" role="radiogroup" aria-label="Рисунок в карточках">{#each CARD_ART as x (x.id)}<button role="radio" aria-checked={motif === x.id} class:on={motif === x.id} onclick={() => (motif = x.id)}><i style="--cc: {motifColor}">{#if x.id === 'a-name'}<span class="big2 mini"><b>918</b><b class="o">Spyder</b></span>{:else}<AdsArt kind="c" id={x.id} color={motifColor} small />{/if}</i><small>{x.n}</small></button>{/each}</div>
            <details class="prev" open={!isArt(motif)}><summary>Простые рисунки</summary><div class="tiles">{#each MOTIFS as x (x.id)}<button role="radio" aria-checked={motif === x.id} class:on={motif === x.id} onclick={() => (motif = x.id)}><i style="--cc: {motifColor}; --at: {x.at}">{#if x.id !== 'none'}<span class="mot mo-{x.id}" style="mask-image: {MASK[x.id] ?? 'none'}"></span>{/if}</i><small>{x.n}</small></button>{/each}</div></details>
          </div>
          <div class="dz">
            <div class="dh"><b>Фон баннера</b><span class="sws">{#each SW as c (c)}<button class:on={backColor === c} style="--c: {c}" aria-label="Цвет {c}" onclick={() => (backColor = c)}></button>{/each}<label class="own" class:on={!SW.includes(backColor)} title="Свой цвет"><input type="color" bind:value={backColor} /></label></span></div>
            <div class="tiles" role="radiogroup" aria-label="Фон баннера">{#each BACK_ART as x (x.id)}<button role="radio" aria-checked={texture === x.id} class:on={texture === x.id} onclick={() => (texture = x.id)}><i><AdsArt kind="b" id={x.id} color={backColor} small /></i><small>{x.n}</small></button>{/each}</div>
            {#if texture === 'a-color'}<p class="hint sm">У «Цветных волн» цвета свои, выбранный цвет на них не действует.</p>{/if}
            <details class="prev" open={!isArt(texture)}><summary>Простые фоны</summary><div class="tiles">{#each TEXTURES as x (x.id)}<button role="radio" aria-checked={texture === x.id} class:on={texture === x.id} onclick={() => (texture = x.id)}><i class="tx" style="--bc: {backColor}"><span style="background-image: {x.bg}; background-size: {x.sz}; opacity: {Math.min(x.op * 3, 0.3)}"></span></i><small>{x.n}</small></button>{/each}</div></details>
          </div>
          <div class="dz">
            <div class="dh"><b>Цвет надписей</b></div>
            <div class="seg2" role="radiogroup" aria-label="Цвет надписей">{#each [['mode', 'По типу лота'], ['one', 'Один цвет']] as const as [k, n] (k)}<button role="radio" aria-checked={tint === k} class:on={tint === k} onclick={() => (tint = k)}>{n}</button>{/each}</div>
            {#if tint === 'mode'}<p class="hint sm"><i style="color:#ffc300">Продам</i> · <i style="color:#5cb4ff">Куплю</i> · <i style="color:#2ee59d">Сдам</i> · <i style="color:#c4a0ff">Обмен</i></p>
            {:else}<span class="sws">{#each SW as c (c)}<button class:on={accent === c} style="--c: {c}" aria-label="Цвет {c}" onclick={() => (accent = c)}></button>{/each}<label class="own" class:on={!SW.includes(accent)} title="Свой цвет"><input type="color" bind:value={accent} /></label></span>{/if}
          </div>
          <span class="cl">Формат картинки</span>
          <div class="orient" role="radiogroup" aria-label="Формат картинки">{#each [['v', 'Вертикальная', 'Для ленты и телефона'], ['h', 'Горизонтальная', 'Широкая, для каналов на ПК']] as const as [k, n, d] (k)}<button role="radio" aria-checked={orient === k} class:on={orient === k} onclick={() => (orient = k)}><i class="o-{k}"></i><b>{n}</b><small>{d}</small></button>{/each}</div>
          <span class="cl">Размер картинки</span>
          <div class="sizes" role="radiogroup" aria-label="Размер картинки">{#each [['1080', '1080p', 'Хватит для Discord'], ['1440', '1440p', 'Чётче на больших экранах'], ['4k', '4K', 'Максимум, файл тяжелее']] as const as [k, n, d] (k)}<button role="radio" aria-checked={size === k} class:on={size === k} onclick={() => (size = k)}><b>{n}</b><small>{d}</small></button>{/each}</div>
        {/if}

        <div class="nav">
          {#if step > 0 && !(step === 1 && curLot)}<button class="ghost" onclick={() => go(step - 1)}>Назад</button>{/if}
          <span class="grow"></span>
          {#if step === 1 && curLot}<button class="next" onclick={() => (sel = null)}>Готово, к лотам</button>
          {:else}<button class="next" onclick={() => go(step + 1)}>{step === 2 ? 'Показать баннер' : 'Далее'}</button>{/if}
        </div>
      </section>
    {/if}

    <!-- Баннер: справа на шагах 1–3, крупно на «Готово» -->
    <div class="view">
      {#if step === 3}
        <div class="sum">
          <button onclick={() => go(0)}><small>Профиль</small><b>{[show.nick && nick, show.phone && phone, show.discord && discord].filter(Boolean).join(' · ') || 'Не заполнено'}</b></button>
          <button onclick={() => go(1)}><small>Лоты</small><b>{cells.length} шт.</b></button>
          <button onclick={() => go(2)}><small>Вид</small><b><i class="cdot" style="--c: {accent}"></i>{size === '4k' ? '4K' : size + 'p'}</b></button>
        </div>
      {/if}
      <div class="stage" bind:clientWidth={stageW}>
        <div bind:this={bannerEl} class="banner t-{tint}" class:h={orient === 'h'} class:backart={!tex} style="width: {BW}px; zoom: {fit}; --a: {tint === 'one' ? accent : '#ffc300'}; --bc: {backColor}; --cc: {motifColor}; --at: {motAt}">
          {#if tex}<span class="btex" style="background-image: {tex.bg}; background-size: {tex.sz}; opacity: {tex.op}"></span>{:else}<AdsArt kind="b" id={texture} color={backColor} />{/if}
          <div class="bh" class:narrow>
            <span class="who"><b>{show.nick && nick ? nick : 'Объявление'}</b></span>
            {#if !narrow}<span class="grow"></span>{/if}
            {#if (show.phone && phone) || (show.discord && discord)}
              <span class="cts">
                {#if show.phone && phone}<span class="ct"><svg class="fi" viewBox="0 0 24 24"><path d={I_PHONE} /></svg><span><small>Телефон в игре</small>{phone}</span></span>{/if}
                {#if show.discord && discord}<span class="ct"><svg class="fi" viewBox="0 0 24 24"><path d={I_DISCORD} /></svg><span><small>Discord</small>{discord}</span></span>{/if}
              </span>
            {/if}
            {#if brandTop}<span class="grow"></span><span class="bf top"><Logo size={34} /><b>NOVA <i>HELPER</i></b></span>{/if}
          </div>
          <div class="grid" class:one={perRow < 2} class:few={perRow <= 2} style="grid-template-columns: repeat({perRow}, minmax(0, 1fr))">
            {#each cells as c, ci (c.id)}
              <div class="bc m-{c.mode}" class:arted={isArt(motif)} class:car={isCar(c) || c.mode === 'swap'} class:sel={sel === c.id}>
                {#if motif === 'a-name'}
                  {@const [n1, n2] = nameOf(c)}
                  <span class="big2" class:tuned={c.mode !== 'swap' && isCar(c) && tuned(c)} aria-hidden="true"><b style="font-size: {fitName(n1, cardW(c))}px">{n1}</b><b class="o" style="font-size: {Math.min(92, fitName(n2, cardW(c)))}px">{n2}</b></span>
                {:else if isArt(motif)}
                  <AdsArt kind="c" id={motif} color={motifColor} seed={ci} />
                  {#if motif === 'a-blueprint' && isCar(c) && c.item}<span class="call">{bigName(c.item.n).join(' ')}</span>{/if}
                {:else if motif !== 'none'}<span class="mot mo-{motif}" style="mask-image: {MASK[motif] ?? 'none'}"></span>{/if}
                <span class="hd"><b class="mode">{c.mode === 'swap' ? 'Обмен' : MODE[c.mode]}</b>{#if c.haggle && c.mode !== 'swap'}<span class="hg">Торг</span>{/if}</span>
                <span class="mid">
                  {#if c.mode !== 'swap' && isCar(c) && tuned(c)}
                    <span class="tn">{#if c.ft}<em class="ft">F/T</em>{:else}{#each PARTS.filter((p) => c.parts[p.k] > 0) as p (p.k)}<em title={p.n}><svg viewBox="0 0 24 24"><path d={ICON[p.k]} /></svg>{c.parts[p.k]}</em>{/each}{/if}{#if c.radar}<em title="Антирадар"><svg viewBox="0 0 24 24"><path d={ICON.radar} /></svg><svg class="ok" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg></em>{/if}</span>
                  {/if}
                  <span class="im">
                    {#if c.mode === 'swap'}
                      <span class="swr">
                        <span class="sv">{#if c.give[0]?.img}<img src={c.give[0].img} alt="" />{:else if c.give[0]}<svg class="noimg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10" /></svg>{/if}</span>
                        <span class="ar"><svg viewBox="0 0 24 24"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg></span>
                        <span class="sv">{#if c.want[0]?.img}<img src={c.want[0].img} alt="" />{:else if c.want[0]}<svg class="noimg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10" /></svg>{/if}</span>
                      </span>
                    {:else if c.item?.img}<img src={c.item.img} alt="" />{:else if c.item}<svg class="noimg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10" /></svg>{/if}
                  </span>
                </span>
                <b class="nm">{#if c.mode === 'swap'}{c.give.map((t) => t.n).join(', ') || 'Что отдаю'} → {c.want.map((t) => t.n).join(', ') || 'что хочу'}{:else}{c.item?.n ?? 'Название'}{/if}</b>
                <span class="pr">
                  {#if c.mode === 'swap'}{#if c.extra !== 'none' && c.extraSum}+{money(c.extraSum)}<small>{c.extra === 'mine' ? 'доплачу' : 'с вас'}</small>{:else}<small class="solo">без доплаты</small>{/if}
                  {:else if !c.price}<small class="solo">цена договорная</small>
                  {:else}{#if c.mode === 'buy'}<small class="pre">до</small>{/if}{money(c.price)}{#if c.mode === 'rent'}<small>/ сутки</small>{/if}{/if}
                </span>
              </div>
            {/each}
          </div>
          {#if !brandTop}<div class="bf"><Logo size={30} /><b>NOVA <i>HELPER</i></b></div>{/if}
        </div>
      </div>
      {#if step === 3}
        <div class="acts">
          <button class="cta" disabled={saving} onclick={saveImage}>{saving ? 'Сохраняю…' : 'Сохранить картинку'}</button>
          <button class="cta ghost" onclick={copyText}>{copied ? 'Текст скопирован' : 'Скопировать текст для игры'}</button>
        </div>
        {#if outFile}
          <div class="okmsg" role="status">
            <svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" /></svg>
            <span><b>Сохранено в «Загрузки»</b><small>{fileName(outFile.path)}{outFile.copied ? ' · картинка скопирована, можно сразу вставить в Discord (Ctrl+V)' : ''}</small></span>
            {#if backend.isTauri}<button onclick={() => outFile && backend.adsReveal(outFile.path)}>Показать в папке</button>{/if}
            <button class="lg" onclick={copyLog}>{logCopied ? 'Скопировано' : 'Лог'}</button>
          </div>
        {/if}
        {#if saveErr}<div class="err" role="alert"><span>{saveErr}</span><button onclick={copyLog}>{logCopied ? 'Скопировано' : 'Скопировать лог для автора'}</button></div>{/if}
        <div class="line"><span class="cl">Текст для объявления в игре</span><p>{cells.map(lineOf).join('\n')}</p></div>
      {/if}
    </div>
  </div>
</div>

{#if pickFor}<CatalogModal onpick={picked} onclose={() => (pickFor = null)} />{/if}

<style>
  @font-face { font-family: 'NovaWord'; src: url('../../assets/fonts/montserrat-latin-900-italic.woff2') format('woff2'); font-weight: 900; font-style: italic; }
  .ads { --y: #ffc300; --ink: #f2f2f2; --mut: #8f8f8f; --s1: var(--k1, #1a1a1a); --s2: var(--k2, #232323); --s3: #2c2c2c;
    font-family: 'Geologica', var(--font, sans-serif); flex: 1; min-height: 0; overflow-y: auto; width: 100%; max-width: 1400px; margin: 0 auto; padding: 0 16px 28px; box-sizing: border-box;
    display: flex; flex-direction: column; gap: 16px; }
  button { font: inherit; color: inherit; }
  svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }
  .grow { flex: 1; }
  .cl { font-size: 12px; font-weight: 500; color: var(--mut); }
  :is(button, input):focus-visible { outline: 2px solid var(--y); outline-offset: 2px; }

  /* ── Конструктор ── */
  .tg { all: unset; cursor: pointer; width: 34px; height: 20px; border-radius: 99px; background: #444; position: relative; transition: background 0.15s; }
  .tg i { position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #ddd; transition: transform 0.15s; }
  .tg.on { background: var(--y); } .tg.on i { transform: translateX(14px); background: #111; }

  .th { width: 56px; height: 42px; border-radius: 10px; background: rgb(0 0 0 / 0.25); display: grid; place-items: center; color: var(--y); flex-shrink: 0; }
  .th img { max-width: 52px; max-height: 38px; object-fit: contain; }
  .th i { font-style: normal; font-size: 20px; }
  .lt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .lt b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lt small { font-size: 12.5px; color: var(--mut); display: flex; align-items: center; gap: 8px; }
  .mb { font-style: normal; font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px; background: rgb(255 195 0 / 0.14); color: var(--y); }
  .mb.m-buy { background: rgb(62 166 255 / 0.14); color: #5cb4ff; }
  .mb.m-swap { background: rgb(176 124 255 / 0.16); color: #c4a0ff; }
  .mb.m-rent { background: rgb(46 229 157 / 0.14); color: #2ee59d; }
  .seg { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: rgb(0 0 0 / 0.28); }
  .seg button { all: unset; cursor: pointer; flex: 1; text-align: center; padding: 8px 6px; border-radius: 9px; font-size: 13px; font-weight: 600; color: #bdbdbd; white-space: nowrap; transition: background 0.15s, color 0.15s; }
  .seg button:hover { color: #fff; }
  .seg button.on { background: var(--ink); color: #111; }
  .item { all: unset; cursor: pointer; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 14px; background: rgb(0 0 0 / 0.28); transition: box-shadow 0.15s; }
  .item:hover { box-shadow: inset 0 0 0 1px rgb(255 195 0 / 0.6); }
  .item img { width: 64px; height: 46px; object-fit: contain; }
  .item > i { width: 64px; height: 46px; display: grid; place-items: center; font-style: normal; font-size: 22px; color: var(--y); border-radius: 10px; border: 1.5px dashed rgb(255 195 0 / 0.5); box-sizing: border-box; }
  .item span { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .item b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .item small { font-size: 12px; color: var(--mut); }
  .item em { font-style: normal; font-size: 12px; font-weight: 600; color: var(--y); }
  .pr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  .chk { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 36px; border-radius: 12px; background: rgb(0 0 0 / 0.28); font-size: 13px; font-weight: 600; color: #cfcfcf; }
  .chk i { width: 16px; height: 16px; border-radius: 5px; box-shadow: inset 0 0 0 2px #5a5a5a; transition: background 0.15s; }
  .chk.on { color: #fff; }
  .chk.on i { background: var(--y) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23111' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12l5 5 9-10'/%3E%3C/svg%3E") center / 12px no-repeat; box-shadow: none; }
  .tune-ed { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 14px; background: rgb(0 0 0 / 0.28); }
  .tr { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
  .tr .chk { min-height: 30px; padding: 0 10px; background: var(--s3); }
  .pe { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 500; }
  .pe.dim { opacity: 0.45; }
  .lv { display: flex; gap: 3px; }
  .lv button { all: unset; cursor: pointer; min-width: 28px; height: 28px; padding: 0 7px; box-sizing: border-box; display: grid; place-items: center; border-radius: 8px; font-size: 12px; font-weight: 700; background: var(--s3); color: #8a8a8a; transition: background 0.15s, color 0.15s; }
  .lv button.fill { background: rgb(255 195 0 / 0.2); color: var(--y); }
  .lv button.on { background: var(--y); color: #111; }
  .lv button:first-child.on { background: var(--ink); }
  .lv button:disabled { cursor: default; }
  .sw2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .sd { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 12px; background: rgb(0 0 0 / 0.28); }
  .mi { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
  .mi img { width: 40px; height: 30px; object-fit: contain; }
  .mi span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { all: unset; cursor: pointer; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 6px; color: var(--mut); font-size: 16px; }
  .x:hover { background: var(--s3); color: #fff; }
  .addi { all: unset; cursor: pointer; font-size: 13px; font-weight: 600; color: var(--y); padding: 4px 0; }
  .addlot { all: unset; cursor: pointer; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 10px; height: 52px; border-radius: 16px; border: 1.5px dashed rgb(255 255 255 / 0.14); font-size: 14px; font-weight: 600; color: #cfcfcf; transition: border-color 0.15s, color 0.15s; }
  .addlot span { color: var(--y); font-size: 20px; }
  .addlot small { font-size: 12px; color: var(--mut); font-weight: 500; }
  .addlot:hover { border-color: var(--y); color: #fff; }


  /* Шаги */
  .steps { list-style: none; margin: 0; padding: 6px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; border-radius: 20px; background: var(--s1); }
  .steps button { all: unset; cursor: pointer; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; transition: background 0.15s; }
  .steps button:disabled { cursor: default; opacity: 0.4; }
  .steps button:not(:disabled):hover { background: var(--s2); }
  .sn { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 800; background: var(--s3); color: #cfcfcf; flex-shrink: 0; }
  .sn svg { width: 15px; height: 15px; stroke-width: 3; }
  .st { font-size: 14px; font-weight: 600; }
  .steps li.done .sn { background: rgb(255 195 0 / 0.16); color: var(--y); }
  .steps li.on button { background: var(--s2); }
  .steps li.on .sn { background: var(--y); color: #111; }

  .body { display: grid; grid-template-columns: minmax(360px, 440px) minmax(0, 1fr); gap: 20px; align-items: start; }
  .body.final { grid-template-columns: minmax(0, 1fr); max-width: 1000px; margin: 0 auto; width: 100%; }
  .pane { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; gap: 10px; padding: 22px; border-radius: 24px; background: var(--s1); min-height: 420px; }
  .pane::before { content: ''; position: absolute; inset: 0; z-index: -1; background: url('../../assets/wiki-tri.svg') right top / 30px 26px repeat; opacity: 0.06; mask-image: linear-gradient(225deg, #000 0%, transparent 35%); }
  h2 { margin: 0; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 22px; }
  .hint { margin: -4px 0 8px; font-size: 13.5px; color: var(--mut); line-height: 1.45; }
  .pane > .cl { margin-top: 6px; }
  .big { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: var(--s2); cursor: text; }
  .bl2 { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .big input { all: unset; font-size: 16px; font-weight: 600; color: var(--ink); }
  .big.off input { color: #666; text-decoration: line-through; }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .lrow { display: flex; align-items: center; gap: 6px; }
  .lopen { all: unset; cursor: pointer; box-sizing: border-box; flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 16px; background: var(--s2); transition: box-shadow 0.15s; }
  .lopen:hover { box-shadow: inset 0 0 0 1px rgb(255 195 0 / 0.5); }
  .ed { font-size: 12.5px; font-weight: 600; color: var(--y); }
  .x svg { width: 16px; height: 16px; }
  .x { width: 36px; height: 36px; border-radius: 10px; }
  .x.sm { width: 26px; height: 26px; }
  .back { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; font-size: 13px; font-weight: 600; color: var(--mut); }
  .back:hover { color: #fff; }
  .modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(80px, 1fr)); gap: 6px; }
  .modes button { all: unset; cursor: pointer; text-align: center; padding: 12px 0; border-radius: 12px; background: var(--s2); font-size: 14px; color: #cfcfcf; transition: background 0.15s, color 0.15s; }
  .modes button.on { background: var(--y); color: #111; }
  .modes button.m-buy.on { background: #5cb4ff; } .modes button.m-rent.on { background: #2ee59d; } .modes button.m-swap.on { background: #c4a0ff; }
  .tune { border-radius: 14px; background: var(--s2); padding: 0 14px; }
  .tune summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 13px 0; font-size: 14px; font-weight: 600; }
  .tune summary::-webkit-details-marker { display: none; }
  .tune summary span { flex: 1; }
  .tune summary small { font-size: 12.5px; color: var(--y); font-weight: 600; }
  .tune summary svg { color: var(--mut); transition: transform 0.2s; }
  .tune[open] summary svg { transform: rotate(180deg); }
  .tune .tr { display: flex; gap: 6px; margin-bottom: 10px; }
  .tune .pe { padding: 4px 0; }
  .tune .pe:last-child { padding-bottom: 14px; }
  .dz { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 16px; background: var(--s2); }
  .dh { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .dh b { font-size: 14px; font-weight: 700; margin-right: auto; }
  .sws { display: flex; align-items: center; gap: 6px; }
  .sws button, .own { all: unset; cursor: pointer; width: 20px; height: 20px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 2px var(--s2); transition: box-shadow 0.15s; }
  .sws button.on, .own.on { box-shadow: 0 0 0 2px var(--s2), 0 0 0 4px #f2f1ee; }
  .own { position: relative; background: conic-gradient(#ff4d5e, #ffc300, #2ee59d, #3ea6ff, #b07cff, #ff4d5e); }
  .own input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .tiles button { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 5px; padding: 5px; border-radius: 12px; background: #1d1d21; transition: box-shadow 0.15s; }
  .tiles i { position: relative; isolation: isolate; height: 62px; border-radius: 8px; overflow: hidden; background: #1a1a1d; }
  .tiles .mot { opacity: 0.5; } .tiles .mot.mo-corner { opacity: 1; }
  .tiles i.tx { background: color-mix(in srgb, var(--bc) 7%, #0f0f11); }
  .tiles i.tx > span { position: absolute; inset: 0; background-position: center; background-repeat: repeat; }
  .tiles small { font-size: 12px; text-align: center; color: var(--mut); }
  .tiles button.on { box-shadow: inset 0 0 0 2px var(--y); } .tiles button.on small { color: #f2f1ee; }
  .seg2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .seg2 button { all: unset; cursor: pointer; text-align: center; padding: 9px; border-radius: 10px; background: #1d1d21; font-size: 13px; font-weight: 600; transition: box-shadow 0.15s; }
  .seg2 button.on { box-shadow: inset 0 0 0 2px var(--y); }
  .hint.sm { margin: 0; font-size: 12.5px; } .hint.sm i { font-style: normal; font-weight: 700; }
  .sizes { display: flex; flex-direction: column; gap: 6px; }
  .sizes button { all: unset; cursor: pointer; display: flex; align-items: baseline; gap: 12px; padding: 13px 14px; border-radius: 14px; background: var(--s2); transition: box-shadow 0.15s; }
  .sizes b { font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; min-width: 56px; }
  .sizes small { font-size: 13px; color: var(--mut); }
  .sizes button.on { box-shadow: inset 0 0 0 2px var(--y); }
  .nav { display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 14px; }
  .nav button { all: unset; cursor: pointer; padding: 12px 22px; border-radius: 14px; font-size: 14px; font-weight: 700; }
  .nav .next { background: var(--y); color: #111; }
  .nav .ghost { background: var(--s2); color: var(--ink); }
  .sum { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 8px; }
  .sum button { all: unset; cursor: pointer; display: flex; flex-direction: column; gap: 2px; padding: 12px 16px; border-radius: 16px; background: var(--s1); transition: box-shadow 0.15s; min-width: 0; }
  .sum button:hover { box-shadow: inset 0 0 0 1px var(--y); }
  .sum small { font-size: 12px; color: var(--mut); }
  .sum small::after { content: ' · изменить'; color: var(--y); }
  .sum b { display: flex; align-items: center; gap: 8px; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cdot { width: 12px; height: 12px; border-radius: 50%; background: var(--c); }
  .bc { cursor: default; }

  /* ── Предпросмотр ── */
  .view { position: sticky; top: 0; display: flex; flex-direction: column; gap: 12px; min-width: 0; will-change: transform; }
  .profs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .pr0 { display: flex; align-items: center; border-radius: 12px; background: var(--s1); }
  .pr0 > button { all: unset; cursor: pointer; padding: 9px 14px; font-size: 13.5px; font-weight: 600; color: var(--mut); }
  .pr0.on { background: var(--s2); box-shadow: inset 0 0 0 1.5px var(--y); } .pr0.on > button:first-child { color: #f2f1ee; padding-right: 6px; }
  .pr0 .pi { padding: 6px; display: grid; place-items: center; color: var(--mut); border-radius: 8px; }
  .pr0 .pi:last-child { margin-right: 4px; }
  .pr0 .pi:hover { color: #f2f1ee; } .pr0 .pi svg { width: 15px; height: 15px; }
  .pren { all: unset; padding: 8px 12px; border-radius: 12px; background: var(--s2); box-shadow: inset 0 0 0 1.5px var(--y); font-size: 13.5px; font-weight: 600; width: 150px; }
  .padd { all: unset; cursor: pointer; display: flex; align-items: center; gap: 6px; padding: 9px 14px; border-radius: 12px; font-size: 13.5px; font-weight: 600; color: var(--mut); box-shadow: inset 0 0 0 1px var(--s2); }
  .padd:hover { color: #f2f1ee; } .padd svg { width: 15px; height: 15px; }
  .pcnt { margin-left: auto; font-size: 12.5px; color: var(--mut); }
  .orient { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .orient button { all: unset; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 12px 8px; border-radius: 14px; background: var(--s2); text-align: center; transition: box-shadow 0.15s; }
  .orient i { display: block; border-radius: 4px; border: 2px solid var(--mut); margin-bottom: 4px; }
  .orient i.o-v { width: 22px; height: 30px; } .orient i.o-h { width: 38px; height: 22px; margin-top: 4px; margin-bottom: 8px; }
  .orient b { font-size: 14px; font-weight: 700; } .orient small { font-size: 12px; color: var(--mut); }
  .orient button.on { box-shadow: inset 0 0 0 2px var(--y); } .orient button.on i { border-color: var(--y); }
  .stage { overflow: hidden; }
  .stage { border-radius: 24px; padding: 20px; background: #0b0b0b repeating-conic-gradient(#0f0f0f 0 25%, #0b0b0b 0 50%) 0 0 / 24px 24px; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .cta { all: unset; cursor: pointer; text-align: center; padding: 13px; border-radius: 14px; font-size: 14px; font-weight: 700; background: var(--y); color: #111; transition: filter 0.15s; }
  .cta:hover { filter: brightness(1.08); } .cta:disabled { opacity: 0.6; cursor: default; }
  .okmsg { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: rgb(46 229 157 / 0.1); }
  .okmsg > svg { width: 22px; height: 22px; flex-shrink: 0; stroke: #2ee59d; stroke-width: 3; fill: none; }
  .okmsg > span { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
  .okmsg b { font-size: 14px; } .okmsg small { font-size: 12.5px; color: var(--mut); overflow: hidden; text-overflow: ellipsis; }
  .okmsg button { all: unset; cursor: pointer; padding: 8px 12px; border-radius: 10px; background: var(--s2); font-size: 13px; font-weight: 600; white-space: nowrap; }
  .err { display: flex; align-items: center; gap: 12px; margin: 0; padding: 10px 14px; border-radius: 12px; background: rgb(255 77 94 / 0.1); color: #ff8a95; font-size: 13px; }
  .okmsg button.lg { background: none; color: var(--mut); padding: 8px 6px; }
  .err span { flex: 1; min-width: 0; }
  .err button { all: unset; cursor: pointer; padding: 8px 12px; border-radius: 10px; background: var(--s2); color: #f2f1ee; font-size: 13px; font-weight: 600; white-space: nowrap; }
  .cta.ghost { background: var(--s1); color: var(--ink); }
  .line { border-radius: 16px; background: var(--s1); padding: 12px 16px; }
  .line p { margin: 6px 0 0; font-size: 13px; line-height: 1.6; color: #d6d6d6; white-space: pre-wrap; }

  /* ── Баннер: каталог как на вики NOVA — тёмные карточки, жёлтый, узор треугольников из угла ── */
  .banner { --a: #ffc300; position: relative; isolation: isolate; overflow: hidden; border-radius: 22px; padding: 22px; color: #f2f1ee; background: #101012; font-family: 'Geologica', sans-serif; }
  .banner { background: color-mix(in srgb, var(--bc) 5%, #0f0f11); }
  .btex { position: absolute; inset: 0; z-index: -1; pointer-events: none; background-position: right top; background-repeat: repeat; mask-image: linear-gradient(215deg, #000, rgb(0 0 0 / 0.45) 45%, rgb(0 0 0 / 0.15) 100%); }
  .bf b { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 18px; line-height: 1; }
  .bf b i { color: var(--a); }
  .bh { position: relative; display: flex; align-items: center; gap: 14px 22px; }
  .bh.narrow { flex-direction: column; align-items: flex-start; }
  .cts { display: flex; align-items: center; gap: 22px; }
  .bh .grow { flex: 1; }
  .bf.top { margin: 0; padding: 0; } .bf.top b { font-size: 22px; }
  .banner.h .bh { gap: 28px; }
  .who { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .who small { font-size: 12px; font-weight: 600; letter-spacing: 0.02em; color: #8e8d93; }
  .who b { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 34px; line-height: 1; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 4px; }
  .ct { display: flex; align-items: center; gap: 12px; white-space: nowrap; flex-shrink: 0; }
  .ct svg.fi { width: 30px; height: 30px; flex-shrink: 0; fill: var(--a); stroke: none; }
  .ct > span { display: flex; flex-direction: column; gap: 2px; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 20px; line-height: 1.1; }
  .ct small { font-family: 'Geologica', sans-serif; font-size: 11.5px; font-weight: 500; color: #8e8d93; }
  .ct + .ct { padding-left: 22px; border-left: 1px solid #2c2c31; }
  .bh { padding: 6px 4px 18px 22px; }
  .who { position: relative; }
  .who::before { content: ''; position: absolute; left: -22px; top: -2px; bottom: -2px; width: 8px; background: var(--a); transform: skewX(-12deg); border-radius: 2px; }
  .bh::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: linear-gradient(90deg, var(--a), color-mix(in srgb, var(--a) 25%, transparent) 40%, transparent); }
  .bh .who b { font-size: 40px; }
  .bh .ct > span { font-size: 22px; }
  .grid { display: grid; gap: 10px; margin-top: 18px; grid-auto-flow: row dense; }
  .grid.few .im > img { max-height: 210px; } .grid.few .im { min-height: 190px; }
  .grid .bc.car { grid-column: span 2; } .grid.one .bc.car { grid-column: auto; }
  .bc { position: relative; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; border-radius: 18px; background: #1a1a1d; }
  .bc.sel { box-shadow: inset 0 0 0 1.5px rgb(255 195 0 / 0.55); }
  .bc { --m: var(--a); } .t-mode .bc.m-buy { --m: #5cb4ff; } .t-mode .bc.m-rent { --m: #2ee59d; } .t-mode .bc.m-swap { --m: #c4a0ff; }
  
  .hd { display: flex; align-items: center; gap: 8px; padding: 14px 14px 0; }
  .mode { font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; font-weight: 900; font-size: 22px; line-height: 1; text-transform: uppercase; color: var(--m); }
  .hg { margin-left: auto; padding: 4px 10px; border-radius: 99px; font-size: 11.5px; font-weight: 700; background: rgb(46 229 157 / 0.14); color: #2ee59d; }
  .mid { flex: 1; display: flex; align-items: center; gap: 8px; padding: 8px 12px 0; }
  .tn { display: flex; flex-direction: column; justify-content: center; gap: 4px; flex-shrink: 0; }
  .tn em { font-style: normal; display: flex; align-items: center; gap: 5px; padding: 3px 6px; border-radius: 8px; background: rgb(0 0 0 / 0.35); font-family: 'Montserrat W', sans-serif; font-size: 14px; font-weight: 800; color: var(--a); line-height: 1; }
  .tn em svg { width: 17px; height: 17px; fill: #f2f1ee; stroke: none; fill-rule: evenodd; }
  .tn em svg.ok { width: 14px; height: 14px; fill: none; stroke: var(--a); stroke-width: 3.5; }
  .tn em.ft { justify-content: center; background: var(--a); color: #111; padding: 6px 8px; }
  .mot { position: absolute; inset: 0; z-index: -1; pointer-events: none; background: var(--cc); opacity: 0.3; mask-position: var(--at); mask-size: cover; mask-repeat: no-repeat; }
  .mot.mo-corner { mask: none; opacity: 1; background: radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, var(--cc) 28%, transparent), color-mix(in srgb, var(--cc) 8%, transparent) 40%, transparent 65%); }
  /* Имя во весь рост: первая строка залита, вторая контуром (заливка цветом карточки прячет стыки внутри букв) */
  .big2 { position: absolute; inset: 42px 0 84px 12px; z-index: -1; display: flex; flex-direction: column; justify-content: space-between; pointer-events: none; font-family: 'NovaWord', 'Montserrat W', sans-serif; font-style: italic; text-transform: uppercase; white-space: nowrap; letter-spacing: -0.04em; line-height: 0.8; }
  .big2.tuned { left: 60px; }
  .big2 b { font-weight: 900; color: var(--cc); }
  .big2 .o { color: #1a1a1d; -webkit-text-stroke: 3px color-mix(in srgb, var(--cc) 55%, #1a1a1d); paint-order: stroke fill; }
  .big2.mini { inset: 9px 0 9px 7px; font-size: 25px; } .big2.mini .o { font-size: 20px; -webkit-text-stroke-width: 2px; }
  .thm u { position: absolute; left: 10px; right: 26px; top: 14px; bottom: 8px; isolation: isolate; overflow: hidden; border-radius: 6px; background: #1a1a1d; box-shadow: 0 4px 10px rgb(0 0 0 / 0.5); text-decoration: none; }
  .thm .big2.mini { inset: 6px 0 6px 5px; font-size: 17px; } .thm .big2.mini .o { font-size: 14px; }
  /* Чертёж: выноска с названием */
  .call { position: absolute; right: 16px; top: 46px; z-index: -1; max-width: 45%; padding: 0 2px 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-bottom: 1.5px solid var(--cc); font: 700 11px/1.2 'Montserrat W', sans-serif; text-transform: uppercase; color: var(--cc); }
  .backart .ct small { color: #d8d6d0; }
  .arted .hg { background: #12231b; }
  .prev summary { cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--mut); } .prev summary:hover { color: #f2f1ee; } .prev .tiles { margin-top: 8px; }
  .im { position: relative; isolation: isolate; flex: 1; display: grid; place-items: center; min-width: 0; min-height: 150px; }
  .im > img { max-width: 100%; max-height: 170px; object-fit: contain; filter: drop-shadow(0 14px 16px rgb(0 0 0 / 0.55)); }
  .car .im > img { max-height: 190px; }
  .nm { padding: 8px 14px 0; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 16px; line-height: 1.2; }
  .pr { white-space: nowrap; display: flex; align-items: baseline; gap: 6px; padding: 4px 14px 14px; font-family: 'Montserrat W', sans-serif; font-weight: 800; font-size: 24px; line-height: 1.1; color: var(--m); }
  .pr small { font-family: 'Geologica', sans-serif; font-size: 13px; font-weight: 600; color: #a9a8ad; }
  .pr small.pre { color: var(--m); font-size: 15px; font-weight: 700; }
  .pr small.solo { font-size: 14px; color: #a9a8ad; }
  .swr { width: 100%; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
  .sv { display: grid; place-items: center; }
  .noimg { width: 110px; height: 110px; fill: none; stroke: #4a4a52; stroke-width: 1.2; stroke-linejoin: round; }
  .sv img { max-width: 100%; max-height: 140px; object-fit: contain; filter: drop-shadow(0 12px 14px rgb(0 0 0 / 0.5)); }
  .ar { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: var(--a); color: #111; }
  .ar svg { width: 18px; height: 18px; stroke-width: 2.5; }
  .bf { display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 14px; padding: 0 4px; }
  .swr { flex: 1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 4px; }
  .sv { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; min-width: 0; }
  .ar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--a) 16%, transparent); color: var(--a); }
  .ar svg { width: 18px; height: 18px; }


  @media (max-width: 1100px) { .body { grid-template-columns: 1fr; } .view { position: static; } .steps .st { font-size: 13px; } }
  @media (prefers-reduced-motion: reduce) { .ads * { transition: none !important; } }
</style>

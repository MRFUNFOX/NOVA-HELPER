// Значки мест — те же, что на карте wiki.nova-rp.com (решение владельца 01.01.2027: «возьми иконки прям с карты»).
// Грузятся с вики, как и сама карта: в программу и репозиторий не копируются. Нет сети — вместо значка цветная точка.
const W = '#ffffff', GOLD = '#f5c343', GREEN = '#72cc72', BLUE = '#5db6e5', ORANGE = '#f49b2b', RED = '#ef4444', BROWN = '#b9784f';
/** Вид места → значок и цвет на карте вики */
export const BLIPS: Record<string, [name: string, color: string]> = {
  'Больница': ['pickup_dtb_health', RED], 'Правительство': ['capture_the_usaflag', W], 'Центр лицензирования': ['production_fake_id', BLUE], 'FIB': ['franklin_family', '#9e9e9e'],
  'Исправительная колония': ['handcuffs_closed_bikers', W], 'LSPD': ['police_station_dropoff', '#f5d63d'], 'SAHP': ['police_station_dropoff', '#f5d63d'],
  'The Ballas Gang': ['bat_assassinate', '#9b6bd6'], 'The Families': ['bat_assassinate', '#1f9e6a'], 'Los Santos Vagos': ['bat_assassinate', '#f5e03d'], 'Bloods Street Gang': ['bat_assassinate', RED], 'Marabunta Grande': ['bat_assassinate', '#7fc3f0'],
  'Банкомат': ['production_money', GREEN], 'Центральный банк': ['temp_6', GOLD], 'Банк': ['arena_premium', GOLD], 'АЗС': ['jerry_can', GREEN],
  'Магазин 24/7': ['crim_holdups', W], 'Магазин одежды': ['clothes_store', W], 'Оружейный магазин': ['gun_shop', W], 'Ювелирный магазин': ['king_of_the_hill', '#f5d63d'], 'Садовая лавка': ['tf_checkpoint', GOLD],
  'Зоомагазин': ['animal_possessed', '#f0a030'], 'Торговый рынок': ['adversary_featured', GOLD], 'Риэлторское агентство': ['business', GOLD], 'Бизнес-центр': ['altruist', BLUE],
  'Чип-тюнинг': ['arena_workshop', ORANGE], 'СТО': ['arena_series', ORANGE], 'Парковка': ['property', BLUE], 'Автомойка': ['car_wash', W], 'Штрафстоянка': ['passive', RED], 'Автоярмарка': ['sports_car', '#9cc7f0'],
  'Автосвалка': ['junkyard', ORANGE], 'Автосалон': ['gang_vehicle', ORANGE], 'Продажа водного транспорта гос-ву': ['pickup_swap', RED], 'Продажа воздушного транспорта гос-ву': ['pickup_swap', RED],
  // На вики этот бизнес подписан «Электростанция», но на фото — зарядные стойки; настоящая электростанция (работа электрика) — отдельная метка
  'Зарядка электромобилей': ['boost', '#f5d63d'],
  'Такси': ['taxi', GOLD], 'Прокат авто': ['gang_bike', GREEN], 'Причал частных катеров': ['boat', '#7fc3e6'], 'Каршеринг': ['buffalo4', '#6bc7a4'],
  'Ферма': ['target_f', '#3aa374'], 'Плантация': ['franklin_family', GREEN], 'Нефтяная вышка': ['arena_trap_fire', GREEN], 'Коровник': ['shipping_container', '#7d7df0'], 'Электростанция': ['boost', '#f5d63d'], 'Склад': ['garage', '#9b6bd6'],
  'Лесопилка': ['custody_dropoff', BROWN], 'База дальнобойщиков': ['truck', BROWN], 'Автобусный парк': ['bus', GREEN], 'Материалы для бизнесов': ['multistorey_garage', BROWN], 'Сборка оружия': ['shooting_range', RED],
  'Почта': ['contraband', GOLD], 'Главный склад': ['property_bunker', '#d9a77a'], 'Пожарная станция': ['hot_property', RED], 'Управляющий': ['garage', '#a0a0a0'], 'Водолаз': ['scuba_gear', BLUE], 'Завод RP-билетов': ['deathmatch', GOLD],
  'Барбершоп': ['barber', W], 'Тату-салон': ['tattoo', W], 'Бар': ['bar', W], 'Казино': ['community_series', '#a24ee8'], 'LifeInvader': ['nhp_base', RED], 'Стадион': ['last_team_standing', GOLD], 'Отель': ['vip', '#9ce0a8'],
  'Арена': ['trophy', GOLD], 'Виниловый центр': ['bennys', ORANGE], 'Церковь': ['weapon_health', '#f28cbc'], 'Амфитеатр': ['adversary_bunker', GOLD], 'Студия звукозаписи': ['music_venue', W],
};
export const blipColor = (type: string) => BLIPS[type]?.[1] ?? W;

/** Поле под тень вокруг значка: готовая картинка 80×80, сам значок 64×64 */
export const BLIP_FULL = 80, BLIP_ICON = 64;
const raw = new Map<string, HTMLImageElement>(), done = new Map<string, HTMLCanvasElement>(), wait = new Set<() => void>();
/** Окрашенный значок с тёмной тенью; пока не загружен — null, `ready` позовут после загрузки */
export function blip(type: string, ready: () => void): HTMLCanvasElement | null {
  const [name, color] = BLIPS[type] ?? [];
  if (!name || !color) return null;
  const key = `${name}|${color}`, have = done.get(key);
  if (have) return have;
  let i = raw.get(name);
  if (!i) {
    i = new Image(); i.decoding = 'async'; raw.set(name, i);
    i.onload = () => { const list = [...wait]; wait.clear(); for (const f of list) f(); };
    // Не загрузился (нет сети) — попробуем при следующем показе карты
    i.onerror = () => raw.delete(name);
    i.src = `https://wiki.nova-rp.com/blips/radar_${name}.png`;
  }
  if (!i.complete || !i.naturalWidth) { wait.add(ready); return null; }
  const S = BLIP_ICON, a = document.createElement('canvas'); a.width = a.height = S;
  const g = a.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, S, S);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'destination-in'; g.drawImage(i, 0, 0, S, S);
  const b = document.createElement('canvas'); b.width = b.height = BLIP_FULL;
  const t = b.getContext('2d')!; t.shadowColor = 'rgba(0,0,0,0.9)'; t.shadowBlur = 8; const p = (BLIP_FULL - S) / 2; t.drawImage(a, p, p); t.drawImage(a, p, p);
  done.set(key, b); return b;
}
/** Значок в разметке: <canvas use:blipIn={'АЗС'}> */
export function blipIn(el: HTMLCanvasElement, type: string) {
  el.width = el.height = BLIP_FULL;
  let now = type;
  const paint = () => { const g = el.getContext('2d')!; g.clearRect(0, 0, BLIP_FULL, BLIP_FULL); const i = blip(now, paint); if (i) g.drawImage(i, 0, 0); };
  paint();
  return { update(v: string) { now = v; paint(); }, destroy() { wait.delete(paint); } };
}

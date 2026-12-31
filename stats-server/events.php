<?php
// NOVA HELPER — «Управление → Мероприятия»: какие мероприятия команда выключила у всех игроков.
//   GET  /stats/events.php — нынешнее состояние (его читают робот на GitHub и «Управление»)
//   POST /stats/events.php — одно изменение, только Dev. После него робот на GitHub запускается сразу.
// Программы игроков сюда не обращаются: они берут подписанное расписание с GitHub.
declare(strict_types=1);
require __DIR__ . '/lib.php';

const STATE = __DIR__ . '/data/events.json';
const FAR = 4070908800000; // 2099 год: дальше сроков не бывает

cors();
try {
  if ($_SERVER['REQUEST_METHOD'] === 'GET') out(200, view(read_state()));
  if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(405, ['error' => 'method']);
  only_dev();
  $b = json_decode((string)file_get_contents('php://input', false, null, 0, 8192), true);
  if (!is_array($b)) out(400, ['error' => 'json']);

  $lock = fopen(STATE . '.lock', 'c');
  if (!$lock || !flock($lock, LOCK_EX)) out(500, ['error' => 'server']);
  $s = change(read_state(), $b);
  $s['rev']++;
  $tmp = STATE . '.tmp';
  $json = json_encode($s, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
  if (file_put_contents($tmp, $json) !== strlen($json) || !rename($tmp, STATE)) out(500, ['error' => 'server']);
  flock($lock, LOCK_UN);
  out(200, view($s) + ['started' => run_robot()]);
} catch (Throwable $e) {
  error_log('nh-events: ' . $e->getMessage());
  out(500, ['error' => 'server']);
}

function read_state(): array {
  $empty = ['rev' => 0, 'freeze' => null, 'over' => [], 'hidden' => []];
  if (!is_file(STATE)) return $empty;
  $s = json_decode((string)file_get_contents(STATE), true);
  if (!is_array($s)) throw new RuntimeException('events.json не читается');
  return $s + $empty;
}

/** Пустой список в PHP превратился бы в [], а нужен {} */
function view(array $s): array { $s['over'] = (object)$s['over']; return $s; }

function change(array $s, array $b): array {
  $now = (int)(microtime(true) * 1000);
  // Прошедшее не копим
  $s['over'] = array_filter($s['over'], fn($o) => ($o['to'] ?? $o['on'] ?? FAR) > $now);
  $id = is_string($b['id'] ?? null) && preg_match('/^[a-z0-9-]{2,24}$/', $b['id']) ? $b['id'] : null;
  $ms = function ($v) { if ($v === null) return null; if (!is_int($v) || $v < 1_700_000_000_000 || $v > FAR) out(400, ['error' => 'time']); return $v; };
  switch ($b['op'] ?? '') {
    case 'off':
      if (!$id) out(400, ['error' => 'id']);
      $from = $ms($b['from'] ?? null); $to = $ms($b['to'] ?? null);
      if (($to !== null && $to <= $now) || ($from !== null && ($to === null || $to <= $from))) out(400, ['error' => 'time']);
      $s['over'][$id] = array_filter(['off' => true, 'from' => $from, 'to' => $to, 'why' => s($b['why'] ?? '', 160)], fn($v) => $v !== null && $v !== '');
      break;
    case 'on':
      if (!$id) out(400, ['error' => 'id']);
      // until — конец паузы с вики, которую команда сняла; следующую паузу это не отменит
      $until = $ms($b['until'] ?? null);
      if ($until !== null) $s['over'][$id] = ['on' => $until]; else unset($s['over'][$id]);
      break;
    case 'wiki':
      // Остановлено — расписание остаётся таким, каким было в этот момент
      $s['freeze'] = ($b['value'] ?? null) === true ? null : ($s['freeze'] ?? gmdate('c'));
      break;
    case 'hide':
      $t = s($b['text'] ?? '', 400);
      if ($t === '') out(400, ['error' => 'text']);
      $s['hidden'] = array_slice(array_values(array_unique([...$s['hidden'], $t])), -20);
      break;
    default: out(400, ['error' => 'op']);
  }
  if (count($s['over']) > 60) out(400, ['error' => 'full']);
  return $s;
}

function only_dev(): void {
  $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
  if (!preg_match('/^Bearer\s+([A-Za-z0-9._~+\/=-]{10,200})$/', $hdr, $m)) out(401, ['error' => 'auth']);
  $ch = curl_init(cfg()['team_api'] ?? TEAM_API);
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $m[1]]]);
  $body = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  if ($code === 401) out(401, ['error' => 'auth']);
  if ($code !== 200) out(502, ['error' => 'team_unreachable']);
  if ((json_decode((string)$body, true)['role'] ?? '') !== 'dev') out(403, ['error' => 'perm']);
}

/** Запустить робота сейчас. Не вышло — не страшно: он и так запускается каждые полчаса */
function run_robot(): bool {
  $f = dirname(__DIR__) . '/jobs/config.php';
  if (!is_file($f)) return false;
  $h = curl_init('https://api.github.com/repos/MRFUNFOX/NOVA-HELPER/actions/workflows/events.yml/dispatches');
  curl_setopt_array($h, [
    CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode(['ref' => 'main']), CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 12,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . (require $f)['token'], 'Accept: application/vnd.github+json', 'X-GitHub-Api-Version: 2022-11-28', 'User-Agent: nova-helper-events', 'Content-Type: application/json'],
  ]);
  curl_exec($h);
  $code = (int)curl_getinfo($h, CURLINFO_RESPONSE_CODE);
  return $code >= 200 && $code < 300;
}

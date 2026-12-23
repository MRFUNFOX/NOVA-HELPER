<?php
// NOVA HELPER — сборщик анонимной статистики.
//   POST /stats/ingest   — программа присылает события (только с согласия игрока)
//   GET  /stats/overview — вкладка «Обзор» (флаг «Статистика»)
//   GET  /stats/online   — вкладка «Онлайн» (флаг «Онлайн»)
declare(strict_types=1);
require __DIR__ . '/lib.php';
cors();

$r = $_GET['r'] ?? '';
try {
  match ($r) {
    'ingest' => ingest(),
    'overview' => overview(),
    'online' => online(),
    default => out(200, ['ok' => true, 'service' => 'nova-helper-stats']),
  };
} catch (Throwable $e) {
  error_log('nh-stats: ' . $e->getMessage());
  out(500, ['error' => 'server']);
}

function ingest(): never {
  if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(405, ['error' => 'method']);
  $raw = file_get_contents('php://input', false, null, 0, 16384);
  $b = json_decode((string)$raw, true);
  if (!is_array($b)) out(400, ['error' => 'json']);
  $id = s($b['id'] ?? '', 64); $sid = s($b['s'] ?? '', 64);
  if (strlen($id) < 16 || strlen($sid) < 16) out(400, ['error' => 'id']);
  // Храним не сам идентификатор, а его отпечаток
  $h = substr(hash('sha256', 'i:' . $id), 0, 16);
  $sh = substr(hash('sha256', 's:' . $sid), 0, 16);
  $v = s($b['v'] ?? '', 16);
  $st = in_array($b['st'] ?? '', ['game', 'center'], true) ? $b['st'] : 'center';
  $ev = array_slice(is_array($b['ev'] ?? null) ? $b['ev'] : [], 0, 40);

  $db = db();
  $now = gmdate('Y-m-d H:i:s');
  $day = gmdate('Y-m-d', time() + 3 * 3600); // сутки считаем по МСК

  $sess = $db->prepare("SELECT cc, region, feats, ended FROM sessions WHERE id = ?");
  $sess->execute([$sh]);
  $cur = $sess->fetch();
  if ($cur) { $cc = $cur['cc']; $region = $cur['region']; }
  else {
    [$cc, $region, $lat, $lon] = geo($_SERVER['REMOTE_ADDR'] ?? '');
    if ($cc && $lat !== null) {
      $db->prepare("INSERT IGNORE INTO geo (cc, region, lat, lon) VALUES (?, ?, ?, ?)")->execute([$cc, $region, round($lat, 1), round($lon, 1)]);
    }
  }

  $inst = $db->prepare("SELECT h FROM installs WHERE h = ?");
  $inst->execute([$h]);
  $isNew = $inst->fetchColumn() === false;
  $db->prepare("INSERT INTO installs (h, first_at, last_at, v, cc, region) VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE last_at = VALUES(last_at), v = IF(VALUES(v) = '', v, VALUES(v)), cc = VALUES(cc), region = VALUES(region)")
    ->execute([$h, $now, $now, $v, $cc, $region]);

  $feats = $cur ? array_filter(explode('|', $cur['feats'])) : [];
  $ended = false;
  $bump = $db->prepare("INSERT INTO daily (day, kind, k, n) VALUES (?, ?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1");
  foreach ($ev as $e) {
    if (!is_array($e)) continue;
    $k = $e['k'] ?? '';
    $n = s($e['n'] ?? '', 60);
    if ($k === 'f' && $n !== '') {
      $bump->execute([$day, 'feat', $n]);
      if (!in_array($n, $feats, true) && count($feats) < 12) $feats[] = $n;
    } elseif ($k === 'err' && $n !== '') {
      $bump->execute([$day, 'err', $n]);
    } elseif ($k === 'end') {
      $ended = true;
    }
  }
  $featStr = mb_substr(implode('|', $feats), 0, 500);

  if ($cur) {
    $db->prepare("UPDATE sessions SET last_at = ?, st = ?, feats = ?, ended = ?, v = IF(? = '', v, ?) WHERE id = ?")
      ->execute([$now, $st, $featStr, $ended ? 1 : 0, $v, $v, $sh]);
  } else {
    $db->prepare("INSERT INTO sessions (id, h, started, last_at, ended, is_new, v, cc, region, st, feats) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      ->execute([$sh, $h, $now, $now, $ended ? 1 : 0, $isNew ? 1 : 0, $v, $cc, $region, $st, $featStr]);
  }

  // Пик онлайна за сутки (МСК)
  $on = (int)$db->query("SELECT COUNT(DISTINCT h) FROM sessions WHERE ended = 0 AND last_at > UTC_TIMESTAMP() - INTERVAL " . ONLINE_SEC . " SECOND")->fetchColumn();
  $pk = $db->prepare("SELECT v FROM kv WHERE k = ?"); $pk->execute(["peak:$day"]);
  $peak = explode('@', (string)$pk->fetchColumn());
  if ($on > (int)($peak[0] ?? 0)) {
    $db->prepare("REPLACE INTO kv (k, v, until) VALUES (?, ?, NULL)")->execute(["peak:$day", $on . '@' . $now]);
  }

  // Ответ сразу, уборка — после
  ignore_user_abort(true);
  http_response_code(200);
  header('Content-Type: application/json'); header('Cache-Control: no-store');
  echo '{"ok":true}';
  if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
  if (random_int(1, 200) === 1) {
    $db->exec("DELETE FROM sessions WHERE started < UTC_TIMESTAMP() - INTERVAL " . KEEP_DAYS . " DAY");
    $db->exec("DELETE FROM installs WHERE last_at < UTC_TIMESTAMP() - INTERVAL 400 DAY");
    $db->exec("DELETE FROM kv WHERE until IS NOT NULL AND until < UTC_TIMESTAMP()");
    $db->exec("DELETE FROM daily WHERE day < UTC_DATE() - INTERVAL 400 DAY");
  }
  if (random_int(1, 500) === 1) geo_refresh();
  exit;
}

/** «Обзор» за 7, 30 или 90 дней; сравнение — с таким же отрезком до него */
function overview(): never {
  need('stats');
  $days = in_array((int)($_GET['days'] ?? 7), [7, 30, 90], true) ? (int)$_GET['days'] : 7;
  $db = db();
  $msk = "INTERVAL 3 HOUR";
  $range = function (int $from, int $to) use ($db) {
    $q = $db->prepare("SELECT COUNT(DISTINCT h) users, COUNT(*) sess, SUM(is_new) news,
      AVG(TIMESTAMPDIFF(SECOND, started, last_at)) avgsec
      FROM sessions WHERE started >= UTC_TIMESTAMP() - INTERVAL ? DAY" . ($to ? " AND started < UTC_TIMESTAMP() - INTERVAL ? DAY" : ''));
    $q->execute($to ? [$from, $to] : [$from]);
    $r = $q->fetch();
    return ['users' => (int)$r['users'], 'sessions' => (int)$r['sess'], 'new' => (int)$r['news'], 'avgMin' => round(((float)$r['avgsec']) / 60, 1)];
  };
  $now = $range($days, 0);
  $prev = $range($days * 2, $days);

  $q = $db->prepare("SELECT DATE(started + $msk) d, COUNT(DISTINCT h) users, SUM(is_new) news FROM sessions
    WHERE started >= UTC_TIMESTAMP() - INTERVAL ? DAY GROUP BY d ORDER BY d");
  $q->execute([$days]);
  $series = array_map(fn($r) => ['d' => $r['d'], 'users' => (int)$r['users'], 'new' => (int)$r['news']], $q->fetchAll());

  $top = function (string $kind) use ($db, $days) {
    $q = $db->prepare("SELECT k, SUM(n) n FROM daily WHERE kind = ? AND day >= DATE(UTC_TIMESTAMP() + INTERVAL 3 HOUR) - INTERVAL ? DAY GROUP BY k ORDER BY n DESC LIMIT 12");
    $q->execute([$kind, $days - 1]);
    return array_map(fn($r) => ['k' => $r['k'], 'n' => (int)$r['n']], $q->fetchAll());
  };

  $q = $db->query("SELECT v, COUNT(*) n FROM installs WHERE last_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY AND v <> '' GROUP BY v ORDER BY n DESC LIMIT 12");
  $versions = array_map(fn($r) => ['v' => $r['v'], 'n' => (int)$r['n']], $q->fetchAll());

  $q = $db->prepare("SELECT HOUR(started + $msk) hr, COUNT(*) n FROM sessions WHERE started >= UTC_TIMESTAMP() - INTERVAL ? DAY GROUP BY hr");
  $q->execute([$days]);
  $hours = array_fill(0, 24, 0);
  foreach ($q->fetchAll() as $r) $hours[(int)$r['hr']] = (int)$r['n'];

  out(200, ['days' => $days, 'kpi' => $now, 'prev' => $prev, 'series' => $series,
    'features' => $top('feat'), 'errors' => $top('err'), 'versions' => $versions, 'hours' => $hours]);
}

/** «Онлайн»: кто сейчас в хелпере, по регионам и журнал последних сессий */
function online(): never {
  need('online');
  $db = db();
  $live = "ended = 0 AND last_at > UTC_TIMESTAMP() - INTERVAL " . ONLINE_SEC . " SECOND";
  $now = (int)$db->query("SELECT COUNT(DISTINCT h) FROM sessions WHERE $live")->fetchColumn();
  $game = (int)$db->query("SELECT COUNT(DISTINCT h) FROM sessions WHERE $live AND st = 'game'")->fetchColumn();
  $regions = $db->query("SELECT s.cc, s.region, COUNT(DISTINCT s.h) n, g.lat, g.lon FROM sessions s
    LEFT JOIN geo g ON g.cc = s.cc AND g.region = s.region
    WHERE s.$live GROUP BY s.cc, s.region, g.lat, g.lon ORDER BY n DESC")->fetchAll();
  $regions = array_map(fn($r) => ['cc' => $r['cc'], 'region' => $r['region'], 'n' => (int)$r['n'],
    'lat' => $r['lat'] === null ? null : (float)$r['lat'], 'lon' => $r['lon'] === null ? null : (float)$r['lon']], $regions);
  $day = gmdate('Y-m-d', time() + 3 * 3600);
  $avg = (float)$db->query("SELECT AVG(TIMESTAMPDIFF(SECOND, started, last_at)) FROM sessions WHERE started >= '" . $day . "' - INTERVAL 3 HOUR")->fetchColumn();
  $pk = $db->prepare("SELECT v FROM kv WHERE k = ?"); $pk->execute(["peak:$day"]);
  $peak = explode('@', (string)$pk->fetchColumn());

  $rows = $db->query("SELECT id, h, started, last_at, ended, is_new, v, cc, region, st, feats,
      ($live) AS live FROM sessions ORDER BY started DESC LIMIT 300")->fetchAll();
  $sessions = array_map(fn($r) => [
    'id' => $r['id'], 'who' => strtoupper(substr($r['h'], 0, 4)), 'started' => str_replace(' ', 'T', $r['started']) . 'Z',
    'sec' => max(0, strtotime($r['last_at'] . ' UTC') - strtotime($r['started'] . ' UTC')),
    'v' => $r['v'], 'cc' => $r['cc'], 'region' => $r['region'], 'isNew' => (bool)$r['is_new'],
    'state' => $r['live'] ? $r['st'] : 'left', 'feats' => array_values(array_filter(explode('|', $r['feats']))),
  ], $rows);

  out(200, ['now' => $now, 'game' => $game, 'regions' => $regions, 'avgMin' => round($avg / 60),
    'peak' => ['n' => (int)($peak[0] ?? 0), 'at' => isset($peak[1]) ? str_replace(' ', 'T', $peak[1]) . 'Z' : null],
    'sessions' => $sessions]);
}

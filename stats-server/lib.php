<?php
// NOVA HELPER — сборщик анонимной статистики. Общие функции.
// IP-адрес нигде не сохраняется: по нему один раз определяется страна и регион, и всё.
declare(strict_types=1);

const TEAM_API = 'https://nova-prices.mediaidea2003.workers.dev/learn/me';
const KEEP_DAYS = 90;          // журнал сессий
const ONLINE_SEC = 150;        // считаем «онлайн», если отметка была не позже 2,5 минуты назад
const GEO_FILE = __DIR__ . '/data/city.mmdb';

function cfg(): array {
  static $c = null;
  if ($c === null) {
    $f = __DIR__ . '/config.php';
    if (!is_file($f)) { out(503, ['error' => 'not_installed']); }
    $c = require $f;
  }
  return $c;
}

function db(): PDO {
  static $pdo = null;
  if ($pdo === null) {
    $c = cfg();
    $pdo = new PDO("mysql:host={$c['host']};dbname={$c['name']};charset=utf8mb4", $c['user'], $c['pass'], [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
  }
  return $pdo;
}

function out(int $status, $data): never {
  http_response_code($status);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($data, JSON_UNESCAPED_UNICODE);
  exit;
}

function cors(): void {
  header('Access-Control-Allow-Origin: *');
  header('Access-Control-Allow-Headers: Content-Type, Authorization');
  header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
  header('Access-Control-Max-Age: 86400');
  if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }
}

/** Короткая строка без управляющих символов */
function s($v, int $max): string {
  if (!is_string($v)) return '';
  $v = preg_replace('/[\x00-\x1F\x7F]/u', '', $v) ?? '';
  return mb_substr(trim($v), 0, $max);
}

/** Схема базы. Создаётся при установке, повторный вызов ничего не ломает. */
function schema(PDO $db): void {
  $db->exec("CREATE TABLE IF NOT EXISTS installs (
    h CHAR(16) PRIMARY KEY, first_at DATETIME NOT NULL, last_at DATETIME NOT NULL,
    v VARCHAR(16) NOT NULL DEFAULT '', cc CHAR(2) NOT NULL DEFAULT '', region VARCHAR(80) NOT NULL DEFAULT '',
    INDEX (last_at), INDEX (first_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $db->exec("CREATE TABLE IF NOT EXISTS sessions (
    id CHAR(16) PRIMARY KEY, h CHAR(16) NOT NULL, started DATETIME NOT NULL, last_at DATETIME NOT NULL,
    ended TINYINT NOT NULL DEFAULT 0, is_new TINYINT NOT NULL DEFAULT 0, v VARCHAR(16) NOT NULL DEFAULT '',
    cc CHAR(2) NOT NULL DEFAULT '', region VARCHAR(80) NOT NULL DEFAULT '', st VARCHAR(8) NOT NULL DEFAULT '',
    feats VARCHAR(500) NOT NULL DEFAULT '',
    INDEX (last_at), INDEX (started), INDEX (h)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $db->exec("CREATE TABLE IF NOT EXISTS daily (
    day DATE NOT NULL, kind VARCHAR(8) NOT NULL, k VARCHAR(80) NOT NULL, n INT NOT NULL DEFAULT 0,
    PRIMARY KEY (day, kind, k)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $db->exec("CREATE TABLE IF NOT EXISTS geo (
    cc CHAR(2) NOT NULL, region VARCHAR(80) NOT NULL, lat DECIMAL(5,1) NOT NULL, lon DECIMAL(5,1) NOT NULL,
    PRIMARY KEY (cc, region)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $db->exec("CREATE TABLE IF NOT EXISTS kv (
    k VARCHAR(40) PRIMARY KEY, v VARCHAR(200) NOT NULL, until DATETIME NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

// ── Регион по IP (база DB-IP Lite, CC BY 4.0). IP только читается и сразу забывается. ──
function geo(string $ip): array {
  if (!is_file(GEO_FILE) || !filter_var($ip, FILTER_VALIDATE_IP)) return ['', '', null, null];
  try {
    require_once __DIR__ . '/vendor/autoload.php';
    static $r = null;
    $r ??= new MaxMind\Db\Reader(GEO_FILE);
    $g = $r->get($ip);
  } catch (Throwable $e) { return ['', '', null, null]; }
  if (!$g) return ['', '', null, null];
  $cc = strtolower($g['country']['iso_code'] ?? '');
  $name = fn($n) => $n['names']['ru'] ?? $n['names']['en'] ?? '';
  $country = $name($g['country'] ?? []);
  $sub = $name($g['subdivisions'][0] ?? []);
  // В России — регион (по-русски), в остальных странах — только страна
  static $ru = null;
  $ru ??= require __DIR__ . '/regions.php';
  $region = $cc === 'ru' && $sub ? ($ru[$sub] ?? $sub) : $country;
  $lat = $g['location']['latitude'] ?? null; $lon = $g['location']['longitude'] ?? null;
  return [$cc, s($region, 80), $lat, $lon];
}

/** Скачать или обновить базу регионов (раз в месяц). Вызывается после ответа клиенту. */
function geo_refresh(bool $force = false): string {
  if (!$force && is_file(GEO_FILE) && filemtime(GEO_FILE) > time() - 35 * 86400) return 'fresh';
  $lock = __DIR__ . '/data/geo.lock';
  if (is_file($lock) && filemtime($lock) > time() - 3600) return 'busy';
  touch($lock);
  try {
    foreach ([0, 1] as $back) {
      $ym = date('Y-m', strtotime("first day of -$back month"));
      $url = "https://download.db-ip.com/free/dbip-city-lite-$ym.mmdb.gz";
      $gz = __DIR__ . '/data/city.mmdb.gz';
      $fh = fopen($gz, 'wb');
      $ch = curl_init($url);
      curl_setopt_array($ch, [CURLOPT_FILE => $fh, CURLOPT_FOLLOWLOCATION => true, CURLOPT_TIMEOUT => 600, CURLOPT_FAILONERROR => true]);
      $ok = curl_exec($ch); curl_close($ch); fclose($fh);
      if (!$ok || filesize($gz) < 1_000_000) { @unlink($gz); continue; }
      $in = gzopen($gz, 'rb'); $tmp = GEO_FILE . '.tmp'; $o = fopen($tmp, 'wb');
      while (!gzeof($in)) fwrite($o, gzread($in, 1 << 20));
      gzclose($in); fclose($o); @unlink($gz);
      rename($tmp, GEO_FILE);
      return "ok $ym";
    }
    return 'fail';
  } finally { @unlink($lock); }
}

// ── Доступ команды: токен «Управления» проверяет наш сервер, флаги берём оттуда ──
function team_perms(): array {
  $hdr = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
  if (!preg_match('/^Bearer\s+([A-Za-z0-9._~+\/=-]{10,200})$/', $hdr, $m)) out(401, ['error' => 'auth']);
  $key = 'auth:' . substr(hash('sha256', $m[1]), 0, 32);
  $db = db();
  $row = $db->prepare("SELECT v FROM kv WHERE k = ? AND until > UTC_TIMESTAMP()");
  $row->execute([$key]);
  $cached = $row->fetchColumn();
  if ($cached !== false) return $cached === '' ? [] : explode(',', $cached);
  $ch = curl_init(cfg()['team_api'] ?? TEAM_API);
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $m[1]]]);
  $body = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  if ($code === 401) out(401, ['error' => 'auth']);
  if ($code !== 200) out(502, ['error' => 'team_unreachable']);
  $me = json_decode((string)$body, true) ?: [];
  $perms = ($me['role'] ?? '') === 'dev' ? ['stats', 'online'] : array_values(array_intersect($me['perms'] ?? [], ['stats', 'online']));
  $db->prepare("REPLACE INTO kv (k, v, until) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL 5 MINUTE)")->execute([$key, implode(',', $perms)]);
  return $perms;
}

function need(string $perm): void {
  if (!in_array($perm, team_perms(), true)) out(403, ['error' => 'perm']);
}

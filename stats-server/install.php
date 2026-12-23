<?php
// Установка сборщика: владелец сам вводит данные базы. Пароль сохраняется только на хостинге,
// в config.php (он закрыт от браузера). После успешной установки этот файл удаляет себя.
declare(strict_types=1);
require __DIR__ . '/lib.php';

$msg = ''; $done = false;
if (is_file(__DIR__ . '/config.php')) { $msg = 'Сборщик уже установлен.'; $done = true; }
elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $c = ['host' => s($_POST['host'] ?? '', 120), 'name' => s($_POST['name'] ?? '', 64), 'user' => s($_POST['user'] ?? '', 64), 'pass' => (string)($_POST['pass'] ?? '')];
  try {
    $pdo = new PDO("mysql:host={$c['host']};dbname={$c['name']};charset=utf8mb4", $c['user'], $c['pass'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    schema($pdo);
    file_put_contents(__DIR__ . '/config.php', "<?php\nreturn " . var_export($c, true) . ";\n", LOCK_EX);
    @chmod(__DIR__ . '/config.php', 0600);
    $geo = geo_refresh(true);
    $msg = 'Готово. Таблицы созданы, база регионов: ' . htmlspecialchars($geo) . '. Страница установки удалена.';
    $done = true;
    @unlink(__FILE__);
  } catch (Throwable $e) {
    $msg = 'Не удалось подключиться к базе. Проверьте адрес сервера, имя базы, пользователя и пароль.';
  }
}
?><!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Установка статистики NOVA HELPER</title>
<style>body{font:15px/1.5 system-ui,sans-serif;background:#111113;color:#ecebef;display:grid;place-items:center;min-height:100vh;margin:0}
form,.box{background:#1a1a1d;border:1px solid #2a2a2e;border-radius:14px;padding:28px;width:min(420px,90vw)}
h1{font-size:20px;margin:0 0 6px}p{color:#9a9aa2;margin:0 0 18px}label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px}
input{width:100%;box-sizing:border-box;height:40px;border-radius:9px;border:1px solid #333;background:#0f0f11;color:#fff;padding:0 12px;font:inherit}
button{margin-top:20px;width:100%;height:42px;border:0;border-radius:10px;background:#ffc300;font-weight:700;font-size:15px;cursor:pointer}
.err{color:#ff8a8a}</style></head><body>
<?php if ($done): ?><div class="box"><h1>Статистика NOVA HELPER</h1><p><?= htmlspecialchars($msg) ?></p></div>
<?php else: ?><form method="post" autocomplete="off"><h1>Установка статистики</h1>
<p>Данные базы MySQL из панели Zone.ee. Они сохранятся только на этом хостинге.</p>
<?php if ($msg): ?><p class="err"><?= htmlspecialchars($msg) ?></p><?php endif; ?>
<label>Сервер базы<input name="host" value="d143828.mysql.zonevs.eu" required></label>
<label>Имя базы<input name="name" required></label>
<label>Пользователь<input name="user" required></label>
<label>Пароль<input name="pass" type="password" required></label>
<button>Установить</button></form><?php endif; ?>
</body></html>

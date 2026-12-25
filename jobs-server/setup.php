<?php
// Установка: владелец сам вставляет ключ GitHub. Ключ хранится только на хостинге, в config.php (закрыт от браузера).
// Принимается лишь ключ, которым действительно удалось запустить сбор. После успеха страница удаляет себя.
declare(strict_types=1);
require __DIR__ . '/lib.php';
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');

$msg = ''; $done = false;
if (is_file(__DIR__ . '/config.php')) { $msg = 'Уже установлено.'; $done = true; }
elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $token = trim((string)($_POST['token'] ?? ''));
  if (!preg_match('/^github_pat_[A-Za-z0-9_]{20,300}$/', $token)) { $msg = 'Это не похоже на нужный ключ. Он начинается с github_pat_.'; }
  else {
    $code = run_houses($token);
    if ($code >= 200 && $code < 300) {
      $f = __DIR__ . '/config.php';
      $old = umask(0077);
      $saved = file_put_contents($f, "<?php\nreturn " . var_export(['token' => $token], true) . ";\n", LOCK_EX);
      umask($old);
      if ($saved === false) { $msg = 'Ключ подходит, но файл не сохранился. Напишите Claude.'; }
      else { @chmod($f, 0600); $msg = 'Готово. Ключ подходит, сбор домов запущен. Страница установки удалена.'; $done = true; @unlink(__FILE__); }
    }
    elseif ($code === 401) { $msg = 'GitHub не принял ключ. Скопируйте его ещё раз целиком.'; }
    elseif ($code === 403 || $code === 404) { $msg = 'У ключа не хватает прав. Нужен репозиторий NOVA-HELPER и право Actions: Read and write.'; }
    else { $msg = 'GitHub сейчас не ответил. Попробуйте ещё раз через минуту.'; }
  }
}
?><!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Обновление домов NOVA HELPER</title>
<style>body{font:15px/1.5 system-ui,sans-serif;background:#111113;color:#ecebef;display:grid;place-items:center;min-height:100vh;margin:0}
form,.box{background:#1a1a1d;border:1px solid #2a2a2e;border-radius:14px;padding:28px;width:min(420px,90vw);box-sizing:border-box}
h1{font-size:20px;margin:0 0 6px}p{color:#9a9aa2;margin:0 0 18px}.box p{margin:0}label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px}
input{width:100%;box-sizing:border-box;height:40px;border-radius:9px;border:1px solid #333;background:#0f0f11;color:#fff;padding:0 12px;font:inherit}
button{margin-top:20px;width:100%;height:42px;border:0;border-radius:10px;background:#ffc300;font-weight:700;font-size:15px;cursor:pointer}
.err{color:#ff8a8a}</style></head><body>
<?php if ($done): ?><div class="box"><h1>Обновление домов</h1><p><?= htmlspecialchars($msg) ?></p></div>
<?php else: ?><form method="post" autocomplete="off"><h1>Обновление домов</h1>
<p>Вставьте ключ GitHub. Он сохранится только на этом хостинге.</p>
<?php if ($msg): ?><p class="err"><?= htmlspecialchars($msg) ?></p><?php endif; ?>
<label>Ключ<input name="token" type="password" required></label>
<button>Проверить и сохранить</button></form><?php endif; ?>
</body></html>

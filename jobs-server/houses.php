<?php
// Запускается планировщиком хостинга каждые 30 минут (минуты 7 и 37). Из браузера закрыт (.htaccess).
declare(strict_types=1);
require __DIR__ . '/lib.php';
$f = __DIR__ . '/config.php';
if (!is_file($f)) { echo "not installed\n"; exit(1); }
$token = (require $f)['token'];
$code = run_houses($token);
if ($code === 0 || $code >= 500) { sleep(20); $code = run_houses($token); }
// Только последний результат: по нему видно, работает ли запуск
file_put_contents(__DIR__ . '/last.txt', gmdate('c') . " $code\n", LOCK_EX);
$ok = $code >= 200 && $code < 300;
echo $ok ? "ok\n" : "error $code\n";
exit($ok ? 0 : 1);

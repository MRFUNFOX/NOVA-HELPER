<?php
// Подключение читателя баз MaxMind DB (Apache-2.0, github.com/maxmind/MaxMind-DB-Reader-php)
spl_autoload_register(function (string $cls): void {
  if (str_starts_with($cls, 'MaxMind\\Db\\')) {
    $f = __DIR__ . '/' . str_replace('\\', '/', $cls) . '.php';
    if (is_file($f)) require $f;
  }
});

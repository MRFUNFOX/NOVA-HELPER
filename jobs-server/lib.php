<?php
// NOVA HELPER — задания по часам. Хостинг только нажимает кнопку «собрать» на GitHub, сам ничего не собирает.
declare(strict_types=1);

const REPO_API = 'https://api.github.com/repos/MRFUNFOX/NOVA-HELPER/actions/workflows/houses.yml';

/** Запускает сбор домов. Возвращает код ответа GitHub: 200/204 — запущено, 0 — нет связи */
function run_houses(string $token): int {
  $h = curl_init(REPO_API . '/dispatches');
  curl_setopt_array($h, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => json_encode(['ref' => 'main']),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 25,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $token, 'Accept: application/vnd.github+json', 'X-GitHub-Api-Version: 2022-11-28', 'User-Agent: nova-helper-jobs', 'Content-Type: application/json'],
  ]);
  curl_exec($h);
  return (int)curl_getinfo($h, CURLINFO_RESPONSE_CODE);
}

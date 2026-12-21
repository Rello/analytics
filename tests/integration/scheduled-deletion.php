<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

use OCA\Analytics\Activity\ActivityManager;
use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Db\DataloadMapper;
use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\FlexibleStorageMapper;
use OCA\Analytics\Db\StorageMapper;
use OCA\Analytics\Notification\NotificationManager;
use OCA\Analytics\Service\DataloadService;
use OCA\Analytics\Service\DatasetService;
use OCA\Analytics\Service\FlexibleStorageService;
use OCA\Analytics\Service\ReportService;
use OCA\Analytics\Service\StorageService;
use OCA\Analytics\Service\VariableService;
use OCP\IDBConnection;
use Psr\Log\NullLogger;

$root = getenv('NEXTCLOUD_ROOT') ?: (is_file(dirname(__DIR__, 4) . '/lib/base.php') ? dirname(__DIR__, 4) : '/var/www/html');
require_once $root . '/lib/base.php';
set_exception_handler(static function (Throwable $e): void {
	fwrite(STDERR, (string)$e . PHP_EOL);
	exit(1);
});

$server = \OC::$server;
$db = $server->get(IDBConnection::class);
$l10n = $server->getL10N('analytics');
$logger = new NullLogger();
$owner = 'analytics-deletion-' . bin2hex(random_bytes(6));
$datasets = new DatasetMapper($owner, $l10n, $db, $logger);
$storage = new StorageMapper($owner, $l10n, $db, $logger);
$loads = new DataloadMapper($owner, $db, $logger);

// Use the real schedule query without allowing any existing load to run.
$cron = new class(null, $db, $logger) extends DataloadMapper {
	public int $fixtureId;
	public function getDataloadBySchedule($schedule): array {
		return array_filter(parent::getDataloadBySchedule($schedule), fn (array $job): bool => (int)$job['id'] === $this->fixtureId);
	}
};
$notifications = new class extends NotificationManager {
	public function __construct() {}
	public function triggerNotification($object_type, $object_id, $subject, $subject_parameter, $user_id) {
		throw new RuntimeException('Unexpected notification from a scheduled deletion');
	}
};
$flexible = $server->get(FlexibleStorageService::class);
$service = new DataloadService(
	null, $l10n, $logger, $server->get(ActivityManager::class), $server->get(DatasourceController::class),
	$server->get(ReportService::class), $server->get(DatasetService::class), $server->get(StorageService::class),
	$server->get(VariableService::class), $notifications, $cron, $flexible,
);
$match = 'region-' . bin2hex(random_bytes(6));
$rows = [[$match, 'East', '1'], [$match, 'West', '2'], [$match . '-extra', 'East', '3']];

$checkDeletion = static function (int $target, string $dimension, callable $read, int $other) use ($loads, $cron, $service, $match, $storage): void {
	$before = $read();
	$protected = $storage->readRaw($other);
	$survivors = array_values(array_filter($before, static fn (array $row): bool => $row[0] === $match . '-extra'));
	if (count($before) !== 3 || count($survivors) !== 1 || count($protected) !== 1) {
		throw new RuntimeException('Scheduled deletion fixtures were not stored correctly');
	}
	$hasExpectedRows = static fn (array $expected): bool => $read() === $expected && $storage->readRaw($other) === $protected;

	$id = $loads->create($target, 0);
	$cron->fixtureId = $id;
	$filter = ['filterDimension' => 'unknown', 'filterOption' => 'EQ', 'filterValue' => $match];
	$loads->update($id, 'Invalid filter', json_encode($filter, JSON_THROW_ON_ERROR), 'b');
	$invalid = $service->execute($id, null, false);
	if ($invalid['error'] !== 1 || $invalid['delete'] !== 0 || !$hasExpectedRows($before)) {
		throw new RuntimeException("Invalid saved filter did not fail safely for $dimension");
	}

	$filter['filterDimension'] = $dimension;
	$loads->update($id, 'Exact region', json_encode($filter, JSON_THROW_ON_ERROR), 'b');
	$preview = $service->getDataFromDatasource($id, null, false);
	if ($preview['error'] !== 0 || (int)$preview['data']['count'] !== 2 || !$hasExpectedRows($before)) {
		throw new RuntimeException("Preview for $dimension should count two rows and leave both datasets unchanged");
	}

	$service->executeBySchedule('b');
	if (!$hasExpectedRows($survivors)) {
		throw new RuntimeException("Scheduled deletion for $dimension should remove only the two exact matches in the target dataset");
	}
	$repeat = $service->execute($id, null, false);
	if ($repeat['error'] !== 0 || $repeat['delete'] !== 0 || !$hasExpectedRows($survivors)) {
		throw new RuntimeException("Repeating a scheduled deletion for $dimension should remove no further rows");
	}
};

$db->beginTransaction();
try {
	$other = $datasets->create('Protected dataset', 'Region', 'Team', 'Count');
	$storage->create($other, $match, 'East', '4');
	$legacyId = $datasets->create('Scheduled deletion', 'Region', 'Team', 'Count');
	foreach ($rows as $row) {
		$storage->create($legacyId, ...$row);
	}
	$checkDeletion($legacyId, 'dimension1', static function () use ($storage, $legacyId): array {
		$stored = $storage->readRaw($legacyId);
		sort($stored);
		return $stored;
	}, $other);

	$flexibleId = $datasets->createFlexible('Scheduled flexible deletion');
	$mapper = new FlexibleStorageMapper($db);
	$header = ['Region', 'Team', 'Count'];
	$mapping = ['schemaVersion' => 1, 'sourceHeader' => $header, 'columns' => []];
	foreach ($header as $index => $name) {
		$column = $mapper->createColumn($flexibleId, [
			'name' => $name, 'position' => $index, 'nullable' => false,
			'type' => $index === 2 ? 'decimal' : 'text', 'role' => $index === 2 ? 'measure' : 'dimension',
			'defaultAggregation' => $index === 2 ? 'sum' : null,
		]);
		$mapping['columns'][] = ['column' => $column['ref'], 'sourceIndex' => $index];
	}
	$flexible->executeMappedLoad($flexibleId, $mapping, $header, $rows, false);
	$checkDeletion($flexibleId, $mapping['columns'][0]['column'], static fn (): array => $flexible->query($flexibleId, [])['data'], $other);
} finally {
	$db->rollBack();
}

if ($datasets->readOwn($legacyId) || $datasets->readOwn($flexibleId) || $datasets->readOwn($other)) {
	throw new RuntimeException('Scheduled deletion datasets remained after rollback');
}

echo "Scheduled deletion database integration check passed\n";

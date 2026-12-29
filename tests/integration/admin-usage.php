<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\FlexibleStorageMapper;
use OCA\Analytics\Db\StorageMapper;
use OCA\Analytics\Db\UsageMapper;
use OCP\IDBConnection;
use Psr\Log\NullLogger;

require_once (getenv('NEXTCLOUD_ROOT') ?: '/var/www/html') . '/lib/base.php';
set_exception_handler(static function (Throwable $e): void {
	fwrite(STDERR, (string)$e . PHP_EOL);
	exit(1);
});

$db = \OC::$server->get(IDBConnection::class);
$owner = 'analytics-usage-' . bin2hex(random_bytes(6));
$datasets = new DatasetMapper($owner, \OC::$server->getL10N('analytics'), $db, new NullLogger());
$classic = new StorageMapper($owner, \OC::$server->getL10N('analytics'), $db, new NullLogger());
$flexible = new FlexibleStorageMapper($db);
$mapper = new UsageMapper($db);
$read = static fn () => $mapper->datasets(DatasourceController::DATASET_TYPE_INTERNAL_DB);

$db->beginTransaction();
try {
	$baseline = $read()['unmatchedRecords'];
	$first = $datasets->create('Classic', 'Region', 'Team', 'Count');
	$second = $datasets->createFlexible('Flexible');
	$classic->create($first, 'Region', 'Team', '1');
	$flexible->createRecord($second, hash('sha256', $owner));
	$classic->create($first, 'Region', 'Other team', '2', $owner . '-other');
	$before = $read();
	$byId = array_column($before['datasets'], null, 'id');
	if ($before['unmatchedRecords'] !== $baseline + 1
		|| $byId[$first]['records'] !== 1 || $byId[$second]['records'] !== 1
		|| $byId[$first]['reports'] !== 0 || $byId[$second]['reports'] !== 0) {
		throw new RuntimeException('Only the record with a mismatched owner should be flagged');
	}

	// Remove only our fixture metadata to simulate interrupted cleanup.
	$datasets->delete($first);
	$datasets->delete($second);
	if ($read()['unmatchedRecords'] !== $baseline + 3) {
		throw new RuntimeException('Unmatched classic and flexible records were not counted exactly once');
	}
} finally {
	$db->rollBack();
}
if ($read()['unmatchedRecords'] !== $baseline) {
	throw new RuntimeException('Usage test did not restore the original unmatched record count');
}
echo "Admin usage database integration check passed\n";

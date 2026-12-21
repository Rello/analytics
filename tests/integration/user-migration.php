<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

use OCA\Analytics\Service\FlexibleStorageService;
use OCA\Analytics\Service\PanoramaFilterService;
use OCA\Analytics\UserMigration\AnalyticsMigrator;
use OCP\Files\Folder;
use OCP\IDBConnection;
use OCP\IUser;
use OCP\UserMigration\IExportDestination;
use OCP\UserMigration\IImportSource;
use OCP\UserMigration\UserMigrationException;
use Symfony\Component\Console\Output\NullOutput;

$root = getenv('NEXTCLOUD_ROOT') ?: (is_file(dirname(__DIR__, 4) . '/lib/base.php') ? dirname(__DIR__, 4) : '/var/www/html');
require_once $root . '/lib/base.php';
set_exception_handler(static function (Throwable $e): void {
	fwrite(STDERR, (string)$e . PHP_EOL);
	exit(1);
});

// Only the UID is needed. No accounts, sessions or archives are created on the server.
$newUser = static fn (): IUser => new class extends \OC\User\User {
	private string $testId;
	public function __construct() {
		$this->testId = 'analytics-migration-' . bin2hex(random_bytes(8));
	}
	public function getUID(): string {
		return $this->testId;
	}
};

$archive = new class implements IExportDestination, IImportSource {
	public array $files = [];
	public function addFileContents(string $path, string $content): void {
		$this->files[$path] = $content;
	}
	public function pathExists(string $path): bool {
		return isset($this->files[$path]);
	}
	public function getFileContents(string $path): string {
		return $this->files[$path];
	}
	public function addFileAsStream(string $path, $stream): void { throw new BadMethodCallException(); }
	public function copyFolder(Folder $folder, string $destinationPath, ?callable $nodeFilter = null): void { throw new BadMethodCallException(); }
	public function setMigratorVersions(array $versions): void { throw new BadMethodCallException(); }
	public function getFileAsStream(string $path) { throw new BadMethodCallException(); }
	public function getFolderListing(string $path): array { throw new BadMethodCallException(); }
	public function copyToFolder(Folder $destination, string $sourcePath): void { throw new BadMethodCallException(); }
	public function getMigratorVersions(): array { throw new BadMethodCallException(); }
	public function getMigratorVersion(string $migrator): ?int { throw new BadMethodCallException(); }
	public function getOriginalUid(): string { throw new BadMethodCallException(); }
	public function close(): void {}
};

$check = static function (bool $ok, string $message): void {
	if (!$ok) {
		throw new RuntimeException($message);
	}
};
$db = \OC::$server->get(IDBConnection::class);
$migrator = new AnalyticsMigrator($db, \OC::$server->getL10N('analytics'));
$output = new NullOutput();
$file = 'analytics/user-data.json';
$export = static function (IUser $user) use ($archive, $migrator, $output, $file): array {
	$archive->files = [];
	$migrator->export($user, $archive, $output);
	return json_decode($archive->getFileContents($file), true, 512, JSON_THROW_ON_ERROR);
};

$pages = [['layoutId' => 3, 'reports' => [
	['type' => 0, 'value' => 17], ['type' => 0, 'value' => 18], ['type' => 1, 'value' => '17'], null,
]]];
$filters = [[
	'id' => 'region', 'label' => 'Region c_31', 'enabled' => true, 'showInHeader' => false,
	'operator' => 'EQ', 'defaultValue' => 'c_31', 'mappings' => [
		['reportId' => 17, 'dimension' => 'c_31', 'dimensionLabel' => 'Region'],
		['reportId' => 18, 'dimension' => 'dimension1', 'dimensionLabel' => 'Region'],
	],
]];
$deletionFilter = ['filterDimension' => 'c_31', 'filterOption' => 'EQ', 'filterValue' => 'c_31'];
$fixture = [
	'datasets' => [
		['id' => 11, 'name' => 'Flexible', 'type' => 2, 'storage_mode' => 'flexible_shared', 'schema_version' => 1],
		['id' => 12, 'name' => 'Classic', 'type' => 2, 'dimension1' => 'Region'],
	],
	'columns' => [['id' => 31, 'dataset_id' => 11, 'name' => 'Region', 'column_role' => 'dimension']],
	'dataloads' => [
		['dataset' => 11, 'name' => 'Delete', 'datasource' => 0, 'option' => json_encode($deletionFilter)],
		['dataset' => 12, 'name' => 'Classic', 'datasource' => 0, 'option' => json_encode(['filterDimension' => 'dimension1'] + $deletionFilter)],
		['dataset' => 11, 'name' => 'Import', 'datasource' => 1, 'option' => json_encode($deletionFilter)],
	],
	'reports' => [
		['id' => 17, 'name' => 'Flexible', 'type' => 2, 'dataset' => 11],
		['id' => 18, 'name' => 'Classic', 'type' => 2, 'dataset' => 12],
	],
	'panoramas' => [
		['id' => 40, 'name' => 'Legacy', 'type' => 1, 'pages' => '[]'],
		['id' => 41, 'name' => 'Overview', 'type' => 1, 'pages' => json_encode($pages), 'filters' => json_encode($filters)],
	],
];

$db->beginTransaction();
try {
	$source = $newUser();
	$destination = $newUser();
	$withRecords = $fixture;
	foreach ([51 => 'North', 52 => 'South'] as $recordId => $region) {
		$withRecords['records'][] = ['id' => $recordId, 'dataset_id' => 11, 'dimension_key' => hash('sha256', $region)];
		$withRecords['values'][] = ['dataset_id' => 11, 'record_id' => $recordId, 'column_id' => 31, 'text_value' => $region];
	}
	$archive->addFileContents($file, json_encode($withRecords, JSON_THROW_ON_ERROR));
	$migrator->import($source, $archive, $output);
	$original = $export($source);
	$migrator->import($destination, $archive, $output);
	$imported = $export($destination);
	$reports = array_column($imported['reports'], null, 'name');
	$panoramas = array_column($imported['panoramas'], null, 'name');
	$check(count($reports) === 2 && count($panoramas) === 2 && count($imported['columns']) === 1, 'Unexpected imported objects');
	$check(array_intersect(array_column($original['reports'], 'id'), array_column($reports, 'id')) === [], 'Source report IDs reused');
	$check($imported['columns'][0]['id'] !== $original['columns'][0]['id'], 'Source column ID reused');
	$check($reports['Flexible']['dataset'] === $imported['columns'][0]['dataset_id'], 'Column attached to wrong dataset');
	$check($panoramas['Legacy']['filters'] === null, 'Legacy archive gained filters');
	$check(is_string($panoramas['Overview']['filters']), 'Panorama filters lost during migration');
	$flexId = (int)$reports['Flexible']['id'];
	$classicId = (int)$reports['Classic']['id'];
	$column = 'c_' . $imported['columns'][0]['id'];
	$loads = array_column($imported['dataloads'], null, 'name');
	$check($loads['Delete']['dataset'] === $reports['Flexible']['dataset'], 'Deletion job attached to wrong dataset');
	$check(json_decode($loads['Delete']['option'], true) === ['filterDimension' => $column] + $deletionFilter, 'Deletion dimension was not remapped or a literal changed');
	$check($loads['Classic']['option'] === $fixture['dataloads'][1]['option'], 'Classic deletion filter changed');
	$check($loads['Import']['option'] === $fixture['dataloads'][2]['option'], 'Ordinary datasource options changed');
	$pages[0]['reports'][0]['value'] = $flexId;
	$pages[0]['reports'][1]['value'] = $classicId;
	$check(json_decode($panoramas['Overview']['pages'], true) === $pages, 'Tile references or unrelated content changed');
	$filters[0]['mappings'][0]['reportId'] = $flexId;
	$filters[0]['mappings'][0]['dimension'] = $column;
	$filters[0]['mappings'][1]['reportId'] = $classicId;
	$saved = PanoramaFilterService::normalize($panoramas['Overview']['filters'], $pages);
	$check($saved === $filters, 'Filter references, labels or defaults changed');
	$result = PanoramaFilterService::apply($reports['Flexible'], $saved, ['region' => 'North']);
	$check(json_decode($result['filteroptions'], true)['filter'] === [['dimension' => $column, 'option' => 'EQ', 'value' => 'North']], 'Wrong migrated filter target');
	$storage = \OC::$server->get(FlexibleStorageService::class);
	$datasetId = (int)$reports['Flexible']['dataset'];
	$all = $storage->queryForReport($datasetId, $reports['Flexible'])['data'];
	sort($all);
	$check($all === [['North'], ['South']], 'Migrated dataset must preserve both regions');
	$check($storage->queryForReport($datasetId, $result)['data'] === [['North']], 'Migrated Panorama applied the wrong region');

	$assertRollback = static function (array $invalid, string $reason, string $case) use ($archive, $check, $export, $file, $migrator, $newUser, $output): void {
		$failed = $newUser();
		$archive->addFileContents($file, json_encode($invalid, JSON_THROW_ON_ERROR));
		try {
			$migrator->import($failed, $archive, $output);
			throw new RuntimeException("Invalid filter was accepted: $case");
		} catch (UserMigrationException $e) {
			$check($e->getPrevious()?->getMessage() === $reason, "Unexpected migration failure for $case: $e");
		}
		$check(array_filter($export($failed)) === [], "Partial user data survived a failed import: $case");
	};
	$invalid = $fixture;
	unset($invalid['reports'][1]);
	$assertRollback($invalid, 'Unknown panorama filter report', 'missing report');

	// Exercise each consumer independently. Dataloads are imported before panoramas.
	$missing = $foreign = $measure = $fixture;
	$missing['columns'] = [];
	$foreign['datasets'][] = ['id' => 13, 'name' => 'Other'] + $fixture['datasets'][0];
	$foreign['columns'][0]['dataset_id'] = 13;
	$foreign['columns'][] = ['id' => 32] + $fixture['columns'][0];
	$measure['columns'][0]['column_role'] = 'measure';
	foreach (['missing' => $missing, 'other dataset' => $foreign, 'measure' => $measure] as $case => $invalid) {
		$assertRollback(['panoramas' => []] + $invalid, 'Unknown filter dimension c_31', "deletion job, $case");
		array_shift($invalid['dataloads']);
		$assertRollback($invalid, 'Unknown filter dimension c_31', "panorama, $case");
	}
	// Export queries do not promise a row order. Compare all fields within each table.
	$after = $export($source);
	foreach ($original as $table => $beforeRows) {
		sort($beforeRows);
		sort($after[$table]);
		$check($after[$table] === $beforeRows, "Source data changed in $table");
	}
} finally {
	$db->rollBack();
}
echo "User migration round trip and rollback passed\n";

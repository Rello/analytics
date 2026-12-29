<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\FlexibleStorageMapper;
use OCA\Analytics\Db\ReportMapper;
use OCA\Analytics\Db\StorageMapper;
use OCA\Analytics\Exception\FlexibleStorageException;
use OCA\Analytics\Service\FlexibleStorageService;
use OCA\Analytics\Service\ThresholdService;
use OCA\Analytics\Storage\DatasetStorageResolver;
use OCA\Analytics\Storage\FlexibleValueNormalizer;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use Psr\Log\NullLogger;

$nextcloudRoot = getenv('NEXTCLOUD_ROOT') ?: (is_file(dirname(__DIR__, 4) . '/lib/base.php') ? dirname(__DIR__, 4) : '/var/www/html');
require_once $nextcloudRoot . '/lib/base.php';
set_exception_handler(static function (Throwable $e): void {
	fwrite(STDERR, (string)$e . PHP_EOL);
	exit(1);
});

$db = \OC::$server->get(IDBConnection::class);
$owner = 'analytics-storage-' . bin2hex(random_bytes(6));
$l10n = \OC::$server->getL10N('analytics');
$logger = new NullLogger();
$datasets = new DatasetMapper($owner, $l10n, $db, $logger);
$legacy = new StorageMapper($owner, $l10n, $db, $logger);
$mapper = new FlexibleStorageMapper($db);
$normalizer = new FlexibleValueNormalizer();
$datasetId = 0;

$countRows = static function (IDBConnection $connection, string $table, string $column, int $value): int {
	$query = $connection->getQueryBuilder();
	$query->selectAlias($query->func()->count('*'), 'count')->from($table);
	$query->where($query->expr()->eq($column, $query->createNamedParameter($value, IQueryBuilder::PARAM_INT)));
	return (int)$query->executeQuery()->fetchOne();
};

try {
	$datasetId = $datasets->createFlexible('Flexible DB integration test');

	$columns = [];
	foreach ([
		['name' => 'Date', 'type' => 'date', 'role' => 'dimension', 'position' => 0, 'nullable' => false, 'defaultAggregation' => null],
		['name' => 'Region', 'type' => 'text', 'role' => 'dimension', 'position' => 1, 'nullable' => false, 'defaultAggregation' => null],
		['name' => 'Revenue', 'type' => 'decimal', 'role' => 'measure', 'position' => 2, 'nullable' => false, 'defaultAggregation' => 'sum'],
		['name' => 'Cost', 'type' => 'decimal', 'role' => 'measure', 'position' => 3, 'nullable' => false, 'defaultAggregation' => 'sum'],
	] as $definition) {
		$columns[] = $mapper->createColumn($datasetId, $definition);
	}

	foreach ([
		['2026-09-01', 'Germany', '11', '3'],
		['2026-09-02', 'Germany', '2', '2'],
		['2026-09-03', 'Germany', '2', '4'],
	] as $rowIndex => $row) {
		$values = [];
		foreach ($columns as $columnIndex => $column) {
			$values[(int)$column['id']] = $normalizer->normalizeValue($column, $row[$columnIndex], $rowIndex);
		}
		$recordId = $mapper->createRecord($datasetId, $normalizer->dimensionKey(array_slice($columns, 0, 2), $values));
		foreach ($values as $columnId => $value) {
			$mapper->writeValue($datasetId, $recordId, $columnId, $value);
		}
	}

	$projection = [
		['column' => $columns[1], 'aggregation' => ''],
		['column' => $columns[2], 'aggregation' => 'sum'],
		['column' => $columns[3], 'aggregation' => 'sum'],
	];
	$rows = $mapper->query($datasetId, $projection, [], [], true, 100, 0);
	if (count($rows) !== 1 || (string)$rows[0][$columns[1]['ref']] !== 'Germany') {
		throw new RuntimeException('Flexible grouped query returned unexpected dimensions');
	}
	$canonical = static function (mixed $value): string {
		$value = (string)$value;
		return str_contains($value, '.') ? (rtrim(rtrim($value, '0'), '.') ?: '0') : $value;
	};
	if ($canonical($rows[0][$columns[2]['ref']]) !== '15' || $canonical($rows[0][$columns[3]['ref']]) !== '9') {
		throw new RuntimeException('Flexible multi-measure aggregates were multiplied or changed precision');
	}
	foreach ([
		'avg' => '5',
		'min' => '2',
		'max' => '11',
		'count' => '3',
		'count_distinct' => '2',
	] as $aggregation => $expected) {
		$aggregateRows = $mapper->query($datasetId, [
			['column' => $columns[2], 'aggregation' => $aggregation],
		], [], [], true, 100, 0);
		if (count($aggregateRows) !== 1 || $canonical($aggregateRows[0][$columns[2]['ref']]) !== $expected) {
			throw new RuntimeException('Flexible ' . $aggregation . ' query returned an unexpected result');
		}
	}
	if ($countRows($db, 'analytics_flex_records', 'dataset_id', $datasetId) !== 3 || $countRows($db, 'analytics_flex_values', 'dataset_id', $datasetId) !== 12) {
		throw new RuntimeException('Flexible records were not stored exclusively in the shared tables');
	}
	if ($countRows($db, 'analytics_facts', 'dataset', $datasetId) !== 0) {
		throw new RuntimeException('Flexible writes changed legacy analytics_facts rows');
	}

	// Exercise the real transaction, including deletion and the first write of the second record.
	$replacementMapper = new class($db) extends FlexibleStorageMapper {
		public int $deleted = 0;
		public int $writes = 0;
		public ?RuntimeException $failure = null;
		public function deleteRecords(int $datasetId): int {
			$this->deleted = parent::deleteRecords($datasetId);
			return $this->deleted;
		}
		public function writeValue(int $datasetId, int $recordId, int $columnId, ?array $value): void {
			parent::writeValue($datasetId, $recordId, $columnId, $value);
			if (++$this->writes === 5 && $this->failure !== null) {
				throw $this->failure;
			}
		}
	};
	$reports = new class($db) extends ReportMapper {
		public array $versions = [];
		public function __construct(private IDBConnection $connection) {}
		public function increaseVersionByDataset(int $datasetId): bool {
			$this->versions[] = ['dataset' => $datasetId, 'inTransaction' => $this->connection->inTransaction()];
			return true;
		}
	};
	$thresholds = new class($db) extends ThresholdService {
		public array $batches = [];
		public function __construct(private IDBConnection $connection) {}
		public function validateFlexibleRecords(int $datasetId, array $records): void {
			$this->batches[] = ['dataset' => $datasetId, 'count' => count($records), 'inTransaction' => $this->connection->inTransaction()];
		}
	};
	$service = new FlexibleStorageService(
		$datasets, $replacementMapper, $reports, new DatasetStorageResolver($datasets, $legacy, $replacementMapper),
		$normalizer, $thresholds, $logger,
	);
	$header = array_column($columns, 'name');
	$mapping = ['schemaVersion' => 1, 'sourceHeader' => $header, 'columns' => []];
	$allColumns = [];
	foreach ($columns as $index => $column) {
		$mapping['columns'][] = ['column' => $column['ref'], 'sourceIndex' => $index];
		$allColumns[] = ['column' => $column, 'aggregation' => ''];
	}
	$readRecords = static fn (): array => $mapper->query($datasetId, $allColumns, [], [], false, 0, 0);
	$original = $readRecords();
	$replacement = [
		['2026-10-01', 'France', '21', '5'],
		['2026-10-02', 'France', '22', '8'],
	];
	$assertUnchanged = static function () use ($db, $readRecords, $original, $reports, $thresholds, $countRows, $datasetId): void {
		if ($db->inTransaction() || count($original) !== 3 || $readRecords() !== $original
			|| $countRows($db, 'analytics_flex_values', 'dataset_id', $datasetId) !== 12) {
			throw new RuntimeException('Rejected replacement did not preserve the original record IDs and values');
		}
		if ($reports->versions !== [] || $thresholds->batches !== []) {
			throw new RuntimeException('Rejected replacement triggered version updates or threshold evaluation');
		}
	};

	try {
		$service->executeMappedLoad($datasetId, $mapping, ['Date', 'Region', 'Cost', 'Revenue'], $replacement, true);
		throw new RuntimeException('Reordered source header was accepted');
	} catch (FlexibleStorageException $e) {
		if ($e->getErrorCode() !== 'source_header_changed' || $replacementMapper->deleted !== 0 || $replacementMapper->writes !== 0) {
			throw $e;
		}
	}
	$assertUnchanged();

	$replacementMapper->failure = new RuntimeException('Injected interruption during replacement');
	try {
		$service->executeMappedLoad($datasetId, $mapping, $header, $replacement, true);
		throw new RuntimeException('Failed replacement was reported as successful');
	} catch (FlexibleStorageException $e) {
		if ($e->getErrorCode() !== 'record_write_failed' || $e->getPrevious() !== $replacementMapper->failure
			|| $replacementMapper->deleted !== 3 || $replacementMapper->writes !== 5) {
			throw $e;
		}
	}
	$assertUnchanged();

	$replacementMapper->failure = null;
	$result = $service->executeMappedLoad($datasetId, $mapping, $header, $replacement, true);
	$stored = $readRecords();
	if ($result['error'] !== 0 || $result['delete'] !== 3 || $result['insert'] !== 2 || count($stored) !== 2
		|| array_map($canonical, array_column($stored, $columns[2]['ref'])) !== ['21', '22']
		|| $reports->versions !== [['dataset' => $datasetId, 'inTransaction' => false]]
		|| $thresholds->batches !== [['dataset' => $datasetId, 'count' => 2, 'inTransaction' => false]]) {
		throw new RuntimeException('Valid replacement did not store and publish both rows exactly once');
	}

	// Drivers may return DECIMAL(30,10) values as "1.0000000000".
	$active = $mapper->createColumn($datasetId, [
		'name' => 'Active', 'type' => 'boolean', 'role' => 'measure', 'position' => 4, 'nullable' => true, 'defaultAggregation' => 'sum',
	]);
	$service->upsertRecords($datasetId, 1, [
		['values' => array_combine(array_column([...$columns, $active], 'ref'), ['2026-11-01', 'Spain', '1', '1', true])],
		['values' => array_combine(array_column([...$columns, $active], 'ref'), ['2026-11-02', 'Spain', '1', '1', false])],
	]);
	foreach ([true, false] as $expected) {
		$booleans = $service->query($datasetId, [
			'aggregate' => false,
			'columns' => [$active['ref']],
			'filters' => [['column' => $active['ref'], 'operator' => 'EQ', 'value' => $expected]],
		], true);
		if ($booleans['data'] !== [[$expected]]) {
			throw new RuntimeException('Stored boolean ' . var_export($expected, true) . ' was returned as ' . json_encode($booleans['data']));
		}
	}

} finally {
	if ($db->inTransaction()) {
		$db->rollBack();
	}
	if ($datasetId > 0) {
		$mapper->deleteDataset($datasetId);
		$datasets->delete($datasetId);
	}
}

echo "Flexible storage database integration check passed\n";

<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\UserMigration;

use OCA\Analytics\Service\PanoramaFilterService;
use OCA\Analytics\Storage\ClassicDecimal;
use OCA\Analytics\Storage\FlexibleValueNormalizer;
use OCP\DB\Exception;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\IL10N;
use OCP\IUser;
use OCP\UserMigration\IExportDestination;
use OCP\UserMigration\IImportSource;
use OCP\UserMigration\IMigrator;
use OCP\UserMigration\UserMigrationException;
use Symfony\Component\Console\Output\OutputInterface;

class AnalyticsMigrator implements IMigrator {
	private const EXPORT_FILE = 'analytics/user-data.json';
	private const VERSION = 2;

	public function __construct(
		private IDBConnection $db,
		private IL10N $l10n,
	) {
	}

	public function export(IUser $user, IExportDestination $exportDestination, OutputInterface $output): void {
		$uid = $user->getUID();
		$output->writeln('<info>Exporting Analytics data</info>');

		$datasets = $this->fetchAllByUser('analytics_dataset', $uid);
		$datasetIds = array_map(static fn (array $row): int => (int)$row['id'], $datasets);

		$reports = $this->fetchAllByUser('analytics_report', $uid);
		$reportIds = array_map(static fn (array $row): int => (int)$row['id'], $reports);

		$payload = [
			'datasets' => $datasets,
			'reports' => $reports,
			'dataloads' => $this->fetchAllByIds('analytics_dataload', 'dataset', $datasetIds),
			'facts' => $this->fetchAllByIds('analytics_facts', 'dataset', $datasetIds),
			'columns' => $this->fetchAllByIds('analytics_flex_columns', 'dataset_id', $datasetIds),
			'records' => $this->fetchAllByIds('analytics_flex_records', 'dataset_id', $datasetIds),
			'values' => $this->fetchAllByIds('analytics_flex_values', 'dataset_id', $datasetIds),
			'thresholds' => $this->fetchAllByIds('analytics_threshold', 'report', $reportIds),
			'panoramas' => $this->fetchAllByUser('analytics_panorama', $uid),
		];

		$encoded = json_encode($payload, JSON_THROW_ON_ERROR);
		$exportDestination->addFileContents(self::EXPORT_FILE, $encoded);
	}

	public function import(IUser $user, IImportSource $importSource, OutputInterface $output): void {
		if (!$importSource->pathExists(self::EXPORT_FILE)) {
			$output->writeln('<comment>No Analytics data found in archive</comment>');
			return;
		}

		$raw = $importSource->getFileContents(self::EXPORT_FILE);
		$payload = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
		if (!is_array($payload)) {
			throw new UserMigrationException('Invalid Analytics migration payload');
		}

		$uid = $user->getUID();
		$datasetMap = [];
		$reportMap = [];
		$reportDatasetMap = [];
		foreach (($payload['reports'] ?? []) as $report) {
			if (isset($report['id'], $report['dataset'])) {
				$reportDatasetMap[(int)$report['id']] = (int)$report['dataset'];
			}
		}

		$this->db->beginTransaction();
		try {
			$datasetMap = $this->importDatasets($uid, $payload['datasets'] ?? []);
			[$columnMaps, $dimensionMaps] = $this->importFlexibleStorage($payload, $datasetMap);
			$reportMap = $this->importReports($uid, $payload['reports'] ?? [], $datasetMap, $columnMaps);
			$this->importDataloads($uid, $payload['dataloads'] ?? [], $datasetMap, $columnMaps, $dimensionMaps);
			$this->importFacts($uid, $payload['facts'] ?? [], $datasetMap);
			$this->importThresholds($uid, $payload['thresholds'] ?? [], $reportMap, $reportDatasetMap, $columnMaps);
			$this->importPanoramas($uid, $payload['panoramas'] ?? [], $reportMap, $reportDatasetMap, $dimensionMaps);
			$this->db->commit();
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw new UserMigrationException('Unable to import Analytics data', 0, $e);
		}
	}

	public function getId(): string {
		return 'analytics';
	}

	public function getDisplayName(): string {
		return $this->l10n->t('Analytics');
	}

	public function getDescription(): string {
		return $this->l10n->t('Reports, datasets and panoramas');
	}

	public function getVersion(): int {
		return self::VERSION;
	}

	public function canImport(IImportSource $importSource): bool {
		try {
			$version = $importSource->getMigratorVersion($this->getId());
		} catch (UserMigrationException) {
			return false;
		}

		if ($version === null) {
			return true;
		}

		return $version <= self::VERSION;
	}

	/**
	 * @return list<array<string,mixed>>
	 * @throws Exception
	 */
	private function fetchAllByUser(string $table, string $uid): array {
		$sql = $this->db->getQueryBuilder();
		$sql->from($table)
			->select('*')
			->where($sql->expr()->eq('user_id', $sql->createNamedParameter($uid)));

		$statement = $sql->executeQuery();
		$result = $statement->fetchAll();
		$statement->closeCursor();

		return is_array($result) ? $result : [];
	}

	/**
	 * @param list<int> $ids
	 * @return list<array<string,mixed>>
	 * @throws Exception
	 */
	private function fetchAllByIds(string $table, string $idColumn, array $ids): array {
		if ($ids === []) {
			return [];
		}

		$sql = $this->db->getQueryBuilder();
		$sql->from($table)
			->select('*')
			->where($sql->expr()->in($idColumn, $sql->createParameter('ids')))
			->setParameter('ids', $ids, IQueryBuilder::PARAM_INT_ARRAY);

		$statement = $sql->executeQuery();
		$result = $statement->fetchAll();
		$statement->closeCursor();

		return is_array($result) ? $result : [];
	}

	/**
	 * @param list<array<string,mixed>> $rows
	 * @return array<int,int>
	 * @throws Exception
	 */
	private function importDatasets(string $uid, array $rows): array {
		$idMap = [];

		foreach ($rows as $row) {
			if (!isset($row['id'])) {
				continue;
			}

			$oldId = (int)$row['id'];
			$newId = $this->insertAndReturnId('analytics_dataset', [
				'user_id' => $uid,
				'name' => $row['name'] ?? '',
				'subheader' => $row['subheader'] ?? null,
				'dimension1' => $row['dimension1'] ?? '',
				'dimension2' => $row['dimension2'] ?? '',
				'value' => $row['value'] ?? '',
				'type' => isset($row['type']) ? (int)$row['type'] : 0,
				'parent' => 0,
				'ai_index' => isset($row['ai_index']) ? (int)$row['ai_index'] : 0,
				'storage_mode' => $row['storage_mode'] ?? 'legacy',
				'schema_version' => isset($row['schema_version']) ? (int)$row['schema_version'] : 0,
			]);
			$idMap[$oldId] = $newId;
		}

		foreach ($rows as $row) {
			if (!isset($row['id']) || !isset($idMap[(int)$row['id']])) {
				continue;
			}

			$newId = $idMap[(int)$row['id']];
			$oldParent = isset($row['parent']) ? (int)$row['parent'] : 0;
			$newParent = $oldParent === 0 ? 0 : ($idMap[$oldParent] ?? 0);
			$this->updateById('analytics_dataset', $newId, ['parent' => $newParent]);
		}

		return $idMap;
	}

	/**
	 * @param list<array<string,mixed>> $rows
	 * @param array<int,int> $datasetMap
	 * @return array<int,int>
	 * @throws Exception
	 */
	private function importReports(string $uid, array $rows, array $datasetMap, array $columnMaps = []): array {
		$idMap = [];

		foreach ($rows as $row) {
			if (!isset($row['id'])) {
				continue;
			}

			$oldId = (int)$row['id'];
			$oldDataset = isset($row['dataset']) ? (int)$row['dataset'] : 0;
			$newDataset = $oldDataset === 0 ? 0 : ($datasetMap[$oldDataset] ?? 0);
			$columnMap = $columnMaps[$oldDataset] ?? [];

			$newId = $this->insertAndReturnId('analytics_report', [
				'user_id' => $uid,
				'dataset' => $newDataset,
				'name' => $row['name'] ?? '',
				'subheader' => $row['subheader'] ?? null,
				'link' => $row['link'] ?? '',
				'type' => isset($row['type']) ? (int)$row['type'] : 0,
				'parent' => 0,
				'dimension1' => $this->remapReferenceValue($row['dimension1'] ?? '', $columnMap),
				'dimension2' => $this->remapReferenceValue($row['dimension2'] ?? '', $columnMap),
				'value' => $this->remapReferenceValue($row['value'] ?? '', $columnMap),
				'chart' => $row['chart'] ?? 'line',
				'visualization' => $row['visualization'] ?? 'table',
				'chartoptions' => $this->remapReferenceJson($row['chartoptions'] ?? null, $columnMap),
				'dataoptions' => $this->remapReferenceJson($row['dataoptions'] ?? null, $columnMap),
				'filteroptions' => $this->remapReferenceJson($row['filteroptions'] ?? null, $columnMap),
				'tableoptions' => $this->remapReferenceJson($row['tableoptions'] ?? null, $columnMap),
				'refresh' => isset($row['refresh']) ? (int)$row['refresh'] : 0,
				'version' => isset($row['version']) ? (int)$row['version'] : 0,
			]);
			$idMap[$oldId] = $newId;
		}

		foreach ($rows as $row) {
			if (!isset($row['id']) || !isset($idMap[(int)$row['id']])) {
				continue;
			}

			$newId = $idMap[(int)$row['id']];
			$oldParent = isset($row['parent']) ? (int)$row['parent'] : 0;
			$newParent = $oldParent === 0 ? 0 : ($idMap[$oldParent] ?? 0);
			$this->updateById('analytics_report', $newId, ['parent' => $newParent]);
		}

		return $idMap;
	}

	/**
	 * @param list<array<string,mixed>> $rows
	 * @param array<int,int> $datasetMap
	 * @param array<int,array<string,string>> $columnMaps
	 * @param array<int,array<string,string>> $dimensionMaps
	 * @throws Exception
	 */
	private function importDataloads(string $uid, array $rows, array $datasetMap, array $columnMaps, array $dimensionMaps): void {
		foreach ($rows as $row) {
			$oldDataset = isset($row['dataset']) ? (int)$row['dataset'] : 0;
			$newDataset = $datasetMap[$oldDataset] ?? null;
			if ($newDataset === null) {
				continue;
			}

			$datasource = (int)($row['datasource'] ?? 0);
			$option = $row['option'] ?? '{}';
			if ($datasource === 0) {
				// Only deletion jobs use a target column here. Filter values may also contain literal column IDs.
				$filter = json_decode($option);
				if (is_string($filter->filterDimension ?? null)) {
					$dimension = $this->remapFilterDimension($filter->filterDimension, $dimensionMaps[$oldDataset] ?? []);
					if ($dimension !== $filter->filterDimension) {
						$filter->filterDimension = $dimension;
						$option = json_encode($filter, JSON_THROW_ON_ERROR);
					}
				}
			}

			$this->insertAndReturnId('analytics_dataload', [
				'user_id' => $uid,
				'name' => $row['name'] ?? '',
				'dataset' => $newDataset,
				'datasource' => $datasource,
				'option' => $option,
				'schedule' => $row['schedule'] ?? null,
				'storage_mapping' => $this->remapReferenceJson($row['storage_mapping'] ?? null, $columnMaps[$oldDataset] ?? []),
			]);
		}
	}

	/**
	 * @param array<string,mixed> $payload
	 * @param array<int,int> $datasetMap
	 * @return array{array<int,array<string,string>>,array<int,array<string,string>>} All columns and filterable dimensions by old dataset ID
	 */
	private function importFlexibleStorage(array $payload, array $datasetMap): array {
		$columnMaps = [];
		$dimensionMaps = [];
		$columnIdMap = [];
		$recordIdMap = [];
		$newColumnsByOldId = [];
		$dimensionColumnIdsByDataset = [];
		$oldRecordDataset = [];
		$valuesByOldRecord = [];

		foreach (($payload['columns'] ?? []) as $row) {
			$oldDataset = isset($row['dataset_id']) ? (int)$row['dataset_id'] : 0;
			$newDataset = $datasetMap[$oldDataset] ?? null;
			if ($newDataset === null || !isset($row['id'])) {
				continue;
			}
			$newId = $this->insertAndReturnId('analytics_flex_columns', [
				'dataset_id' => $newDataset,
				'name' => $row['name'] ?? '',
				'logical_type' => $row['logical_type'] ?? 'text',
				'column_role' => $row['column_role'] ?? 'measure',
				'display_position' => isset($row['display_position']) ? (int)$row['display_position'] : 0,
				'nullable_flag' => isset($row['nullable_flag']) ? (int)$row['nullable_flag'] : 1,
				'default_aggregation' => $row['default_aggregation'] ?? null,
			]);
			$oldId = (int)$row['id'];
			$columnIdMap[$oldId] = $newId;
			$newColumnsByOldId[$oldId] = [
				'id' => $newId,
				'ref' => 'c_' . $newId,
				'type' => $row['logical_type'] ?? 'text',
				'role' => $row['column_role'] ?? 'measure',
				'nullable' => (bool)($row['nullable_flag'] ?? 1),
			];
			if (($row['column_role'] ?? 'measure') === 'dimension') {
				$dimensionColumnIdsByDataset[$oldDataset][] = $oldId;
				$dimensionMaps[$oldDataset]['c_' . $oldId] = 'c_' . $newId;
			}
			$columnMaps[$oldDataset]['c_' . $oldId] = 'c_' . $newId;
		}

		foreach (($payload['records'] ?? []) as $row) {
			$oldDataset = isset($row['dataset_id']) ? (int)$row['dataset_id'] : 0;
			$newDataset = $datasetMap[$oldDataset] ?? null;
			if ($newDataset === null || !isset($row['id'])) {
				continue;
			}
			$newId = $this->insertAndReturnId('analytics_flex_records', [
				'dataset_id' => $newDataset,
				'dimension_key' => $row['dimension_key'] ?? '',
				'updated_at' => $row['updated_at'] ?? gmdate('Y-m-d H:i:s'),
			]);
			$recordIdMap[(int)$row['id']] = $newId;
			$oldRecordDataset[(int)$row['id']] = $oldDataset;
		}

		foreach (($payload['values'] ?? []) as $row) {
			$oldDataset = isset($row['dataset_id']) ? (int)$row['dataset_id'] : 0;
			$newDataset = $datasetMap[$oldDataset] ?? null;
			$newRecord = isset($row['record_id']) ? ($recordIdMap[(int)$row['record_id']] ?? null) : null;
			$newColumn = isset($row['column_id']) ? ($columnIdMap[(int)$row['column_id']] ?? null) : null;
			if ($newDataset === null || $newRecord === null || $newColumn === null) {
				continue;
			}
			$this->insertAndReturnId('analytics_flex_values', [
				'dataset_id' => $newDataset,
				'record_id' => $newRecord,
				'column_id' => $newColumn,
				'text_value' => $row['text_value'] ?? null,
				'decimal_value' => $row['decimal_value'] ?? null,
				'datetime_value' => $row['datetime_value'] ?? null,
			]);
			$valuesByOldRecord[(int)$row['record_id']][(int)$row['column_id']] = $row;
		}

		$normalizer = new FlexibleValueNormalizer();
		foreach ($recordIdMap as $oldRecordId => $newRecordId) {
			$dimensions = [];
			$normalizedValues = [];
			$oldDataset = $oldRecordDataset[$oldRecordId] ?? 0;
			foreach (($dimensionColumnIdsByDataset[$oldDataset] ?? []) as $oldColumnId) {
				$valueRow = $valuesByOldRecord[$oldRecordId][$oldColumnId] ?? [];
				$column = $newColumnsByOldId[$oldColumnId] ?? null;
				if ($column === null) {
					continue;
				}
				$dimensions[] = $column;
				$rawValue = match ($column['type']) {
					'text' => $valueRow['text_value'] ?? null,
					'decimal', 'boolean' => $valueRow['decimal_value'] ?? null,
					'date' => isset($valueRow['datetime_value']) ? substr((string)$valueRow['datetime_value'], 0, 10) : null,
					'datetime' => isset($valueRow['datetime_value'])
						? str_replace(' ', 'T', substr((string)$valueRow['datetime_value'], 0, 19)) . 'Z'
						: null,
					default => null,
				};
				$normalizedValues[(int)$column['id']] = $normalizer->normalizeValue($column, $rawValue, 0);
			}
			if ($dimensions !== []) {
				$this->updateById('analytics_flex_records', $newRecordId, [
					'dimension_key' => $normalizer->dimensionKey($dimensions, $normalizedValues),
				]);
			}
		}

		return [$columnMaps, $dimensionMaps];
	}

	/**
	 * @param list<array<string,mixed>> $rows
	 * @param array<int,int> $datasetMap
	 * @throws Exception
	 */
	private function importFacts(string $uid, array $rows, array $datasetMap): void {
		foreach ($rows as $row) {
			$oldDataset = isset($row['dataset']) ? (int)$row['dataset'] : 0;
			$newDataset = $datasetMap[$oldDataset] ?? null;
			if ($newDataset === null) {
				continue;
			}

			$value = ClassicDecimal::normalize($row['value'] ?? 0, false);
			if ($value === false) {
				throw new UserMigrationException('Invalid classic dataset value');
			}
			$this->insertAndReturnId('analytics_facts', [
				'user_id' => $uid,
				'dataset' => $newDataset,
				'dimension1' => $row['dimension1'] ?? null,
				'dimension2' => $row['dimension2'] ?? null,
				'value' => $value,
				'timestamp' => isset($row['timestamp']) ? (int)$row['timestamp'] : time(),
			]);
		}
	}

	/**
	 * @param list<array<string,mixed>> $rows
	 * @param array<int,int> $reportMap
	 * @throws Exception
	 */
	private function importThresholds(string $uid, array $rows, array $reportMap, array $reportDatasetMap, array $columnMaps): void {
		foreach ($rows as $row) {
			$oldReport = isset($row['report']) ? (int)$row['report'] : 0;
			$newReport = $reportMap[$oldReport] ?? null;
			if ($newReport === null) {
				continue;
			}

			$this->insertAndReturnId('analytics_threshold', [
				'user_id' => $uid,
				'report' => $newReport,
				'dimension' => $this->normalizeNullableInt($row['dimension'] ?? null),
				'source_column_ref' => $this->remapReferenceValue(
					$row['source_column_ref'] ?? null,
					$columnMaps[$reportDatasetMap[$oldReport] ?? 0] ?? []
				),
				'target' => $row['target'] ?? 0,
				'option' => $row['option'] ?? '',
				'severity' => isset($row['severity']) ? (int)$row['severity'] : 0,
				'coloring' => $row['coloring'] ?? 'row',
				'sequence' => isset($row['sequence']) ? (int)$row['sequence'] : 1,
			]);
		}
	}

	/**
	 * Keep nullable integer fields nullable during import instead of coercing them to empty strings.
	 */
	private function normalizeNullableInt(mixed $value): ?int {
		if ($value === null || $value === '') {
			return null;
		}

		return (int)$value;
	}

	/**
	 * @param list<array<string,mixed>> $rows
	 * @param array<int,int> $reportMap
	 * @param array<int,int> $reportDatasetMap
	 * @param array<int,array<string,string>> $dimensionMaps
	 * @throws Exception
	 */
	private function importPanoramas(string $uid, array $rows, array $reportMap, array $reportDatasetMap, array $dimensionMaps): void {
		$idMap = [];

		foreach ($rows as $row) {
			if (!isset($row['id'])) {
				continue;
			}

			$oldId = (int)$row['id'];
			$pages = json_decode((string)($row['pages'] ?? '[]'), true);
			$pages = is_array($pages) ? $pages : [];
			$filters = $row['filters'] ?? null;
			if ($filters !== null && $filters !== '') {
				// Validate against the original tiles before replacing report and dataset-scoped column IDs.
				$filters = PanoramaFilterService::normalize($filters, $pages);
				foreach ($filters as &$filter) {
					foreach ($filter['mappings'] as &$mapping) {
						$reportId = $mapping['reportId'];
						$mapping['reportId'] = $reportMap[$reportId] ?? throw new \InvalidArgumentException('Unknown panorama filter report');
						$dimensions = $dimensionMaps[$reportDatasetMap[$reportId] ?? 0] ?? [];
						$mapping['dimension'] = $this->remapFilterDimension($mapping['dimension'], $dimensions);
					}
					unset($mapping);
				}
				unset($filter);
			}

			$newId = $this->insertAndReturnId('analytics_panorama', [
				'user_id' => $uid,
				'name' => $row['name'] ?? '',
				'type' => isset($row['type']) ? (int)$row['type'] : 0,
				'parent' => 0,
				'pages' => $this->remapPanoramaPages($pages, $reportMap),
				'filters' => is_array($filters) ? json_encode($filters, JSON_THROW_ON_ERROR) : null,
			]);
			$idMap[$oldId] = $newId;
		}

		foreach ($rows as $row) {
			if (!isset($row['id']) || !isset($idMap[(int)$row['id']])) {
				continue;
			}

			$newId = $idMap[(int)$row['id']];
			$oldParent = isset($row['parent']) ? (int)$row['parent'] : 0;
			$newParent = $oldParent === 0 ? 0 : ($idMap[$oldParent] ?? 0);
			$this->updateById('analytics_panorama', $newId, ['parent' => $newParent]);
		}
	}

	/**
	 * @param array<int,int> $reportMap
	 */
	private function remapPanoramaPages(array $pages, array $reportMap): string {
		foreach ($pages as &$page) {
			if (!isset($page['reports']) || !is_array($page['reports'])) {
				continue;
			}

			foreach ($page['reports'] as &$reportElement) {
				if (
					!is_array($reportElement) ||
					!isset($reportElement['type']) ||
					(int)$reportElement['type'] !== 0 ||
					!isset($reportElement['value'])
				) {
					continue;
				}

				$oldReportId = (int)$reportElement['value'];
				if (isset($reportMap[$oldReportId])) {
					$reportElement['value'] = $reportMap[$oldReportId];
				}
			}
			unset($reportElement);
		}
		unset($page);

		$encoded = json_encode($pages);
		return is_string($encoded) ? $encoded : '[]';
	}

	/** @param array<string,string> $dimensionMap */
	private function remapFilterDimension(string $dimension, array $dimensionMap): string {
		if (!preg_match('/^c_[1-9][0-9]*$/D', $dimension)) {
			return $dimension;
		}
		return $dimensionMap[$dimension] ?? throw new \InvalidArgumentException('Unknown filter dimension ' . $dimension);
	}

	/** @param array<string,string> $columnMap */
	private function remapReferenceValue(mixed $value, array $columnMap): mixed {
		return is_string($value) && isset($columnMap[$value]) ? $columnMap[$value] : $value;
	}

	/** @param array<string,string> $columnMap */
	private function remapReferenceJson(mixed $value, array $columnMap): mixed {
		if (!is_string($value) || $value === '' || $columnMap === []) {
			return $value;
		}
		return strtr($value, $columnMap);
	}

	/**
	 * @param array<string,mixed> $values
	 * @throws Exception
	 */
	private function updateById(string $table, int $id, array $values): void {
		if ($values === []) {
			return;
		}

		$sql = $this->db->getQueryBuilder();
		$sql->update($table);

		foreach ($values as $column => $value) {
			$sql->set($column, $sql->createNamedParameter($value));
		}

		$sql->where($sql->expr()->eq('id', $sql->createNamedParameter($id)));
		$sql->executeStatement();
	}

	/**
	 * @param array<string,mixed> $values
	 * @throws Exception
	 */
	private function insertAndReturnId(string $table, array $values): int {
		$sql = $this->db->getQueryBuilder();
		$sql->insert($table);

		$preparedValues = [];
		foreach ($values as $column => $value) {
			$preparedValues[$column] = $sql->createNamedParameter($value);
		}
		$sql->values($preparedValues);
		$sql->executeStatement();

		return (int)$sql->getLastInsertId();
	}
}

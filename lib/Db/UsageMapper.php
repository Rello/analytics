<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Db;

use OCP\IDBConnection;

/** Instance-wide metadata for the admin settings only. */
class UsageMapper {
	public function __construct(private IDBConnection $db) {
	}

	public function panoramaCount(): int {
		return $this->countItems(PanoramaMapper::TABLE_NAME);
	}

	public function datasetCount(): int {
		return $this->countItems(DatasetMapper::TABLE_NAME);
	}

	private function countItems(string $table): int {
		$q = $this->db->getQueryBuilder();
		$q->selectAlias($q->func()->count('*'), 'total')->from($table)
			->where($q->expr()->neq('type', $q->createNamedParameter(0)));
		return (int)$q->executeQuery()->fetchOne();
	}

	/** @return array<int,int> Report counts by source, excluding folders. */
	public function reportsBySource(): array {
		$q = $this->db->getQueryBuilder();
		$q->select('type')->selectAlias($q->func()->count('*'), 'total')
			->from(ReportMapper::TABLE_NAME)
			->where($q->expr()->neq('type', $q->createNamedParameter(0)))
			->groupBy('type');
		return array_map('intval', array_column($q->executeQuery()->fetchAll(), 'total', 'type'));
	}

	/** Source zero is a deletion job, not an import. */
	public function importsBySource(): array {
		$q = $this->db->getQueryBuilder();
		$q->select('datasource', 'schedule')->selectAlias($q->func()->count('*'), 'total')
			->from(DataloadMapper::TABLE_NAME)
			->where($q->expr()->neq('datasource', $q->createNamedParameter(0)))
			->groupBy('datasource', 'schedule');
		$imports = [];
		foreach ($q->executeQuery()->fetchAll() as $row) {
			$id = (int)$row['datasource'];
			$imports[$id] ??= ['imports' => 0, 'scheduled' => 0];
			$imports[$id]['imports'] += (int)$row['total'];
			if (in_array($row['schedule'], ['h', 'd', 'b', 'e'], true)) {
				$imports[$id]['scheduled'] += (int)$row['total'];
			}
		}
		return $imports;
	}

	/** @return array{datasets: list<array<string,mixed>>, unmatchedRecords: int} */
	public function datasets(int $storedReportType): array {
		// Count reports separately so each record is counted once even with many linked reports.
		$q = $this->db->getQueryBuilder();
		$q->select('dataset')->selectAlias($q->func()->count('*'), 'total')
			->from(ReportMapper::TABLE_NAME)
			->where($q->expr()->eq('type', $q->createNamedParameter($storedReportType)))
			->groupBy('dataset');
		$reports = array_column($q->executeQuery()->fetchAll(), 'total', 'dataset');

		$q = $this->db->getQueryBuilder();
		$q->select('id', 'name', 'user_id')->from(DatasetMapper::TABLE_NAME)
			->where($q->expr()->neq('type', $q->createNamedParameter(0)));
		$datasets = [];
		foreach ($q->executeQuery()->fetchAll() as $row) {
			$id = (int)$row['id'];
			$datasets[$id] = [
				'id' => $id,
				'name' => $row['name'],
				'owner' => $row['user_id'],
				'records' => 0,
				'reports' => (int)($reports[$id] ?? 0),
				'updated' => null,
			];
		}

		// Start at the record tables so unmatched rows form one NULL group per storage mode.
		$unmatchedRecords = 0;
		foreach ([false, true] as $flexible) {
			$q = $this->db->getQueryBuilder();
			$match = [
				$q->expr()->eq($flexible ? 'r.dataset_id' : 'r.dataset', 'd.id'),
				$q->expr()->neq('d.type', $q->createNamedParameter(0)),
				$q->expr()->eq('d.storage_mode', $q->createNamedParameter($flexible ? 'flexible_shared' : 'legacy')),
			];
			if (!$flexible) {
				$match[] = $q->expr()->eq('r.user_id', 'd.user_id');
			}
			$q->select('d.id')
				->selectAlias($q->func()->count('*'), 'records')
				->selectAlias($q->func()->max($flexible ? 'r.updated_at' : 'r.timestamp'), 'latest')
				->from($flexible ? FlexibleStorageMapper::RECORD_TABLE : StorageMapper::TABLE_NAME, 'r')
				->leftJoin('r', DatasetMapper::TABLE_NAME, 'd', $q->expr()->andX(...$match))
				->groupBy('d.id');
			foreach ($q->executeQuery()->fetchAll() as $row) {
				if ($row['id'] === null) {
					$unmatchedRecords += (int)$row['records'];
					continue;
				}
				$id = (int)$row['id'];
				if (!isset($datasets[$id])) {
					// Created after the dataset list was read.
					continue;
				}
				$latest = $row['latest'];
				$datasets[$id]['records'] = (int)$row['records'];
				$datasets[$id]['updated'] = $latest ? ($flexible ? strtotime($latest . ' UTC') : (int)$latest) : null;
			}
		}
		usort($datasets, static fn ($a, $b) => $b['records'] <=> $a['records'] ?: $a['id'] <=> $b['id']);
		return ['datasets' => $datasets, 'unmatchedRecords' => $unmatchedRecords];
	}
}

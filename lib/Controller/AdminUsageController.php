<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Controller;

use OCA\Analytics\Db\UsageMapper;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

class AdminUsageController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private UsageMapper $usage,
		private DatasourceController $datasources,
		private IUserManager $users,
		private LoggerInterface $logger,
	) {
		parent::__construct($appName, $request);
	}

	public function index(): DataResponse {
		$reports = $this->usage->reportsBySource();
		$total = array_sum($reports);
		$stored = $reports[DatasourceController::DATASET_TYPE_INTERNAL_DB] ?? 0;
		unset($reports[DatasourceController::DATASET_TYPE_INTERNAL_DB]);
		$imports = $this->usage->importsBySource();

		try {
			$inventory = $this->datasources->inventory();
		} catch (\Throwable $e) {
			$this->logger->warning('Could not resolve Analytics data source names', ['exception' => $e]);
			$inventory = [];
		}
		$sources = [];
		foreach (array_keys($reports + $imports) as $id) {
			$sources[] = [
				'id' => $id,
				'name' => $inventory[$id]['name'] ?? null,
				'icon' => $inventory[$id]['icon'] ?? null,
				'live' => $reports[$id] ?? 0,
				'imports' => $imports[$id]['imports'] ?? 0,
				'scheduled' => $imports[$id]['scheduled'] ?? 0,
			];
		}
		return new DataResponse([
			'reports' => $total,
			'storedReports' => $stored,
			'panoramas' => $this->usage->panoramaCount(),
			'datasets' => $this->usage->datasetCount(),
			'sources' => $sources,
		]);
	}

	public function datasets(): DataResponse {
		$data = $this->usage->datasets(DatasourceController::DATASET_TYPE_INTERNAL_DB);
		$owners = [];
		foreach ($data['datasets'] as $index => $dataset) {
			$uid = $dataset['owner'];
			$owners[$uid] ??= $this->ownerStatus($uid);
			$data['datasets'][$index]['ownerStatus'] = $owners[$uid];
		}
		return new DataResponse($data);
	}

	private function ownerStatus(string $uid): string {
		try {
			return $this->users->userExists($uid) ? 'found' : 'missing';
		} catch (\Exception $e) {
			$this->logger->warning('Could not check the owner of an Analytics dataset', ['exception' => $e]);
			return 'unknown';
		}
	}
}

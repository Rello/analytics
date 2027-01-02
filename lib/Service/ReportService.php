<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Service;

use OCA\Analytics\Activity\ActivityManager;
use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Db\DataloadMapper;
use OCA\Analytics\Db\ReportMapper;
use OCA\Analytics\Db\StorageMapper;
use OCA\Analytics\Db\ThresholdMapper;
use OCA\Analytics\Storage\ClassicDecimal;
use OCP\AppFramework\Http\DataDownloadResponse;
use OCP\DB\Exception;
use OCP\Files\IRootFolder;
use OCP\ITagManager;
use OCP\IConfig;
use OCP\PreConditionNotMetException;
use Psr\Log\LoggerInterface;
use OCP\IL10N;

class ReportService {
	/** @var IConfig */
	protected $config;
	private $userId;
	private $logger;
	private $tagManager;
	private $ShareService;
	private $DatasetService;
	private $StorageMapper;
	private $ReportMapper;
	private $ThresholdMapper;
	private $DataloadMapper;
	private $ActivityManager;
	private $rootFolder;
	private $VariableService;
	private $l10n;
	private FlexibleStorageService $FlexibleStorageService;

	const REPORT_TYPE_GROUP = 0;
	public const OPTION_FIELDS = ['chartoptions', 'dataoptions', 'filteroptions', 'tableoptions'];

	public function __construct(
		$userId,
		IL10N $l10n,
		LoggerInterface $logger,
		ITagManager $tagManager,
		ShareService $ShareService,
		DatasetService $DatasetService,
		StorageMapper $StorageMapper,
		ReportMapper $ReportMapper,
		ThresholdMapper $ThresholdMapper,
		DataloadMapper $DataloadMapper,
		ActivityManager $ActivityManager,
		IRootFolder $rootFolder,
		IConfig $config,
		VariableService $VariableService,
		FlexibleStorageService $FlexibleStorageService,
		private DatasourceController $datasourceController,
	) {
		$this->userId = $userId;
		$this->logger = $logger;
		$this->tagManager = $tagManager;
		$this->ShareService = $ShareService;
		$this->DatasetService = $DatasetService;
		$this->ThresholdMapper = $ThresholdMapper;
		$this->StorageMapper = $StorageMapper;
		$this->ReportMapper = $ReportMapper;
		$this->DataloadMapper = $DataloadMapper;
		$this->ActivityManager = $ActivityManager;
		$this->rootFolder = $rootFolder;
		$this->VariableService = $VariableService;
		$this->config = $config;
		$this->l10n = $l10n;
		$this->FlexibleStorageService = $FlexibleStorageService;
	}

	/**
	 * get all reports
	 *
	 * @return array
	 * @throws PreConditionNotMetException
	 */
	public function index(): array {
		$ownReports = $this->ReportMapper->index();
		$sharedReports = $this->ShareService->getSharedItems(ShareService::SHARE_ITEM_TYPE_REPORT);
		$keysToKeep = array(
			'id',
			'name',
			'dataset',
			'favorite',
			'parent',
			'type',
			'item_type',
			'isShare',
			'shareId',
			'version'
		);

		// get shared reports and remove duplicates
		$existingIds = array_flip(array_column($ownReports, 'id'));
		foreach ($sharedReports as $sharedReport) {
			if (!isset($existingIds[$sharedReport['id']])) {
				// just keep the necessary fields
				$ownReports[] = $sharedReport;
				$existingIds[$sharedReport['id']] = true;
			}
		}
		if (count($ownReports) === 0) return $ownReports;

		$favorites = $this->tagManager->load('analytics')->getFavorites();
		foreach ($ownReports as &$ownReport) {
			$hasTag = 0;
			if (is_array($favorites) and in_array($ownReport['id'], $favorites)) {
				$hasTag = 1;
			}
			$ownReport['favorite'] = $hasTag;
			$ownReport['item_type'] = ShareService::SHARE_ITEM_TYPE_REPORT;
			$ownReport = $this->VariableService->replaceTextVariables($ownReport);
		}

		// Final column filter
		foreach ($ownReports as &$ownReport) {
			$ownReport = array_intersect_key($ownReport, array_flip($keysToKeep));
		}

		return $ownReports;
	}

	/**
	 * get own report details
	 *
	 * @param int $reportId
	 * @return array
	 * @throws Exception
	 */
	public function read(int $reportId, $replace = true) {
		$ownReport = $this->ReportMapper->readOwn($reportId);
		if (!empty($ownReport)) {
			if ((int)$ownReport['type'] === DatasourceController::DATASET_TYPE_INTERNAL_DB) {
				if ((int)$ownReport['dataset'] <= 0
					|| empty($this->DatasetService->readOwn((int)$ownReport['dataset']))) {
					return [];
				}
			} else if ((int)$ownReport['dataset'] !== 0) {
				return [];
			}
		}
		if (!empty($ownReport)) {
			$ownReport['permissions'] = \OCP\Constants::PERMISSION_UPDATE;
			if ($replace) $ownReport = $this->VariableService->replaceTextVariables($ownReport);

				if ($ownReport['type'] === DatasourceController::DATASET_TYPE_INTERNAL_DB && $ownReport['dataset'] !== 0) {
					$dataset = $this->DatasetService->readOwn($ownReport['dataset']);
					$ownReport['storageMode'] = $dataset['storageMode'] ?? 'legacy';
					$ownReport['schemaVersion'] = (int)($dataset['schemaVersion'] ?? 0);
					if ($ownReport['storageMode'] === 'flexible_shared') {
						$ownReport['columns'] = $dataset['columns'] ?? [];
					} else {
						$ownReport['dimension1'] = $dataset['dimension1'];
						$ownReport['dimension2'] = $dataset['dimension2'];
						$ownReport['value'] = $dataset['value'];
					}
			}

		}
		return $ownReport;
	}

	/** Return only an owned report with an owned internal dataset. */
	public function readOwnDatasetReport(int $reportId): array {
		$report = $this->ReportMapper->readOwn($reportId);
		if (empty($report) || (int)$report['type'] !== DatasourceController::DATASET_TYPE_INTERNAL_DB
			|| (int)$report['dataset'] <= 0
			|| empty($this->DatasetService->readOwn((int)$report['dataset']))) {
			return [];
		}
		return $report;
	}

	/**
	 * check if own report
	 *
	 * @param int $reportId
	 * @return bool
	 */
	public function isOwn(int $reportId) {
		$ownReport = $this->ReportMapper->readOwn($reportId);
		if (!empty($ownReport)) {
			return true;
		} else {
			return false;
		}
	}

	/**
	 * create new blank report
	 *
	 * @return int
	 * @throws Exception
	 */
	public function create(
		$name,
		$subheader,
		$parent,
		$type,
		int $dataset,
		$link,
		$visualization,
		$chart,
		$dimension1,
		$dimension2,
		$value,
		$addReport = null,
		array $options = []
	): int {
		foreach ($options as $field => $option) {
			if (!in_array($field, self::OPTION_FIELDS, true)
				|| ($option !== null && $option !== '' && (!is_string($option) || !is_array(json_decode($option, true))))) {
				throw new \InvalidArgumentException($this->l10n->t('Invalid report options'));
			}
		}
		if ($type === DatasourceController::DATASET_TYPE_GROUP) {
			$parent = 0;
		}
		if (!$this->isValidParent((int)$parent)) {
			return 0;
		}
		if ($dataset < 0 || ($type !== DatasourceController::DATASET_TYPE_INTERNAL_DB && $dataset !== 0)) {
			return 0;
		}
		$link = $this->datasourceController->encodeOptionsForStorage((int)$type, $link);
		if ($type === DatasourceController::DATASET_TYPE_INTERNAL_DB && $dataset === 0) { // New dataset
			$dataset = $this->DatasetService->create($name, $dimension1, $dimension2, $value);
		} else if ($type === DatasourceController::DATASET_TYPE_INTERNAL_DB && $dataset !== 0) {
			$ownDataset = $this->DatasetService->readOwn($dataset);
			if (empty($ownDataset) || (int)($ownDataset['type'] ?? DatasourceController::DATASET_TYPE_INTERNAL_DB) === DatasourceController::DATASET_TYPE_GROUP) {
				return 0;
			}
		}
		$reportId = $this->ReportMapper->create($name, $subheader, $parent, $type, $dataset, $link, $visualization, $chart, $dimension1, $dimension2, $value, $options);
		$this->ActivityManager->triggerEvent($reportId, ActivityManager::OBJECT_REPORT, ActivityManager::SUBJECT_REPORT_ADD);

		if ($addReport !== null && $addReport !== '') {
			$this->updateGroup($addReport, $reportId);
		}
		return $reportId;
	}

	/**
	 * copy an existing report with the current navigation status
	 *
	 * @NoAdminRequired
	 * @param int $reportId
	 * @param $chartoptions
	 * @param $dataoptions
	 * @param $filteroptions
	 * @return int
	 * @throws Exception
	 */
	public function createCopy(int $reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, ?string $chart = null) {

		$template = $this->ReportMapper->readOwn($reportId);
		if (!$template) {
			return 0;
		}
		$this->datasourceController->assertAvailable((int)$template['type']);
		$newId = $this->ReportMapper->create(// TRANSLATORS Noun
			$template['name'] . ' - ' . $this->l10n->t('copy'), $template['subheader'], $template['parent'], $template['type'], $template['dataset'], $template['link'], $template['visualization'], $template['chart'], $template['dimension1'], $template['dimension2'], $template['value']);
		$this->ReportMapper->updateOptions($newId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, $chart);

		// Copy thresholds from original report to the new copy
		$sourceThresholds = $this->ThresholdMapper->getThresholdsByReport($reportId);
		foreach ($sourceThresholds as $threshold) {
			$this->ThresholdMapper->create($newId, $threshold['dimension'], $threshold['value'], // This is 'target' aliased as 'value' in the query
				$threshold['option'], $threshold['severity'], $threshold['coloring'], $threshold['source_column_ref'] ?? null);
		}

		return $newId;
	}

	/**
	 * create new report
	 *
	 * @param string $file
	 * @return int
	 */
	/**
	 * Create a report based on a data file.
	 *
	 * @param int|string $file Path to the file or the numeric file ID
	 *
	 * @return int ID of the newly created report
	 */
	public function createFromDataFile($file = '') {
		$reportId = 0;

		if ($file !== '') {
			$type = DatasourceController::DATASET_TYPE_LOCAL_CSV;
			$this->datasourceController->assertAvailable($type);
			$this->ActivityManager->triggerEvent(0, ActivityManager::OBJECT_REPORT, ActivityManager::SUBJECT_REPORT_ADD);
			if (is_numeric($file)) {
				$userFolder = $this->rootFolder->getUserFolder($this->userId);
				$nodes = $userFolder->getById((int)$file);
				if (isset($nodes[0])) {
					$file = $userFolder->getRelativePath($nodes[0]->getPath());
				}
			}

			$name = explode('.', end(explode('/', $file)))[0];
			$subheader = $file;
			$parent = 0;
			$dataset = 0;
			$link = $file;
			$visualization = 'table';
			$chart = 'line';
			$reportId = $this->ReportMapper->create($name, $subheader, $parent, $type, $dataset, $link, $visualization, $chart, '', '', '');
		}
		return $reportId;
	}

	/**
	 * update report details
	 *
	 * @param int $reportId
	 * @param $name
	 * @param $subheader
	 * @param int $parent
	 * @param $options
	 * @param $visualization
	 * @param $chart
	 * @param $chartoptions
	 * @param $dataoptions
	 * @param $dimension1
	 * @param $dimension2
	 * @param $value
	 * @return bool
	 * @throws Exception
	 */
	public function update(
		int $reportId,
			$name,
			$subheader,
		int $parent,
			$options,
			$visualization,
			$chart,
			$chartoptions,
			$dataoptions,
			$dimension1 = null,
			$dimension2 = null,
			$value = null
	) {
		$report = $this->ReportMapper->readOwn($reportId);
		if (empty($report) || !$this->isValidParent($parent, $reportId)) {
			return false;
		}
		$options = $this->datasourceController->encodeOptionsForStorage((int)$report['type'], $options);

		return $this->ReportMapper->update($reportId, $name, $subheader, $parent, $options, $visualization, $chart, $chartoptions, $dataoptions, $dimension1, $dimension2, $value);
	}

	/**
	 * Delete Dataset and all depending objects
	 *
	 * @param int $reportId
	 * @return string
	 * @throws Exception
	 */
	public function delete(int $reportId) {
		$metadata = $this->ReportMapper->readOwn($reportId);
		$this->ActivityManager->triggerEvent($reportId, ActivityManager::OBJECT_REPORT, ActivityManager::SUBJECT_REPORT_DELETE);
		$this->ShareService->deleteSharesByItem(ShareService::SHARE_ITEM_TYPE_REPORT, $reportId);
		$this->ThresholdMapper->deleteThresholdByReport($reportId);
		$this->setFavorite($reportId, 'false');
		$this->ReportMapper->delete($reportId);

		$report = $this->reportsForDataset((int)$metadata['dataset']);
		if (empty($report) && (int)$metadata['type'] === DatasourceController::DATASET_TYPE_INTERNAL_DB) {
			return $metadata['dataset'];
		} else {
			return 'true';
		}
	}

	/**
	 * get dataset by user
	 *
	 * @param string $userId
	 * @return array|bool
	 * @throws Exception
	 */
	public function deleteByUser(string $userId) {
		// Nextcloud clears the deleted user's tags. The current session may belong to an admin or be absent.
		$reports = $this->ReportMapper->indexByUser($userId);
		foreach ($reports as $report) {
			$this->ShareService->deleteSharesByItem(ShareService::SHARE_ITEM_TYPE_REPORT, $report['id']);
			$this->ThresholdMapper->deleteThresholdByReport($report['id']);
			$this->ReportMapper->delete($report['id']);
		}
		return true;
	}

	/**
	 * get own reports which are marked as favorites
	 *
	 * @return array|bool
	 * @throws Exception
	 */
	public function getOwnFavoriteReports() {
		$ownReports = $this->ReportMapper->index();
		$sharedReports = $this->ShareService->getSharedItems(ShareService::SHARE_ITEM_TYPE_REPORT);
		$favorites = $this->tagManager->load('analytics')->getFavorites();

		// remove the favorite if the report is not existing anymore
		foreach ($favorites as $favorite) {
			if (!in_array($favorite, array_column($ownReports, 'id')) && !in_array($favorite, array_column($sharedReports, 'id'))) {
				unset($favorites[$favorite]);
				$this->removeFavoriteTag('analytics', $favorite);
			}
		}

		return $favorites;
	}

	/**
	 * set/remove the favorite flag for a report
	 *
	 * @param int $reportId
	 * @param string $favorite
	 * @return bool
	 */
	public function setFavorite(int $reportId, string $favorite) {
		$return = true;
		if ($favorite === 'true') {
			$return = $this->addFavoriteTag('analytics', $reportId);
		} else {
			$favorites = $this->tagManager->load('analytics')->getFavorites();
			if (is_array($favorites) and in_array($reportId, $favorites)) {
				$return = $this->removeFavoriteTag('analytics', $reportId);
			}
		}
		return $return;
	}

	private function addFavoriteTag(string $scope, int $objectId): bool {
		try {
			return $this->tagManager->load($scope)->addToFavorites($objectId);
		} catch (\Throwable $exception) {
			// Nextcloud writes the favorite relation before its special favorite-tag
			// follow-up tries to resolve the object id as a file node. Analytics uses
			// app-local ids here, so that lookup can throw even though the favorite
			// relation was already stored successfully.
			return true;
		}
	}

	private function removeFavoriteTag(string $scope, int $objectId): bool {
		try {
			return $this->tagManager->load($scope)->removeFromFavorites($objectId);
		} catch (\Throwable $exception) {
			// Nextcloud removes the stored favorite relation before its special
			// favorite-tag cleanup tries to resolve the object id as a file node.
			// Analytics ids are not file node ids, so the follow-up can throw after
			// the unfavorite already succeeded from the app's point of view.
			return true;
		}
	}

	/**
	 * Import Report from File
	 *
	 * @param string|null $path
	 * @param string|null $raw
	 * @return int
	 * @throws \OCP\Files\NotFoundException
	 * @throws \OCP\Files\NotPermittedException
	 * @throws Exception
	 */
	public function import(?string $path = null, ?string $raw = null) {
		if ($path !== '' and $path !== null) {
			$file = $this->rootFolder->getUserFolder($this->userId)->get($path);
			$data = $file->getContent();
		} else if ($raw !== null) {
			$data = $raw;
		} else {
			return 0;
		}
		$data = json_decode($data, true);
		if (!is_array($data) || !is_array($data['report'] ?? null)) {
			return 0;
		}

		// Validate every attached load before the import creates a dataset or report.
		$dataloads = $data['dataload'] ?? [];
		if (!is_array($dataloads)) {
			throw new \InvalidArgumentException($this->l10n->t('Invalid data source options'));
		}
		foreach ($dataloads as $key => $dataload) {
			$datasource = $dataload['datasource'] ?? null;
			if (!is_int($datasource) && !(is_string($datasource) && ctype_digit($datasource))) {
				throw new \InvalidArgumentException($this->l10n->t('Invalid data source options'));
			}
			$dataloads[$key]['option'] = $this->datasourceController->encodeOptionsForStorage(
				(int)$datasource, $dataload['option'] ?? null, fromExport: true
			);
		}

		$report = $data['report'];
		$exportedDataset = is_array($data['dataset'] ?? null) ? $data['dataset'] : [];
		$columnMap = [];
		$descriptor = null;
		isset($report['name']) ? $name = $report['name'] : $name = '';
		isset($report['subheader']) ? $subheader = $report['subheader'] : $subheader = '';
		$parent = 0;
		$dataset = 0;
		isset($report['type']) ? $type = (int)$report['type'] : $type = null;
		isset($report['link']) ? $link = $report['link'] : $link = null;
		isset($report['visualization']) ? $visualization = $report['visualization'] : $visualization = null;
		isset($report['chart']) ? $chart = $report['chart'] : $chart = null;
		isset($report['chartoptions']) ? $chartoptions = $report['chartoptions'] : $chartoptions = null;
		isset($report['dataoptions']) ? $dataoptions = $report['dataoptions'] : $dataoptions = null;
		isset($report['filteroptions']) ? $filteroptions = $report['filteroptions'] : $filteroptions = null;
		isset($report['tableoptions']) ? $tableoptions = $report['tableoptions'] : $tableoptions = null;
		isset($report['dimension1']) ? $dimension1 = $report['dimension1'] : $dimension1 = null;
		isset($report['dimension2']) ? $dimension2 = $report['dimension2'] : $dimension2 = null;
		isset($report['value']) ? $value = $report['value'] : $value = null;
		$isFlexible = $type === DatasourceController::DATASET_TYPE_INTERNAL_DB && (
			($exportedDataset['storageMode'] ?? $exportedDataset['storage_mode'] ?? 'legacy') === 'flexible_shared'
			|| isset($data['flexible'])
		);

		if (!$isFlexible) {
			foreach (($data['data'] ?? []) as $index => $row) {
				if (isset($row[2])) {
					$valueForStorage = ClassicDecimal::normalize($row[2]);
					if ($valueForStorage === false) {
						throw new \InvalidArgumentException($this->l10n->t('Last field must be a valid number'));
					}
					$data['data'][$index][2] = $valueForStorage;
				}
			}
		}

		if ($type === DatasourceController::DATASET_TYPE_INTERNAL_DB) { // New dataset
			if ($isFlexible) {
				$exportedColumns = $exportedDataset['columns'] ?? ($data['flexible']['columns'] ?? []);
				$definitions = array_map(static fn (array $column): array => [
					'name' => $column['name'],
					'type' => $column['type'],
					'role' => $column['role'],
					'nullable' => $column['nullable'],
					'defaultAggregation' => $column['defaultAggregation'] ?? null,
				], $exportedColumns);
				$descriptor = $this->DatasetService->createFlexible($name, $definitions);
				$dataset = (int)$descriptor['id'];
				foreach ($exportedColumns as $index => $oldColumn) {
					if (isset($oldColumn['ref'], $descriptor['columns'][$index]['ref'])) {
						$columnMap[$oldColumn['ref']] = $descriptor['columns'][$index]['ref'];
					}
				}
				$dimension1 = $this->remapFlexibleValue($dimension1, $columnMap);
				$dimension2 = $this->remapFlexibleValue($dimension2, $columnMap);
				$value = $this->remapFlexibleValue($value, $columnMap);
				$chartoptions = $this->remapFlexibleJson($chartoptions, $columnMap);
				$dataoptions = $this->remapFlexibleJson($dataoptions, $columnMap);
				$filteroptions = $this->remapFlexibleJson($filteroptions, $columnMap);
				$tableoptions = $this->remapFlexibleJson($tableoptions, $columnMap);
			} else {
				$dataset = $this->DatasetService->create($name, $dimension1, $dimension2, $value);
			}
		}
		$reportId = $this->create($name, $subheader, $parent, $type, $dataset, $link, $visualization, $chart, $dimension1, $dimension2, $value);
		$this->updateOptions($reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions);
		$report = $this->ReportMapper->readOwn($reportId);
		$datasetId = $report['dataset'];

		$this->DataloadMapper->beginTransaction();

		foreach ($dataloads as $dataload) {
			isset($dataload['name']) ? $name = $dataload['name'] : $name = null;
			$schedule = null;

			$dataloadId = $this->DataloadMapper->create($datasetId, (int)$dataload['datasource']);
			$storageMapping = $this->remapFlexibleJson($dataload['storage_mapping'] ?? null, $columnMap);
			$this->DataloadMapper->update($dataloadId, $name, $dataload['option'], $schedule, $storageMapping);
		}

		foreach (($data['threshold'] ?? []) as $threshold) {
			isset($threshold['dimension']) ? $dimension = $threshold['dimension'] : $dimension = null;
			isset($threshold['value']) ? $value = $threshold['value'] : $value = null;
			isset($threshold['option']) ? $option = $threshold['option'] : $option = null;
			isset($threshold['severity']) ? $severity = $threshold['severity'] : $severity = null;
			isset($threshold['coloring']) ? $coloring = $threshold['coloring'] : $coloring = 'row';
			$sourceColumnRef = $this->remapFlexibleValue($threshold['source_column_ref'] ?? null, $columnMap);
			$this->ThresholdMapper->create($reportId, $dimension, $value, $option, $severity, $coloring, $sourceColumnRef);
		}

		if ($isFlexible) {
			$this->DataloadMapper->commit();
			$records = [];
			foreach (($data['flexible']['records'] ?? []) as $record) {
					$values = [];
					foreach (($record['values'] ?? []) as $reference => $recordValue) {
						if (isset($columnMap[$reference])) {
							$values[$columnMap[$reference]] = $recordValue;
						}
					}
					$records[] = ['values' => $values];
				}
			if ($records !== []) {
				$this->FlexibleStorageService->upsertRecords((int)$datasetId, (int)$descriptor['schemaVersion'], $records);
			}
		} else {
			foreach (($data['data'] ?? []) as $dData) {
				isset($dData[0]) ? $dimension1 = $dData[0] : $dimension1 = null;
				isset($dData[1]) ? $dimension2 = $dData[1] : $dimension2 = null;
				isset($dData[2]) ? $value = $dData[2] : $value = null;
				$this->StorageMapper->create($datasetId, $dimension1, $dimension2, $value);
			}
			$this->DataloadMapper->commit();
		}

		if (isset($data['favorite'])) {
			try {
				$this->setFavorite($reportId, $data['favorite']);
			} catch (\Throwable $e) {
				$this->logger->warning('Imported report without favorite flag because marking it as favorite failed', [
					'reportId' => $reportId,
					'userId' => $this->userId,
					'exception' => $e,
				]);
			}
		}

		return $reportId;
	}

	/** @param array<string,string> $columnMap */
	private function remapFlexibleValue(mixed $value, array $columnMap): mixed {
		return is_string($value) && isset($columnMap[$value]) ? $columnMap[$value] : $value;
	}

	/** @param array<string,string> $columnMap */
	private function remapFlexibleJson(mixed $value, array $columnMap): mixed {
		if (!is_string($value) || $columnMap === []) {
			return $value;
		}
		return strtr($value, $columnMap);
	}

	/**
	 * Export Report
	 *
	 * @param int $reportId
	 * @return DataDownloadResponse
	 */
	public function export(int $reportId) {
		$result = array();
		$result['report'] = $this->ReportMapper->readOwn($reportId);
		if (empty($result['report']) || ((int)$result['report']['dataset'] !== 0
			&& empty($this->readOwnDatasetReport($reportId)))) {
			throw new Exception('Report dataset is not accessible');
		}
		$datasetId = $result['report']['dataset'];
		$result['dataload'] = $this->DataloadMapper->read($datasetId);
		$result['threshold'] = $this->ThresholdMapper->getThresholdsByReport($reportId);
		$result['favorite'] = '';

			if ($result['report']['type'] === DatasourceController::DATASET_TYPE_INTERNAL_DB) {
				$dataset = $this->DatasetService->read($datasetId);
				if (is_array($dataset) && ($dataset['storageMode'] ?? 'legacy') === 'flexible_shared') {
					$result['dataset'] = $dataset;
					$result['flexible'] = $this->FlexibleStorageService->exportDataset((int)$datasetId);
				} else {
					$result['data'] = $this->StorageMapper->read($datasetId);
				}
			}

		unset($result['report']['id'], $result['report']['user_id'], $result['report']['user_id'], $result['report']['parent'], $result['report']['dataset']);
		$data = json_encode($result);
		return new DataDownloadResponse($data, $result['report']['name'] . '.export.txt', 'text/plain; charset=utf-8');
	}

	/**
	 * Update report options
	 *
	 * @param int $reportId
	 * @param $chartoptions
	 * @param $dataoptions
	 * @param $filteroptions
	 * @param $tableoptions
	 * @return bool
	 * @throws Exception
	 */
	public function updateOptions(int $reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, ?string $chart = null, ?string $visualization = null) {
		return $this->ReportMapper->updateOptions($reportId, $chartoptions, $dataoptions, $filteroptions, $tableoptions, $chart, $visualization);
	}

	/**
	 * get report refresh options
	 *
	 * @NoAdminRequired
	 * @param int $reportId
	 * @param $refresh
	 * @return bool
	 */
	public function updateRefresh(int $reportId, $refresh) {
		return $this->ReportMapper->updateRefresh($reportId, $refresh);
	}

	/**
	 * update report group assignment (from drag & drop)
	 *
	 * @NoAdminRequired
	 * @param int $reportId
	 * @param $groupId
	 * @return bool
	 */
	public function updateGroup(int $reportId, $groupId) {
		$groupId = (int)$groupId;
		if (!$this->isOwn($reportId) || !$this->isValidParent($groupId, $reportId)) {
			return false;
		}
		return $this->ReportMapper->updateGroup($reportId, $groupId);
	}

	private function isValidParent(int $parentId, ?int $itemId = null): bool {
		if ($parentId === 0) {
			return true;
		}
		if ($itemId !== null && $parentId === $itemId) {
			return false;
		}

		$visited = [];
		$currentId = $parentId;
		while ($currentId !== 0) {
			if (isset($visited[$currentId]) || ($itemId !== null && $currentId === $itemId)) {
				return false;
			}
			$visited[$currentId] = true;
			$parent = $this->ReportMapper->readOwn($currentId);
			if (empty($parent) || (int)$parent['type'] !== self::REPORT_TYPE_GROUP) {
				return false;
			}
			$currentId = (int)$parent['parent'];
		}
		return true;
	}

	/**
	 * rename report
	 *
	 * @param int $reportId
	 * @param string $name
	 * @return bool
	 */
	public function rename(int $reportId, string $name) {
		if ($this->isOwn($reportId)) {
			return $this->ReportMapper->updateName($reportId, $name);
		}
		return false;
	}

	/**
	 * search for reports
	 *
	 * @param string $searchString
	 * @return array
	 */
	public function search(string $searchString) {
		return $this->ReportMapper->search($searchString);
	}

	/**
	 * @throws Exception
	 */
	public function reportsForDataset($datasetId) {
		return $this->ReportMapper->reportsForDataset($datasetId);
	}

	/**
	 * increase version for all reports of a dataset
	 * @param int $datasetId
	 * @return bool
	 * @throws Exception
	 */
	public function increaseVersionByDataset(int $datasetId): bool {
		return $this->ReportMapper->increaseVersionByDataset($datasetId);
	}

}

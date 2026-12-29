<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Service;

use OCA\Analytics\Db\StorageMapper;
use OCA\Analytics\Exception\FlexibleStorageException;
use OCA\Analytics\Storage\DatasetStorageResolver;
use OCP\DB\Exception;
use Psr\Log\LoggerInterface;

class StorageService {
	private $logger;
	private $StorageMapper;
	private $ThresholdService;
	private DatasetStorageResolver $DatasetStorageResolver;
	private FlexibleStorageService $FlexibleStorageService;
	private $ReportService;
	private $VariableService;

	public function __construct(
		LoggerInterface  $logger,
		StorageMapper    $StorageMapper,
		DatasetStorageResolver $DatasetStorageResolver,
		FlexibleStorageService $FlexibleStorageService,
		ThresholdService $ThresholdService,
		VariableService  $VariableService,
		ReportService    $ReportService
	) {
		$this->logger = $logger;
		$this->StorageMapper = $StorageMapper;
		$this->DatasetStorageResolver = $DatasetStorageResolver;
		$this->FlexibleStorageService = $FlexibleStorageService;
		$this->ThresholdService = $ThresholdService;
		$this->VariableService = $VariableService;
		$this->ReportService = $ReportService;
	}

	/**
	 * Read data from the storage backend
	 *
	 * @NoAdminRequired
	 * @param $datasetId
	 * @param $reportMetadata
	 * @return array
	 * @throws Exceptionx
	 */
	public function read($datasetId, $reportMetadata) {
		$dimensions = [];
		$header = array();
			$resolved = $this->DatasetStorageResolver->resolve((int)$datasetId);
			$datasetMetadata = $resolved['dataset'];
			if ($resolved['mode'] === DatasetStorageResolver::FLEXIBLE_SHARED) {
				return $this->FlexibleStorageService->queryForReport((int)$datasetId, is_array($reportMetadata) ? $reportMetadata : null);
			}
		if ($reportMetadata && $reportMetadata['filteroptions'] !== null) {
			$options = json_decode($reportMetadata['filteroptions'], true);
		} else {
			$options = null;
		}

		if (!empty($datasetMetadata)) {
			if (is_array($options) && isset($options['transformations'])) {
				return [
					'header' => [$datasetMetadata['dimension1'], $datasetMetadata['dimension2'], $datasetMetadata['value']],
					'columnRefs' => ['dimension1', 'dimension2', 'value'],
					'sourceColumns' => [
						['ref' => 'dimension1', 'name' => $datasetMetadata['dimension1'], 'role' => 'dimension'],
						['ref' => 'dimension2', 'name' => $datasetMetadata['dimension2'], 'role' => 'dimension'],
						['ref' => 'value', 'name' => $datasetMetadata['value'], 'role' => 'measure', 'defaultAggregation' => 'sum'],
					],
					'dimensions' => ['dimension1' => $datasetMetadata['dimension1'], 'dimension2' => $datasetMetadata['dimension2']],
					'keyFigures' => [$datasetMetadata['value']],
					'data' => $this->StorageMapper->readRaw((int)$datasetId, $options),
					'error' => 0,
				];
			}
			// output the dimensions available for filtering of this dataset
			// this needs to map the technical name to its display name in the report
			$dimensions['dimension1'] = $datasetMetadata['dimension1'];
			$dimensions['dimension2'] = $datasetMetadata['dimension2'];
			PanoramaFilterService::validateDimensions($reportMetadata['panoramaMappings'] ?? [], $dimensions);

			// return the header texts of the data being transferred according to the current drill down state selected by user
			// if the dimension is not part of the drill down filter, it is not hidden => to be displayed
			if (!isset($options['drilldown']['dimension1'])) $header[0] = $datasetMetadata['dimension1'];
			if (!isset($options['drilldown']['dimension2'])) $header[1] = $datasetMetadata['dimension2'];
			$header = array_values($header);

			$data = $this->StorageMapper->read($datasetMetadata['id'], $options);
			$data = array_values($data);
			foreach ($data as $key => $value) {
				$data[$key] = array_values($value);
			}
		}

		$keyFigures = [
			$datasetMetadata['value']
		];

		return empty($data) ? [
			'header' => [...$header, ...$keyFigures],
			'sourceColumns' => [
				['ref' => 'dimension1', 'name' => $datasetMetadata['dimension1'], 'role' => 'dimension'],
				['ref' => 'dimension2', 'name' => $datasetMetadata['dimension2'], 'role' => 'dimension'],
				['ref' => 'value', 'name' => $datasetMetadata['value'], 'role' => 'measure', 'defaultAggregation' => 'sum'],
			],
			'dimensions' => $dimensions,
			'keyFigures' => $keyFigures,
			'status' => 'nodata',
			'error' => 0
		] : [
			'header' => [...$header, ...$keyFigures],
			'sourceColumns' => [
				['ref' => 'dimension1', 'name' => $datasetMetadata['dimension1'], 'role' => 'dimension'],
				['ref' => 'dimension2', 'name' => $datasetMetadata['dimension2'], 'role' => 'dimension'],
				['ref' => 'value', 'name' => $datasetMetadata['value'], 'role' => 'measure', 'defaultAggregation' => 'sum'],
			],
			'dimensions' => $dimensions,
			'keyFigures' => $keyFigures,
			'data' => $data,
			'error' => 0
		];
	}

	/**
	 * Update data to the storage backend
	 *
	 * @NoAdminRequired
	 * @param int $datasetId
	 * @param $dimension1
	 * @param $dimension2
	 * @param $value
	 * @param string|null $user_id
	 * @param $bulkInsert
	 * @param $aggregation
	 * @param array|null $deferredThresholds Collect normalized rows for evaluation after a replacement commits.
	 * @return array
	 * @throws Exception
	 */
	public function update(
		int     $datasetId,
				$dimension1,
				$dimension2,
				$value,
		?string $user_id = null,
				$bulkInsert = null,
				$aggregation = null,
		bool    $increaseVersion = true,
		?array  &$deferredThresholds = null
	) {
		$this->requireLegacy($datasetId);
		TODO:
		//dates in both columns
		$dimension2 = $this->convertGermanDateFormat($dimension2);
		//convert date into timestamp
		//$timestamp = $this->convertGermanDateFormat($timestamp);
		$value = $this->floatvalue($value);
		$validate = '';
		$errorMessage = '';
		$insert = $update = $error = $action = 0;

		// replace text variables like %now%
		$dimension1 = $this->VariableService->replaceTextVariablesSingle($dimension1);
		$dimension2 = $this->VariableService->replaceTextVariablesSingle($dimension2);

		// in case a dimension is empty (e.g. manual data input), we properly null it as also null is coming from data loads
		$dimension1 = $dimension1 === '' ? null : $dimension1;
		$dimension2 = $dimension2 === '' ? null : $dimension2;

		if ($value !== false) {
			try {
				$action = $this->StorageMapper->create($datasetId, $dimension1, $dimension2, $value, $user_id, null, $bulkInsert, $aggregation);
			} catch (\Exception $e) {
				$error = 1;
				$errorMessage = 'Storage operation failed; see preceding Analytics log entry';
				$this->logger->error('Analytics data row storage failed for dataset ' . $datasetId . ': ' . $e->getMessage(), [
					'datasetId' => $datasetId,
					'exceptionClass' => $e::class,
					'exceptionCode' => $e->getCode(),
					'exception' => $e,
				]);
			}
			if ($action === 'insert') $insert = 1; elseif ($action === 'update') $update = 1;
			if ($increaseVersion && ($action === 'insert' || $action === 'update')) {
				$this->ReportService->increaseVersionByDataset($datasetId);
			}
		} else {
			$error = 1;
			$errorMessage = 'Last field must be a valid number';
		}

		if ($error === 0 && $deferredThresholds !== null) {
			$deferredThresholds[] = [$dimension1, $dimension2, $value, $insert];
		} elseif ($error === 0) {
			$thresholds = $this->evaluateThresholds($datasetId, [[$dimension1, $dimension2, $value, $insert]]);
			$validate = $thresholds['validate'];
			$error = $thresholds['error'];
			$errorMessage = $thresholds['message'] ?? '';
		}

		$result = [
			'insert' => $insert,
			'update' => $update,
			'error' => $error,
			'validate' => $validate
		];
		if ($errorMessage !== '') {
			$result['message'] = $errorMessage;
			$result['invalidNumber'] = $value === false;
		}
		return $result;
	}

	/**
	 * @param list<array{mixed, mixed, string, int}> $rows
	 * @return array{validate: string, error: int, message?: string}
	 */
	public function evaluateThresholds(int $datasetId, array $rows): array {
		$result = ['validate' => '', 'error' => 0];
		foreach ($rows as [$dimension1, $dimension2, $value, $insert]) {
			try {
				$reports ??= $this->ReportService->reportsForDataset($datasetId);
				foreach ($reports as $report) {
					$match = $this->ThresholdService->validate($report['id'], $dimension1, $dimension2, $value, $insert);
					if ($match !== null) $result['validate'] = $match;
				}
			} catch (\Throwable $e) {
				// The row was saved. Keep its count and continue with the remaining rows.
				$result['error']++;
				$result['message'] = 'Threshold evaluation failed after saving data';
				$this->logger->error($result['message'], ['datasetId' => $datasetId, 'exception' => $e]);
			}
		}
		return $result;
	}

	/**
	 * delete data
	 *
	 * @NoAdminRequired
	 * @param int $datasetId
	 * @param $dimension1
	 * @param $dimension2
	 * @param string|null $user_id
	 * @return bool
	 */
	public function delete(int $datasetId, $dimension1, $dimension2, ?string $user_id = null) {
		$this->requireLegacy($datasetId);
		$result = $this->StorageMapper->delete($datasetId, $dimension1, $dimension2, $user_id);
		$this->ReportService->increaseVersionByDataset($datasetId);
		return $result;
	}

	/**
	 * Simulate delete data
	 *
	 * @NoAdminRequired
	 * @param int $datasetId
	 * @param $dimension1
	 * @param $dimension2
	 * @return array
	 * @throws Exception
	 */
	public function deleteSimulate(int $datasetId, $dimension1, $dimension2) {
		$this->requireLegacy($datasetId);
		return $this->StorageMapper->deleteSimulate($datasetId, $dimension1, $dimension2);
	}

	/**
	 * Delete data with variables; used for data deletion jobs
	 *
	 * @NoAdminRequired
	 * @param int $datasetId
	 * @param $filter
	 * @return int
	 * @throws Exception
	 */
	public function deleteWithFilter(int $datasetId, $filter) {
		if ($this->DatasetStorageResolver->resolve($datasetId)['mode'] === DatasetStorageResolver::FLEXIBLE_SHARED) {
			return $this->FlexibleStorageService->deleteWithFilter($datasetId, $filter, false);
		}
		$deleted = $this->StorageMapper->deleteWithFilter($datasetId, $filter);
		if ($deleted > 0) {
			$this->ReportService->increaseVersionByDataset($datasetId);
		}
		return $deleted;
	}

	/**
	 * Simulate delete data with variables; used for data deletion jobs
	 *
	 * @NoAdminRequired
	 * @param int $datasetId
	 * @param $filter
	 * @return bool
	 * @throws Exception
	 */
	public function deleteWithFilterSimulate(int $datasetId, $filter) {
		if ($this->DatasetStorageResolver->resolve($datasetId)['mode'] === DatasetStorageResolver::FLEXIBLE_SHARED) {
			return $this->FlexibleStorageService->deleteWithFilter($datasetId, $filter, true);
		}
		return $this->StorageMapper->deleteWithFilterSimulate($datasetId, $filter);
	}

	/**
	 * Get the number of records for a dataset
	 * @param int $datasetId
	 * @param string|null $user_id
	 * @return array
	 */
	public function getRecordCount(int $datasetId, ?string $user_id = null) {
		if ($this->DatasetStorageResolver->resolve($datasetId)['mode'] === DatasetStorageResolver::FLEXIBLE_SHARED) {
			return $this->FlexibleStorageService->getRecordCount($datasetId);
		}
		return $this->StorageMapper->getRecordCount($datasetId, $user_id);
	}

	private function requireLegacy(int $datasetId): void {
		$mode = $this->DatasetStorageResolver->resolve($datasetId)['mode'];
		if ($mode !== DatasetStorageResolver::LEGACY) {
			throw new FlexibleStorageException('legacy_write_not_supported', 'The fixed-field write API cannot modify a flexible dataset.', ['datasetId' => $datasetId, 'storageMode' => $mode], 409);
		}
	}

	private function floatvalue($val) {
		// if value is a 3 digit comma number with one leading zero like 0,111, it should not go through the 1000 separator removal
		if (preg_match('/(?<=\b0),(?=\d{3}\b)/', $val) === 1 && preg_match('/(?<=\b0).(?=\d{3}\b)/', $val) === 1) {
			// remove , as 1000 separator
			$val = preg_replace('/(?<=\d)\,(?=\d{3}\b)/', '', $val);
			// remove . as 1000 separator
			$val = preg_replace('/(?<=\d)\.(?=\d{3}\b)/', '', $val);
		}
		// convert remaining comma to decimal point
		$val = str_replace(",", ".", $val);
		if (is_numeric($val)) {
			return number_format(floatval($val), 2, '.', '');
		} else {
			return false;
		}
	}

	private function convertGermanDateFormat($val) {
		if ($val !== null) {
			$fullString = explode(' ', $val);
			$dateLength = strlen($fullString[0]);
			$dateParts = explode('.', $fullString[0]);

			if ($dateLength >= 6 && $dateLength <= 10 && count($dateParts) === 3) {
				// is most likely a german date format 20.02.2020
				$fullString[0] = $dateParts[2] . '-' . sprintf('%02d', $dateParts[1]) . '-' . sprintf('%02d', $dateParts[0]);
				$val = implode(' ', $fullString);
			}
		}
		return $val;
	}
}

<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Service;

use Exception;
use OCA\Analytics\Activity\ActivityManager;
use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Datasource\CsvParser;
use OCA\Analytics\Notification\NotificationManager;
use OCA\Analytics\Db\DataloadMapper;
use OCA\Analytics\Exception\FlexibleStorageException;
use OCA\Analytics\Storage\ClassicDecimal;
use OCP\AppFramework\Http\NotFoundResponse;
use OCP\Files\NotFoundException;
use OCP\IL10N;
use Psr\Log\LoggerInterface;

class DataloadService
{
    private $userId;
    private $logger;
    private $StorageService;
    private $DatasourceController;
    private $ActivityManager;
    private $ReportService;
    private $DatasetService;
    private $VariableService;
    private $l10n;
    private $DataloadMapper;
    private $NotificationManager;
    private FlexibleStorageService $FlexibleStorageService;

    public function __construct(
        $userId,
        IL10N $l10n,
        LoggerInterface $logger,
        ActivityManager $ActivityManager,
        DatasourceController $DatasourceController,
        ReportService $ReportService,
        DatasetService $DatasetService,
        StorageService $StorageService,
        VariableService $VariableService,
        NotificationManager $NotificationManager,
        DataloadMapper $DataloadMapper,
        FlexibleStorageService $FlexibleStorageService
    )
    {
        $this->userId = $userId;
        $this->l10n = $l10n;
        $this->logger = $logger;
        $this->StorageService = $StorageService;
        $this->ActivityManager = $ActivityManager;
        $this->DatasourceController = $DatasourceController;
        $this->ReportService = $ReportService;
        $this->DatasetService = $DatasetService;
        $this->VariableService = $VariableService;
        $this->NotificationManager = $NotificationManager;
        $this->DataloadMapper = $DataloadMapper;
        $this->FlexibleStorageService = $FlexibleStorageService;
    }

    // Data loads
    // Data loads
    // Data loads

    /**
     * create a new data load
     *
     * @param $datasetId
     * @param $reportId
     * @param int $datasourceId
     * @return int
     * @throws \OCP\DB\Exception
     */
    public function create($datasetId, int $datasourceId)
    {
        if (empty($this->DatasetService->readOwn((int)$datasetId))) {
            return 0;
        }
        $this->DatasourceController->assertAvailable($datasourceId);
        return $this->DataloadMapper->create((int)$datasetId, $datasourceId);
    }

    /** Return the current user’s stored dataload configuration. */
    public function readOwnConfiguration(int $dataloadId): array {
        return $this->DataloadMapper->readOwnById($dataloadId) ?: [];
    }

    /** Identify the saved settings shown when the user requested a preview or run. */
    public function revision(array $job): string {
        return hash('sha256', json_encode([
            (int)$job['dataset'], (int)$job['datasource'], $job['name'] ?? '',
            $job['option'], $job['storage_mapping'] ?? null, $job['schedule'] ?? '',
        ], JSON_THROW_ON_ERROR));
    }

    private function changedMessage(): string {
        return $this->l10n->t('This automation has changed. Reopen the Automation tab and review its settings.');
    }

    /**
     * get all data loads for a dataset or report
     *
     * @param int $datasetId
     * @param $reportId
     * @return array
     */
    public function read($datasetId)
    {
        if (empty($this->DatasetService->readOwn((int)$datasetId))) {
            return [];
        }
        return $this->DataloadMapper->read((int)$datasetId);
    }

    /**
     * update data load
     *
     * @param int $dataloadId
     * @param $name
     * @param $option
     * @param $schedule
     * @return bool
     */
    public function update(int $dataloadId, $name, $option, $schedule, $storageMapping = null)
    {
        $dataload = $this->DataloadMapper->readOwnById($dataloadId);
        if (empty($dataload)) {
            return false;
        }
        $option = $this->DatasourceController->encodeOptionsForStorage((int)$dataload['datasource'], $option);

        if (in_array($dataload['datasource'], [0, '0'], true)) {
            $this->deletionFilter((int)$dataload['dataset'], $option);
        }

        if (is_array($storageMapping)) {
            $storageMapping = json_encode($storageMapping, JSON_THROW_ON_ERROR);
        }
        if ($storageMapping !== null && !is_array(json_decode((string)$storageMapping, true))) {
            return false;
        }

        return $this->DataloadMapper->update($dataloadId, $name, $option, $schedule, $storageMapping);
    }

    /**
     * copy a data load
     *
     * @param int $dataloadId
     * @return bool
     */
    public function copy(int $dataloadId)
    {
        $load = $this->DataloadMapper->readOwnById($dataloadId);
        if (empty($load)) {
            return false;
        }
        $this->DatasourceController->assertAvailable((int)$load['datasource']);
        return $this->DataloadMapper->copy($dataloadId);
    }

    /**
     * delete a data load
     *
     * @param int $dataloadId
     * @return bool
     */
    public function delete(int $dataloadId)
    {
        if (empty($this->DataloadMapper->readOwnById($dataloadId))) {
            return false;
        }
        return $this->DataloadMapper->delete($dataloadId);
    }

    /**
     * execute all data loads depending on their schedule
     * Daily or Hourly
     *
     * @param $schedule
     * @return void
     * @throws Exception
     */
    public function executeBySchedule($schedule)
    {
        $schedules = $this->DataloadMapper->getDataloadBySchedule($schedule);
        $failedDataloadIds = [];
        foreach ($schedules as $dataload) {
            try {
                $result = $this->execute($dataload['id'], null, false);
            } catch (\Throwable $e) {
                $failedDataloadIds[] = (int)$dataload['id'];
                $this->logger->error('Scheduled Analytics data load threw an exception', [
                    'schedule' => (string)$schedule,
                    'dataloadId' => (int)$dataload['id'],
                    'datasetId' => (int)$dataload['dataset'],
                    'datasourceId' => (int)$dataload['datasource'],
                    'exception' => $e,
                ]);
                continue;
            }
            if ($result['blocked'] ?? false) {
                continue;
            }
            if ($result['error'] !== 0 && $result['insert'] === 0 && $result['update'] === 0) {
                // Only notify when the data load failed completely, not when individual records failed.
                $failedDataloadIds[] = (int)$dataload['id'];
                $errorMessage = is_string($result['message'] ?? null) && trim($result['message']) !== ''
                    ? $result['message']
                    : 'No detailed error was returned';
                $logMessage = sprintf(
                    'Scheduled Analytics data load %d for dataset %d failed: %s (insert: %d, update: %d, delete: %d, errors: %d)',
                    (int)$dataload['id'],
                    (int)$dataload['dataset'],
                    $errorMessage,
                    (int)$result['insert'],
                    (int)$result['update'],
                    (int)$result['delete'],
                    (int)$result['error']
                );
                $this->logger->error($logMessage, [
                    'schedule' => (string)$schedule,
                    'dataloadId' => (int)$dataload['id'],
                    'datasetId' => (int)$dataload['dataset'],
                    'datasourceId' => (int)$dataload['datasource'],
                    'insert' => (int)$result['insert'],
                    'update' => (int)$result['update'],
                    'delete' => (int)$result['delete'],
                    'error' => (int)$result['error'],
                    'errorMessage' => $errorMessage,
                ]);
                $dataset = $this->DatasetService->read($dataload['dataset']);
                $this->NotificationManager->triggerNotification(NotificationManager::DATALOAD_ERROR, $dataload['dataset'], $dataload['id'], ['dataloadName' => $dataload['name'], 'datasetName' => $dataset['name']], $dataload['user_id']);
            }
        }

        if ($failedDataloadIds !== []) {
            throw new \RuntimeException('Scheduled Analytics data loads failed: ' . implode(', ', $failedDataloadIds));
        }
    }

    /**
     * execute a data load from data source and store into dataset
     *
     * @param int $dataloadId
     * @param string|null $file
     * @param bool $enforceOwnership
     * @param string|null $revision
     * @return array
     * @throws Exception
     */
    public function execute(int $dataloadId, ?string $file = null, bool $enforceOwnership = true, ?string $revision = null)
    {
        $bulkSize = 500;
        $insert = $update = $error = $delete = $currentCount = 0;
		$errorMessages = [];
        $bulkInsert = null;
        $aggregation = null;

        // get the data from the data source
        $result = $this->getDataFromDatasource($dataloadId, $file, $enforceOwnership, $revision);

        // dont continue in case of data source error
        if (!is_array($result) || $result['error'] !== 0) {
            $response = [
                'insert' => $insert,
                'update' => $update,
                'delete' => $delete,
                'error' => 1,
            ];
            if (is_array($result) && ($result['blocked'] ?? false)) {
                $response['blocked'] = true;
            }
            if (is_array($result) && is_string($result['error'] ?? null) && $result['error'] !== '') {
                $response['message'] = $result['error'];
            }
            return $response;
        }

        // A provider can take long enough for another editor to change the job.
        $dataloadMetadata = $this->getDataloadMetadata($dataloadId, $enforceOwnership);
        if (empty($dataloadMetadata) || $this->revision($dataloadMetadata) !== $result['revision']) {
            return [
                'insert' => $insert,
                'update' => $update,
                'delete' => $delete,
                'error' => 1,
                'message' => $this->changedMessage(),
            ];
        }
        $datasetId = $dataloadMetadata['dataset'];

        if (in_array($dataloadMetadata['datasource'], [0, '0'], true)) {
            try {
                $filter = $this->deletionFilter((int)$datasetId, $dataloadMetadata['option']);
                $records = $this->StorageService->deleteWithFilter($datasetId, $filter);
            } catch (\InvalidArgumentException|FlexibleStorageException $e) {
                return ['insert' => 0, 'update' => 0, 'delete' => 0, 'error' => 1, 'message' => $e->getMessage()];
            }

            return [
                'insert' => $insert,
                'update' => $update,
                'delete' => $records,
                'error' => $error,
            ];
        }

        $option = json_decode($dataloadMetadata['option'], true);
        $dataset = $this->DatasetService->read((int)$datasetId);
	        if (is_array($dataset) && ($dataset['storageMode'] ?? 'legacy') === 'flexible_shared') {
	            try {
	                $flexibleResult = $this->FlexibleStorageService->executeMappedLoad(
	                    (int)$datasetId,
	                    $dataloadMetadata['storage_mapping'] ?? null,
	                    is_array($result['header'] ?? null) ? $result['header'] : [],
	                    $result['data'],
	                    isset($option['delete']) && $option['delete'] === 'true'
	                );
	            } catch (FlexibleStorageException $e) {
	                return [
	                    'insert' => 0,
	                    'update' => 0,
	                    'delete' => 0,
	                    'error' => 1,
	                    'validationErrors' => [$e->toResponse()['error']],
	                ];
	            }
	            if ($flexibleResult['insert'] > 0 || $flexibleResult['update'] > 0 || $flexibleResult['delete'] > 0) {
	                $this->DatasetService->provider((int)$datasetId);
	            }
	            return $flexibleResult;
	        }

        $replace = ($option['delete'] ?? 'false') === 'true';
        $userId = $dataloadMetadata['user_id'];

        // Both cases can skip checking for existing rows, but only explicit replacements are atomic.
        if ($replace || $this->StorageService->getRecordCount($datasetId, $userId)['count'] === 0) {
            $bulkInsert = true;
        }
        if (isset($option['aggregation']) && $option['aggregation'] !== 'overwrite') {
            $aggregation = $option['aggregation'];
        }

        $deferredThresholds = $replace ? [] : null;
        $this->DataloadMapper->beginTransaction();
        try {
            if ($replace) {
                // The deletion and its report version change must roll back with the rows.
                $delete = $this->StorageService->delete($datasetId, '*', '*', $userId);
            }
            foreach ($result['data'] as $row) {
                $fields = $this->classicRow($row);
                if ($fields === null) {
                    $error++;
                    $errorMessages[] = 'Data rows with only one column cannot be loaded';
                    if ($replace) {
                        break;
                    }
                    continue;
                }

                [$first, $second, $value] = $fields;
                $action = $this->StorageService->update(
                    $datasetId, $first, $second, $value,
                    $userId, $bulkInsert, $aggregation, false, $deferredThresholds
                );
                $insert += $action['insert'];
                $update += $action['update'];
                $error += $action['error'];
                if ($action['error'] !== 0) {
                    if (is_string($action['message'] ?? null) && trim($action['message']) !== '') {
                        $errorMessages[] = $action['message'];
                    }
                    if ($replace) {
                        break;
                    }
                }

                if (!$replace && $currentCount % $bulkSize === 0) {
                    $this->DataloadMapper->commit();
                    $this->DataloadMapper->beginTransaction();
                }
                if ($action['error'] === 0) $currentCount++;
            }
            if (!$replace || $error === 0) {
                $this->DataloadMapper->commit();
            }
        } catch (\Throwable $e) {
            $this->DataloadMapper->rollBack();
            throw $e;
        }

        if ($replace && $error > 0) {
            $this->DataloadMapper->rollBack();
            $insert = $update = $delete = 0;
        } elseif ($replace && $deferredThresholds !== []) {
            $thresholds = $this->StorageService->evaluateThresholds($datasetId, $deferredThresholds);
            $error = $thresholds['error'];
            if ($error > 0) {
                $errorMessages[] = $thresholds['message'];
            }
        }

        $result = [
            'insert' => $insert,
            'update' => $update,
            'delete' => $delete,
            'error' => $error,
        ];
		if ($error > 0) {
			$result['message'] = $errorMessages !== []
				? implode('; ', array_unique($errorMessages))
				: sprintf('%d data row(s) could not be stored', $error);
		}

		// Update the Context Chat backend
		if ($insert > 0 || $update > 0 || $delete > 0) {
			if (!$replace) {
				$this->ReportService->increaseVersionByDataset($datasetId);
			}
			$this->DatasetService->provider($datasetId);
		}

        //$this->ActivityManager->triggerEvent($datasetId, ActivityManager::OBJECT_DATA, ActivityManager::SUBJECT_DATA_ADD_DATALOAD, $dataloadMetadata['user_id']);
        return $result;
    }

    /**
     * get the data from data source
     * to be used in simulation or execution
     *
     * @param int $dataloadId
     * @param string|null $file
     * @param bool $enforceOwnership
     * @param string|null $revision
     * @return array|NotFoundResponse
     * @throws NotFoundResponse
     * @throws \OCP\DB\Exception
     */
    public function getDataFromDatasource(int $dataloadId, ?string $file = null, bool $enforceOwnership = true, ?string $revision = null)
    {
        $dataloadMetadata = $this->getDataloadMetadata($dataloadId, $enforceOwnership);

        $savedRevision = $dataloadMetadata ? $this->revision($dataloadMetadata) : null;
        if ($revision !== null && $savedRevision !== $revision) {
            return ['error' => $this->changedMessage(), 'data' => []];
        }
        if (!empty($dataloadMetadata)) {

            if (!in_array($dataloadMetadata['datasource'], [0, '0'], true)) {
                $dataloadMetadata['link'] = $dataloadMetadata['option']; //remap until data source table is renamed link=>option
                unset($dataloadMetadata['cacheKey']);
                if ($file !== null && $file !== '') {
                    $option = json_decode($dataloadMetadata['link'], true);
                    if (!is_array($option)) {
                        $option = [];
                    }
                    $option['link'] = in_array((int)$dataloadMetadata['datasource'], DatasourceController::LOCAL_FILE_TYPES, true)
                        ? htmlspecialchars($file, ENT_NOQUOTES, 'UTF-8') : $file;
                    $option['file'] = $file;
                    $dataloadMetadata['link'] = json_encode($option);
                    $this->logger->info('Analytics flow dataload file override', [
                        'dataloadId' => $dataloadId,
                        'datasetId' => $dataloadMetadata['dataset'],
                        'datasourceId' => $dataloadMetadata['datasource'],
                        'file' => $file,
                        'filename' => basename($file),
                    ]);
                }

                $result = $this->DatasourceController->read((int)$dataloadMetadata['datasource'], $dataloadMetadata, false);
                if ($result['error'] !== 0) {
                    return $result;
                }
                if (!is_array($result['data'] ?? null)) {
                    return ['error' => $this->l10n->t('Invalid data source result'), 'data' => []];
                }
                $result['datasetId'] = $dataloadMetadata['dataset'];
                $dataset = $this->DatasetService->read((int)$dataloadMetadata['dataset']);
                if (is_array($dataset) && ($dataset['storageMode'] ?? 'legacy') === 'flexible_shared') {
                    $result['storageMode'] = 'flexible_shared';
                    $result['schemaVersion'] = (int)$dataset['schemaVersion'];
                    $result['storageMapping'] = json_decode((string)($dataloadMetadata['storage_mapping'] ?? ''), true);
                    $result['mappingPreview'] = $this->FlexibleStorageService->previewMapping(
                        (int)$dataloadMetadata['dataset'],
                        $dataloadMetadata['storage_mapping'] ?? null,
                        is_array($result['header'] ?? null) ? $result['header'] : [],
                        $result['data']
                    );
                }
            } else {
                try {
                    $datasetId = (int)$dataloadMetadata['dataset'];
                    $filter = $this->deletionFilter($datasetId, $dataloadMetadata['option']);
                    $count = $this->StorageService->deleteWithFilterSimulate($datasetId, $filter);
                    $result = ['header' => '', 'dimensions' => '', 'data' => $count, 'error' => 0];
                } catch (\InvalidArgumentException|FlexibleStorageException $e) {
                    $result = ['header' => '', 'dimensions' => '', 'data' => [], 'error' => $e->getMessage()];
                }
            }

            // Also pin scheduled, Flow and command-line loads to the settings used for this read.
            $result['revision'] = $savedRevision;
            return $result;
        } else {
            return new NotFoundResponse();
        }
    }

    private function deletionFilter(int $datasetId, ?string $options): array
    {
        $options = json_decode($options ?? '', true);
        $dimension = $options['filterDimension'] ?? null;
        $operator = $options['filterOption'] ?? null;
        $value = $options['filterValue'] ?? null;
        $dataset = $this->DatasetService->read($datasetId);
        $dimensions = ['dimension1', 'dimension2'];
        if (($dataset['storageMode'] ?? '') === 'flexible_shared') {
            $columns = array_filter($dataset['columns'], static fn ($column) => $column['role'] === 'dimension');
            $dimensions = array_column($columns, 'ref');
        }
        if (!$dataset || !in_array($dimension, $dimensions, true)
            || !in_array($operator, ['EQ', 'GT', 'LT', 'LIKE', 'NOTLIKE', 'IN', 'NOTIN'], true)
            || !is_string($value) || trim($value, " '\t\n\r") === ''
            || (in_array($operator, ['IN', 'NOTIN'], true) && trim($value, " ,;\t\n\r") === '')) {
            throw new \InvalidArgumentException($this->l10n->t('Select a valid column, operator, and value for the deletion filter.'));
        }

        $filter = ['filter' => [$dimension => ['option' => $operator, 'value' => $value]]];
        $metadata = $this->VariableService->replaceFilterVariables([
            'filteroptions' => json_encode($filter, JSON_THROW_ON_ERROR),
            'columns' => $dataset['columns'] ?? [],
        ]);
        return json_decode($metadata['filteroptions'], true, 512, JSON_THROW_ON_ERROR);
    }

    // Data Manipulation
    // Data Manipulation
    // Data Manipulation

    /**
     * update data from input form
     *
     * @NoAdminRequired
     * @param int $objectId
     * @param $dimension1
     * @param $dimension2
     * @param $value
     * @param bool $isDataset
     * @return array|false
     * @throws \OCP\DB\Exception
     */
    public function updateData(int $objectId, $dimension1, $dimension2, $value, bool $isDataset)
    {
        $datasetId = $this->getDatasetId($objectId, $isDataset);

        if ($datasetId != '') {
            $insert = $update = $errorMessage = 0;
            $action = array();
            $value = ClassicDecimal::normalize($value);
            if ($value === false) {
                $errorMessage = $this->l10n->t('3rd field must be a valid number');
            } else {
                $action = $this->StorageService->update($datasetId, $dimension1, $dimension2, $value);
                $insert = $insert + $action['insert'];
                $update = $update + $action['update'];
            }

            $result = [
                'insert' => $insert,
                'update' => $update,
                'error' => $errorMessage,
                'validate' => $action['validate'] ?? '',
            ];

			// Update the Context Chat backend
			$this->DatasetService->provider($datasetId);

			//if ($errorMessage === 0) $this->ActivityManager->triggerEvent($dataset, ActivityManager::OBJECT_DATA, ActivityManager::SUBJECT_DATA_ADD);
            return $result;
        } else {
            return false;
        }
    }

    /**
     * Simulate delete data from input form
     *
     * @NoAdminRequired
     * @param int $objectId
     * @param $dimension1
     * @param $dimension2
     * @param bool $isDataset
     * @return array|false
     * @throws \OCP\DB\Exception
     */
    public function deleteDataSimulate(int $objectId, $dimension1, $dimension2, bool $isDataset)
    {
        $dataset = $this->getDatasetId($objectId, $isDataset);
        if ($dataset != '') {
            $result = $this->StorageService->deleteSimulate($dataset, $dimension1, $dimension2);
            return ['delete' => $result];
        } else {
            return false;
        }
    }

    /**
     * delete data from input form
     *
     * @NoAdminRequired
     * @param int $objectId
     * @param $dimension1
     * @param $dimension2
     * @param bool $isDataset
     * @return array|false
     * @throws \OCP\DB\Exception
     */
    public function deleteData(int $objectId, $dimension1, $dimension2, bool $isDataset)
    {
		$datasetId = $this->getDatasetId($objectId, $isDataset);
        if ($datasetId != '') {
            $this->StorageService->delete($datasetId, $dimension1, $dimension2);

			// Update the Context Chat backend
			$this->DatasetService->provider($datasetId);

			return ['delete' => true];
        } else {
            return false;
        }
    }

    /**
     * Import clipboard data
     *
     * @NoAdminRequired
     * @param int $objectId
     * @param $import
     * @param bool $isDataset
     * @return array|false
     * @throws \OCP\DB\Exception
     */
	    public function importClipboard($objectId, $import, bool $isDataset, $storageMapping = null, $header = null, $delimiter = null)
	    {
	        $datasetId = $this->getDatasetId($objectId, $isDataset);
	        if ($datasetId != '') {
	            $dataset = $this->DatasetService->read((int)$datasetId);
	            if (is_array($dataset) && ($dataset['storageMode'] ?? 'legacy') === 'flexible_shared') {
	                if ($import === '') {
	                    return ['insert' => 0, 'update' => 0, 'delete' => 0, 'error' => 1, 'validationErrors' => [[
	                        'code' => 'invalid_clipboard_import',
	                        'message' => 'No data was provided.',
	                        'details' => [],
	                    ]]];
	                }
	                try {
	                    if ($storageMapping === null) {
	                        $lines = str_getcsv($import, "\n");
	                        $delimiter = CsvParser::detectDelimiter($lines[0]);
	                        $rows = array_map(static fn (string $row): array => str_getcsv($row, $delimiter), $lines);
	                        $columns = $this->FlexibleStorageService->getDescriptor((int)$datasetId)['columns'];
	                        $header = array_column($columns, 'name');
	                        if ($rows !== [] && array_map('trim', $rows[0]) === $header) {
	                            array_shift($rows);
	                        }
	                        $storageMapping = $this->positionalImportMapping($columns, $header, $rows);
	                    } else {
	                        if (!is_array($header) || !is_string($delimiter) || $delimiter === '') {
	                            throw new FlexibleStorageException('invalid_clipboard_import', 'Flexible clipboard imports require explicit header and delimiter values.');
	                        }
	                        $rows = array_map(static fn (string $row): array => str_getcsv($row, $delimiter), str_getcsv($import, "\n"));
	                    }
	                    $result = $this->FlexibleStorageService->executeMappedLoad((int)$datasetId, $storageMapping, $header, $rows, false);
	                    $result['delimiter'] = $delimiter;
	                    $this->DatasetService->provider((int)$datasetId);
	                    return $result;
	                } catch (FlexibleStorageException $e) {
	                    return ['insert' => 0, 'update' => 0, 'delete' => 0, 'error' => 1, 'validationErrors' => [$e->toResponse()['error']]];
	                }
	            }
	            $insert = $update = $errorMessage = $errorCounter = 0;
            $delimiter = '';

            if ($import === '') {
                $errorMessage = $this->l10n->t('No data');
            } else {
                $rows = str_getcsv($import, "\n");
                $delimiter = CsvParser::detectDelimiter($rows[0]);

                foreach ($rows as &$row) {
                    $row = str_getcsv($row, $delimiter);
                    $numberOfColumns = count($row);
                    // Validate the last column before counting the row as imported.
                    $row[2] = ClassicDecimal::normalize($row[$numberOfColumns - 1]);
                    if ($row[2] === false) {
                        $errorCounter++;
                    } else {
                        if ($numberOfColumns < 3) $row[1] = null;
                        $action = $this->StorageService->update($datasetId, $row[0], $row[1], $row[2]);
                        $insert = $insert + $action['insert'];
                        $update = $update + $action['update'];
                    }
                    if ($errorCounter === 2) {
                        // first error is ignored; might be due to header row
                        $errorMessage = $this->l10n->t('Last field must be a valid number');
                        break;
                    }
                }
            }

            $result = [
                'insert' => $insert,
                'update' => $update,
                'delimiter' => $delimiter,
                'error' => $errorMessage,
            ];

			// Update the Context Chat backend
			$this->DatasetService->provider($datasetId);

			//if ($errorMessage === 0) $this->ActivityManager->triggerEvent($dataset, ActivityManager::OBJECT_DATA, ActivityManager::SUBJECT_DATA_ADD_IMPORT);
            return $result;
        } else {
            return false;
        }
    }

    /**
     * Import data into dataset from an internal or external file
     *
     * @NoAdminRequired
     * @param int $objectId
     * @param $path
     * @param bool $isDataset
     * @return array|false
     * @throws \OCP\DB\Exception
     */
    public function importFile(int $objectId, $path, bool $isDataset, $storageMapping = null)
    {
        $datasetId = $this->getDatasetId($objectId, $isDataset);
        if ($datasetId === '') {
            return false;
        }
        $result = $this->DatasourceController->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, [
            'link' => $path,
            'user_id' => $this->userId,
        ], false);
        if ($result['error'] !== 0) {
            return ['insert' => 0, 'update' => 0, 'error' => $result['error']];
        }

        $dataset = $this->DatasetService->read($datasetId);
        $rows = is_array($result['data'] ?? null) ? $result['data'] : [];
        if (($dataset['storageMode'] ?? 'legacy') !== 'flexible_shared') {
            return $this->importClassicRows($datasetId, $rows);
        }

        try {
            $header = is_array($result['header'] ?? null) ? $result['header'] : [];
            if ($storageMapping === null) {
                $columns = $this->FlexibleStorageService->getDescriptor($datasetId)['columns'];
                $storageMapping = $this->positionalImportMapping($columns, $header, $rows);
            }
            $loaded = $this->FlexibleStorageService->executeMappedLoad($datasetId, $storageMapping, $header, $rows, false);
            $this->DatasetService->provider($datasetId);
            return $loaded;
        } catch (FlexibleStorageException $e) {
            return ['insert' => 0, 'update' => 0, 'delete' => 0, 'error' => 1, 'validationErrors' => [$e->toResponse()['error']]];
        }
    }

    private function importClassicRows(int $datasetId, array $rows): array
    {
        $counts = ['insert' => 0, 'update' => 0, 'error' => 0];
        foreach ($rows as $row) {
            $fields = $this->classicRow($row);
            if ($fields === null) {
                $counts['error']++;
                $counts['message'] ??= $this->l10n->t('Data rows with only one column cannot be loaded');
                continue;
            }

            $action = $this->StorageService->update($datasetId, ...$fields);
            $counts['insert'] += $action['insert'];
            $counts['update'] += $action['update'];
            $counts['error'] += $action['error'];
            if ($action['error']) {
                $counts['message'] ??= !empty($action['invalidNumber'])
                    ? $this->l10n->t('Last field must be a valid number')
                    : ($action['message'] ?? $this->l10n->t('Failed to import data'));
            }
        }

        if ($counts['insert'] || $counts['update']) {
            $this->DatasetService->provider($datasetId);
        }
        return $counts;
    }

    /** Classic datasets use the first two dimensions and the last value. */
    private function classicRow(mixed $row): ?array
    {
        if (!is_array($row) || count($row) < 2) {
            return null;
        }
        return [$row[0], count($row) > 2 ? $row[1] : null, $row[count($row) - 1]];
    }

    private function getDatasetId($objectId, bool $isDataset)
    {
        if ($isDataset) {
            $ownDataset = $this->DatasetService->readOwn((int)$objectId);
            $dataset = empty($ownDataset) ? '' : (int)$ownDataset['id'];
        } else {
            $reportMetadata = $this->ReportService->readOwnDatasetReport((int)$objectId);
            $dataset = empty($reportMetadata) ? '' : (int)$reportMetadata['dataset'];
        }
        return $dataset;
    }

    /** @param list<array<string,mixed>> $columns
     *  @param list<string> $header
     *  @param list<array<mixed>> $rows
     *  @return array<string,mixed>
     */
    private function positionalImportMapping(array $columns, array $header, array $rows): array
    {
        $count = count($columns);
        if (count($header) !== $count) {
            throw new FlexibleStorageException('invalid_source_columns', 'The import must have one field for each dataset column, in the same order.');
        }
        foreach ($rows as $index => $row) {
            if (!is_array($row) || count($row) !== $count) {
                throw new FlexibleStorageException('invalid_source_row', 'Each imported row must have one field for each dataset column.', ['record' => $index]);
            }
        }
        return [
            'schemaVersion' => 1,
            'sourceHeader' => $header,
            'columns' => array_map(static fn (array $column, int $index): array => [
                'column' => $column['ref'],
                'sourceIndex' => $index,
            ], $columns, array_keys($columns)),
        ];
    }

    private function getDataloadMetadata(int $dataloadId, bool $enforceOwnership)
    {
        if ($enforceOwnership) {
            return $this->DataloadMapper->readOwnById($dataloadId);
        }
        return $this->DataloadMapper->getDataloadById($dataloadId);
    }
}

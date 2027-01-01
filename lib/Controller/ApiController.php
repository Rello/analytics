<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Controller;

use OCA\Analytics\Exception\FlexibleStorageException;
use OCA\Analytics\Service\ApiConfigurationService;
use OCA\Analytics\Service\ReportService;
use OCA\Analytics\Service\ShareService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCS\OCSNotFoundException;
use OCP\AppFramework\OCSController;
use OCP\IRequest;

class ApiController extends OCSController {
	public function __construct(
		string $appName,
		IRequest $request,
		private ReportService $reportService,
		private ShareService $shareService,
		private OutputController $outputController,
		private ApiDataController $apiDataController,
		private ApiConfigurationService $configuration,
		private DatasetController $datasetController,
	) {
		parent::__construct($appName, $request);
	}

	// Reports

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/reports')]
	public function index(bool $includeGroups = false): DataResponse {
		$reports = array_values(array_filter(
			$this->reportService->index(),
			static fn (array $report): bool => $includeGroups || (int)$report['type'] !== ReportService::REPORT_TYPE_GROUP
		));
		return new DataResponse(array_map(
			static fn (array $report): array => array_intersect_key($report, array_flip(['id', 'name', 'dataset', 'parent', 'type'])),
			$reports
		));
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/reports/{reportId}')]
	public function read(int $reportId): DataResponse {
		return new DataResponse($this->publicMetadata($this->accessibleReport($reportId)));
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/reports/{reportId}/data')]
	public function data(int $reportId): DataResponse {
		// Use the viewer pipeline with saved options only, without request overrides
		// or conditional caching: every successful response contains the report data.
		$result = $this->outputController->getData($this->accessibleReport($reportId));
		unset($result['cache']);
		if (isset($result['options'])) {
			$result['options'] = $this->publicMetadata($result['options']);
		}
		return new DataResponse($result);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/reports/{reportId}/configuration')]
	public function reportConfiguration(int $reportId): DataResponse {
		return $this->respond(fn() => $this->configuration->report($reportId));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/reports')]
	public function createReport(): DataResponse {
		return $this->respond(fn() => $this->configuration->saveReport($this->body()), 201);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/v1/reports/{reportId}')]
	public function updateReport(int $reportId): DataResponse {
		return $this->respond(fn() => $this->configuration->saveReport($this->body(['reportId']), $reportId));
	}

	/**
	 * Create an analytics report from an existing data file.
	 *
	 * @param int $fileId ID of the file to import
	 *
	 * @return DataResponse HTTP 200 with a link to the created report
	 *
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'POST', url: '/createFromDataFile')]
	public function createFromDataFile($fileId): DataResponse {
		if ($fileId) {
			try {
				$reportId = $this->reportService->createFromDataFile($fileId);
			} catch (\InvalidArgumentException $e) {
				return new DataResponse(['error' => $e->getMessage()], 400);
			}
			$url = $this->configuration->reportUrl($reportId);
			return new DataResponse([
				'version' => '0.1',
				'root' => [
					'orientation' => 'vertical',
					'rows' => [
						[
							'children' => [
								[
									'element' => 'URL',
									'text' => 'Analytics report created',
									'url' => $url,
								],
							],
						],
					],
				],
			]);
		} else {
			return new DataResponse(['error' => 'fileId missing'], HTTP::STATUS_BAD_REQUEST);
		}
	}

	// Datasets

	/** List owned datasets with their column labels. */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/datasets')]
	public function datasets(bool $includeGroups = true): DataResponse {
		return new DataResponse(array_map(
			static fn (array $dataset): array => array_intersect_key($dataset, array_flip([
				'id', 'name', 'dimension1', 'dimension2', 'value', 'parent', 'type',
			])),
			array_values(array_filter(
				$this->apiDataController->datasetIndexV3(),
				static fn (array $dataset): bool => $includeGroups || (int)$dataset['type'] !== 0
			))
		));
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/datasets/{datasetId}')]
	public function dataset(int $datasetId): DataResponse {
		return $this->respond(fn() => $this->configuration->dataset($datasetId));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/datasets')]
	public function createDataset(): DataResponse {
		return $this->respond(fn() => $this->configuration->saveDataset($this->body()), 201);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/v1/datasets/{datasetId}')]
	public function updateDataset(int $datasetId): DataResponse {
		return $this->respond(fn() => $this->configuration->saveDataset($this->body(['datasetId']), $datasetId));
	}

	// Classic dataset rows

	/** Add or update rows using the existing V4 validation and write path. */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/datasets/{datasetId}/data/add')]
	public function addData(int $datasetId): DataResponse {
		return $this->apiDataController->addDataV4($datasetId);
	}

	/** Delete rows using the existing V4 structured-filter write path. */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/datasets/{datasetId}/data/delete')]
	public function deleteData(int $datasetId): DataResponse {
		return $this->apiDataController->deleteDataV4($datasetId);
	}

	// Flexible dataset records

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/datasets/{datasetId}/records')]
	public function upsertRecords(int $datasetId, int $schemaVersion, array $records): DataResponse {
		return $this->datasetController->upsertRecords($datasetId, $schemaVersion, $records);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/v1/datasets/{datasetId}/records/{recordId}')]
	public function updateRecord(int $datasetId, int $recordId, int $schemaVersion, array $values): DataResponse {
		return $this->datasetController->updateRecord($datasetId, $recordId, $schemaVersion, $values);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/v1/datasets/{datasetId}/records/{recordId}')]
	public function deleteRecord(int $datasetId, int $recordId): DataResponse {
		return $this->datasetController->deleteRecord($datasetId, $recordId);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/datasets/{datasetId}/query')]
	public function query(int $datasetId): DataResponse {
		return $this->datasetController->query($datasetId);
	}

	// Datasources

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/datasources')]
	public function providers(): DataResponse {
		return $this->respond(fn() => $this->configuration->providers());
	}

	// Dataloads

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/datasets/{datasetId}/dataloads')]
	public function loads(int $datasetId): DataResponse {
		return $this->respond(fn() => $this->configuration->loads($datasetId));
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/dataloads/{dataloadId}')]
	public function load(int $dataloadId): DataResponse {
		return $this->respond(fn() => $this->configuration->load($dataloadId));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/dataloads')]
	public function createLoad(): DataResponse {
		return $this->respond(fn() => $this->configuration->saveLoad($this->body()), 201);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/v1/dataloads/{dataloadId}')]
	public function updateLoad(int $dataloadId): DataResponse {
		return $this->respond(fn() => $this->configuration->saveLoad($this->body(['dataloadId']), $dataloadId));
	}

	// Panoramas

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/panoramas')]
	public function panoramas(): DataResponse {
		return $this->respond(fn() => $this->configuration->panoramaIndex());
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/panoramas/{panoramaId}')]
	public function panorama(int $panoramaId): DataResponse {
		return $this->respond(fn() => $this->configuration->panorama($panoramaId));
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/panoramas')]
	public function createPanorama(): DataResponse {
		return $this->respond(fn() => $this->configuration->savePanorama($this->body()), 201);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/v1/panoramas/{panoramaId}')]
	public function updatePanorama(int $panoramaId): DataResponse {
		return $this->respond(fn() => $this->configuration->savePanorama($this->body(['panoramaId']), $panoramaId));
	}

	private function accessibleReport(int $reportId): array {
		$report = $this->reportService->read($reportId);
		if (empty($report)) {
			$report = $this->shareService->getSharedReport($reportId);
		}
		if (empty($report) || (int)$report['type'] === ReportService::REPORT_TYPE_GROUP) {
			throw new OCSNotFoundException('Report not found');
		}
		return $report;
	}

	private function publicMetadata(array $report): array {
		return array_intersect_key($report, array_flip([
			'id', 'name', 'subheader', 'type', 'parent', 'dataset', 'version',
			'visualization', 'chart', 'chartoptions', 'dataoptions', 'tableoptions',
			'filteroptions', 'refresh', 'permissions', 'isShare',
			'storageMode', 'schemaVersion', 'columns', 'dimension1', 'dimension2', 'value',
		]));
	}

	private function body(array $routeKeys = []): array {
		$params = $this->request->getParams();
		// Framework routing/OCS parameters are not configuration fields.
		foreach (array_merge($routeKeys, ['_route', 'format']) as $key) unset($params[$key]);
		return $params;
	}

	private function respond(callable $operation, int $status = 200): DataResponse {
		try {
			return new DataResponse($operation(), $status);
		} catch (FlexibleStorageException $e) {
			return new DataResponse($e->toResponse(), $e->getHttpStatus());
		} catch (\InvalidArgumentException|\JsonException $e) {
			$error = ['code' => 'INVALID_CONFIGURATION', 'message' => $e->getMessage()];
			return new DataResponse(['error' => $error], 400);
		}
	}
}

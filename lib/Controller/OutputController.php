<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Controller;

use OCA\Analytics\DataSession;
use OCA\Analytics\Exception\FlexibleStorageException;
use OCA\Analytics\Service\ReportService;
use OCA\Analytics\Service\ShareService;
use OCA\Analytics\Service\ThresholdService;
use OCA\Analytics\Service\StorageService;
use OCA\Analytics\Service\TransformationService;
use OCA\Analytics\Service\VariableService;
use OCA\Analytics\Service\PanoramaService;
use OCA\Analytics\Service\PanoramaFilterService;
use OCA\Analytics\Security\DatasourceResultSanitizer;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http\NotFoundResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\Attribute\UseSession;
use OCP\Constants;
use OCP\DB\Exception;
use OCP\Files\NotFoundException;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

class OutputController extends Controller {
	private $userId;
	private $logger;
	private $ReportService;
	private $DataSession;
	private $ShareService;
	private $DatasourceController;
	private $StorageService;
	private $ThresholdService;
	private $VariableService;
	private $PanoramaService;
	private TransformationService $TransformationService;

	public function __construct(
		$userId,
		string $appName,
		IRequest $request,
		LoggerInterface $logger,
		ReportService $ReportService,
		ShareService $ShareService,
		DataSession $DataSession,
		DatasourceController $DatasourceController,
		StorageService $StorageService,
		ThresholdService $ThresholdService,
		VariableService $VariableService,
		PanoramaService $PanoramaService,
		TransformationService $TransformationService
	) {
		parent::__construct($appName, $request);
		$this->userId = $userId;
		$this->logger = $logger;
		$this->ReportService = $ReportService;
		$this->DataSession = $DataSession;
		$this->ShareService = $ShareService;
		$this->DatasourceController = $DatasourceController;
		$this->StorageService = $StorageService;
		$this->ThresholdService = $ThresholdService;
		$this->VariableService = $VariableService;
		$this->PanoramaService = $PanoramaService;
		$this->TransformationService = $TransformationService;
	}

	/**
	 * get the data when requested from internal page
	 * If-None-Match and eTags are being handled
	 *
	 * @param int $reportId
	 * @param $filteroptions
	 * @param $dataoptions
	 * @param $chartoptions
	 * @param $tableoptions
	 * @return DataResponse|NotFoundResponse
	 * @throws Exception
	 */
	#[NoAdminRequired]
	public function read(int $reportId, $filteroptions, $dataoptions, $chartoptions, $tableoptions, ?string $chart = null, ?string $visualization = null) {
		$reportMetadata = $this->ReportService->read($reportId);
		if (empty($reportMetadata)) $reportMetadata = $this->ShareService->getSharedReport($reportId);

		if (!empty($reportMetadata)) {
			$reportMetadata = $this->evaluateCanFilter($reportMetadata, $filteroptions, $dataoptions, $chartoptions, $tableoptions, $chart, $visualization);
			if ($filteroptions === null) {
				$reportMetadata['cacheKey'] = $this->getDatasourceCacheKey(
					$reportMetadata,
					$this->getRequestCacheKey()
				);
			}

			// internal storage reports are validated directly against version
			if ((int)$reportMetadata['type'] === DatasourceController::DATASET_TYPE_INTERNAL_DB) {
				$response = $this->evaluateIfNoneMatch($reportMetadata);
				if ($response instanceof DataResponse && $filteroptions === null) {
					return $response;
				}
			}

			// external datasource caching is evaluated by datasource specific logic
			return $this->returnDataWithCacheableHeader($reportMetadata, $filteroptions);
		} else {
			return new NotFoundResponse();
		}
	}

	/**
	 * get the data when requested from a panorama
	 * Special checks are performed to ensure, that the report is really part of the shared panorama
	 * If-None-Match and eTags are being handled
	 *
	 * @param int $reportId
	 * @param int|null $panoramaId
	 * @param array|string|null $variables
	 * @return DataResponse|NotFoundResponse
	 * @throws Exception
	 */
	#[NoAdminRequired]
	public function readPanorama(int $reportId, ?int $panoramaId = null, $variables = null) {
		if ($panoramaId !== null) {
			$panorama = $this->PanoramaService->read($panoramaId);
			$metadata = [];
			if ($panorama && $this->PanoramaService->isOwn($panoramaId)) {
				$metadata = $this->ReportService->read($reportId);
			} elseif ($panorama) {
				$metadata = $this->ShareService->getSharedPanoramaReport($reportId, $panoramaId);
			}
			$pages = json_decode($panorama['pages'] ?? '[]', true) ?: [];
			$member = false;
			foreach ($pages as $page) {
				foreach ($page['reports'] ?? [] as $report) {
					if ((int)($report['type'] ?? -1) === 0 && (int)$report['value'] === $reportId) $member = true;
				}
			}
			if (!$panorama || !$metadata || !$member) return new NotFoundResponse();
			try {
				$filters = PanoramaFilterService::normalize($panorama['filters'] ?? [], $pages);
				$metadata = PanoramaFilterService::apply($metadata, $filters, $variables ?? []);
				if (!empty($metadata['panoramaMappings'])) {
					// Temporary filters never reuse the unfiltered datasource validator or response cache.
					unset($metadata['cacheKey']);
					return $this->returnDataWithCacheableHeader($metadata, $metadata['filteroptions']);
				}
			} catch (\InvalidArgumentException $e) {
				return new DataResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
			}
		} elseif ($variables !== null) {
			return new DataResponse(['error' => 'Panorama context is required'], Http::STATUS_BAD_REQUEST);
		}
		$reportMetadata = $panoramaId !== null ? $metadata : $this->ReportService->read($reportId);
		if ($panoramaId === null && empty($reportMetadata)) $reportMetadata = $this->ShareService->getSharedPanoramaReport($reportId);

		if (!empty($reportMetadata)) {
			$reportMetadata['cacheKey'] = $this->getDatasourceCacheKey(
				$reportMetadata,
				$this->getRequestCacheKey()
			);

			// internal storage reports are validated directly against version
			if ((int)$reportMetadata['type'] === DatasourceController::DATASET_TYPE_INTERNAL_DB) {
				$response = $this->evaluateIfNoneMatch($reportMetadata);
				if ($response instanceof DataResponse) {
					return $response;
				}
			}

			// external datasource caching is evaluated by datasource specific logic
			return $this->returnDataWithCacheableHeader($reportMetadata, null);
		} else {
			return new NotFoundResponse();
		}
	}

	private function returnDataWithCacheableHeader($reportMetadata, $filteroptions) {
		$result = $this->getData($reportMetadata);
		$cache = $this->extractCacheMetadata($result);
		unset($result['cache']);

		if ($filteroptions === null && $cache['notModified'] === true) {
			$response = new DataResponse(null, HTTP::STATUS_NOT_MODIFIED);
			if ($cache['key'] !== null) {
				$response->addHeader('ETag', '"' . $this->buildExternalCacheKey($reportMetadata, $cache['key']) . '"');
			}
			$response->addHeader('X-Analytics-Cacheable', 'true');
			return $response;
		}

		$response = new DataResponse($result, HTTP::STATUS_OK);

		// internal reports are cacheable by version
		if ($reportMetadata['type'] === DatasourceController::DATASET_TYPE_INTERNAL_DB && $filteroptions === null) {
			$response->addHeader('ETag', '"' . $reportMetadata['version'] . '"');
			$response->addHeader('X-Analytics-Cacheable', 'true');
		// external reports can provide datasource controlled cache validators
		} else if ($filteroptions === null && $cache['cacheable'] === true && $cache['key'] !== null) {
			$response->addHeader('ETag', '"' . $this->buildExternalCacheKey($reportMetadata, $cache['key']) . '"');
			$response->addHeader('X-Analytics-Cacheable', 'true');
		} else {
			$response->addHeader('X-Analytics-Cacheable', 'false');
		}
		return $response;
	}

	private function evaluateIfNoneMatch($reportMetadata) {
		$clientETag = $this->getRequestCacheKey();
		if ($clientETag !== null && $clientETag !== '') {
			$clientETag = (int)$clientETag;
			// Compare with your current version/etag
			if ($clientETag === (int)$reportMetadata['version']) {
				$response = new DataResponse(null, HTTP::STATUS_NOT_MODIFIED);
				$response->addHeader('ETag', '"' . $reportMetadata['version'] . '"');
				$response->addHeader('X-Analytics-Cacheable', 'true');
				return $response;
			}
		}
	}

	private function getRequestCacheKey(): ?string {
		$clientETag = $this->request->getHeader('If-None-Match');
		if ($clientETag === null || $clientETag === '') {
			return null;
		}
		return trim($clientETag, '"');
	}

	private function getDatasourceCacheKey(array $reportMetadata, ?string $clientCacheKey): ?string {
		if ($clientCacheKey === null || $clientCacheKey === '') {
			return null;
		}

		$prefix = (string)((int)$reportMetadata['version']) . ':';
		if (!str_starts_with($clientCacheKey, $prefix)) {
			return null;
		}

		$datasourceCacheKey = substr($clientCacheKey, strlen($prefix));
		return $datasourceCacheKey !== '' ? $datasourceCacheKey : null;
	}

	private function buildExternalCacheKey(array $reportMetadata, string $datasourceCacheKey): string {
		return (string)((int)$reportMetadata['version']) . ':' . $datasourceCacheKey;
	}

	private function extractCacheMetadata(array $result): array {
		$cache = ['cacheable' => false, 'key' => null, 'notModified' => false];
		if (!isset($result['cache']) || !is_array($result['cache'])) {
			return $cache;
		}

		if (isset($result['cache']['cacheable'])) {
			$cache['cacheable'] = (bool)$result['cache']['cacheable'];
		}
		if (isset($result['cache']['key']) && $result['cache']['key'] !== '') {
			$cache['key'] = (string)$result['cache']['key'];
		}
		if (isset($result['cache']['notModified'])) {
			$cache['notModified'] = (bool)$result['cache']['notModified'];
		}
		return $cache;
	}

	/**
	 * Preview the data (one row for column pickers, up to 20 for datasource previews)
	 *
	 * @param $type
	 * @param $options
	 * @return DataResponse|NotFoundResponse
	 * @throws Exception
	 */
	#[NoAdminRequired]
	public function readPreview(int $type, $options, int $limit = 1) {
		$reportMetadata = [];
		try {
			$reportMetadata['link'] = $this->DatasourceController->encodeOptionsForStorage($type, $options);
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['error' => $e->getMessage()], 400);
		}
		$reportMetadata['type'] = $type;
		$reportMetadata['dataset'] = 0;
		$reportMetadata['filteroptions'] = '';
		$reportMetadata['user_id'] = $this->userId;
		$reportMetadata['id'] = 0;

		$result = $this->getData($reportMetadata);
		unset($result['options'], $result['dimensions'], $result['filterApplied'], $result['thresholds']);
		$result['data'] = array_slice($result['data'] ?? [], 0, max(1, min($limit, 20)));

		return new DataResponse($result, HTTP::STATUS_OK);
	}


	/**
	 * Get the data from backend;
	 * pre-evaluation of valid datasetId within read & readPublic is trusted here
	 * also used in Pagecontroller-indexPublicMin ToDo: make this private
	 *
	 * @param $reportMetadata
	 * @return array
	 * @throws Exception
	 */
	#[NoAdminRequired]
	public function getData($reportMetadata) {
		$datasource = (int)$reportMetadata['type'];
		$datasetId = (int)$reportMetadata['dataset'];

		$filterOptions = $reportMetadata['filteroptions']; // need to remember the filter with original text variables
		$reportMetadata = $this->VariableService->replaceFilterVariables($reportMetadata); // replace %xx% dynamic variables

		try {
			if ($datasource === DatasourceController::DATASET_TYPE_INTERNAL_DB) {
				// Internal data
				if ($datasetId !== 0) {
					$result = $this->StorageService->read($datasetId, $reportMetadata);
				} else {
					$result['error'] = 'inconsistent report';
				}
			} else {
				// Realtime data
				$result = $this->DatasourceController->read($datasource, $reportMetadata);
				$result = DatasourceResultSanitizer::sanitize($result);
				if ($result['blocked'] ?? false) {
					// Keep the normal sanitized report options, never a datasource validator.
					$result = ['error' => $result['error'], 'data' => []];
				}
				if (isset($result['filteroptions']) && is_string($result['filteroptions'])) {
					$reportMetadata['filteroptions'] = $result['filteroptions'];
					$filterOptions = $result['filteroptions'];
					unset($result['filteroptions']);
				}

				// datasource confirmed a stable cache key and no change
				if (isset($result['cache']['notModified']) && $result['cache']['notModified'] === true) {
					return $result;
				}
			}
		} catch (\InvalidArgumentException|FlexibleStorageException $e) {
			$result = ['error' => $e->getMessage(), 'data' => []];
		}

		$transformationOptions = json_decode((string)($reportMetadata['filteroptions'] ?? ''), true);
		if (is_array($transformationOptions) && isset($transformationOptions['transformations']) && (string)($result['error'] ?? 0) === '0') {
			try {
				if (isset($transformationOptions['topN']) || isset($transformationOptions['timeAggregation'])) {
					throw new \InvalidArgumentException('Calculated report measures cannot yet be combined with Top N or time aggregation.');
				}
				$result = $this->TransformationService->execute($result, $transformationOptions['transformations'], $transformationOptions);
			} catch (\InvalidArgumentException $e) {
				$result['error'] = $e->getMessage();
				$result['data'] = [];
			}
		}

		// sort the data by a given column
		if ($filterOptions && isset($result['data']) && !($result['queryProcessing']['backendProcessed'] ?? false)) {
			$result['data'] = $this->sortByColumn($result['data'], $filterOptions);
		}

		unset($reportMetadata['parent'], $reportMetadata['user_id'], $reportMetadata['link'], $reportMetadata['dimension1'], $reportMetadata['dimension2'], $reportMetadata['dimension3'], $reportMetadata['value'], $reportMetadata['password'], $reportMetadata['dataset'], $reportMetadata['cacheKey'], $reportMetadata['panoramaMappings']);

		$result['filterApplied'] = $reportMetadata['filteroptions'];
		$reportMetadata['filteroptions'] = $filterOptions; // keep the original filters

		// there can be different values for no options. null during creation; empty after removal; => harmonize them
		if (array_key_exists('chartoptions', $reportMetadata)) {
			$reportMetadata['chartoptions'] = ($reportMetadata['chartoptions'] === '' || $reportMetadata['chartoptions'] === 'null') ? null : $reportMetadata['chartoptions'];
		}

		if (array_key_exists('dataoptions', $reportMetadata)) {
			$reportMetadata['dataoptions'] = ($reportMetadata['dataoptions'] === '' || $reportMetadata['dataoptions'] === 'null') ? null : $reportMetadata['dataoptions'];
		}
		$result['options'] = $reportMetadata;
		$result['thresholds'] = $this->ThresholdService->read($reportMetadata['id']);
		return $result;
	}

	/**
	 * get the data when requested from public page
	 *
	 * @param $token
	 * @param $filteroptions
	 * @param $dataoptions
	 * @param $chartoptions
	 * @param $tableoptions
	 * @return DataResponse|NotFoundResponse
	 * @throws Exception
	 */
	#[NoAdminRequired]
	#[UseSession]
	#[PublicPage]
	public function readPublic($token, $filteroptions, $dataoptions, $chartoptions, $tableoptions, ?string $chart = null, ?string $visualization = null) {
		$share = $this->ShareService->getReportByToken($token);
		if (empty($share)) {
			// Dataset not shared or wrong token
			return new NotFoundResponse();
		} else {
			if ($share['password'] !== null) {
				if (!$this->DataSession->isShareAuthenticated($token, $share['password'])) {
					return new NotFoundResponse();
				}
			}
			$share = $this->evaluateCanFilter($share, $filteroptions, $dataoptions, $chartoptions, $tableoptions, $chart, $visualization);
			$result = $this->getData($share);
			return new DataResponse($result, HTTP::STATUS_OK);
		}
	}

	/**
	 * evaluate if the user did filter in the report and if he is allowed to filter (shared reports)
	 *
	 * @param $metadata
	 * @param $filteroptions
	 * @param $dataoptions
	 * @param $chartoptions
	 * @param $tableoptions
	 * @return mixed
	 */
	private function evaluateCanFilter($metadata, $filteroptions, $dataoptions, $chartoptions, $tableoptions, ?string $chart = null, ?string $visualization = null) {
		// send current user filter options to the data request
		// only if the report has update-permissions
		// if nothing is changed by the user, the filter which is stored for the report, will be used
		if ($filteroptions and $filteroptions !== '' and (int)($metadata['permissions'] ?? 0) === Constants::PERMISSION_UPDATE) {
			$metadata['filteroptions'] = $filteroptions;
			$metadata['dataoptions'] = $dataoptions;
			$metadata['chartoptions'] = $chartoptions;
			$metadata['tableoptions'] = $tableoptions;
			if ($visualization !== null && in_array($visualization, ['chart', 'table', 'ct'], true)) {
				$metadata['visualization'] = $visualization;
			}
			if ($chart !== null) {
				$metadata['chart'] = $chart;
			}
		}
		return $metadata;
	}


	/**
	 * Sort a 2D array by a given column.
	 *
	 * @param array $data The input array of rows (each row is an array)
	 * @param string $filterOptions All options
	 * @return array             The sorted array
	 */
	private function sortByColumn(array $data, string $filterOptions): array {
		$filterOptions = json_decode($filterOptions, true);
		if (!isset($filterOptions['sort'])) {
			return $data;
		}

		// Normalize direction
		$direction = strtoupper($filterOptions['sort']['direction']);
		$colIndex = $filterOptions['sort']['dimension'];

		usort($data, function (array $a, array $b) use ($colIndex, $direction) {
			// If either row doesn't have that column, treat it as equal
			if (!isset($a[$colIndex], $b[$colIndex])) {
				return 0;
			}

			// Compare using the spaceship operator (works for strings & numbers)
			$cmp = $a[$colIndex] <=> $b[$colIndex];

			// Flip for descending
			return $direction === 'ASC' ? $cmp : -$cmp;
		});

		return $data;
	}

}

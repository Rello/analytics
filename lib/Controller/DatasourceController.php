<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Controller;

use OCA\Analytics\Datasource\CsvNumberFormat;
use OCA\Analytics\Datasource\DatasourceEvent;
use OCA\Analytics\Datasource\ExternalCsv;
use OCA\Analytics\Datasource\ExternalJson;
use OCA\Analytics\Datasource\Github;
use OCA\Analytics\Datasource\IReportTemplateProvider;
use OCA\Analytics\Datasource\LocalCsv;
use OCA\Analytics\Datasource\LocalSpreadsheet;
use OCA\Analytics\Datasource\LocalJson;
use OCA\Analytics\Datasource\Regex;
use OCA\Analytics\Exception\DatasourceBlockedException;
use OCA\Analytics\Service\DatasourceIconResolver;
use OCA\Analytics\Service\DatasourcePolicy;
use OCA\Analytics\Service\VariableService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\DataResponse;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\Files\NotFoundException;
use OCP\IL10N;
use OCP\IRequest;
use OCP\IUserSession;
use Psr\Log\LoggerInterface;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;

class DatasourceController extends Controller {
	private $logger;
	private $GithubService;
	private $ExternalCsvService;
	private $RegexService;
	private $ExternalJsonService;
	private $LocalJsonService;
	private $LocalCsvService;
	private $LocalSpreadsheetService;
	/** @var IEventDispatcher */
	private $dispatcher;
	private $l10n;
	private VariableService $VariableService;
	private IUserSession $userSession;

	const DATASET_TYPE_GROUP = 0;
	const DATASET_TYPE_LOCAL_CSV = 1;
	const DATASET_TYPE_INTERNAL_DB = 2;
	const DATASET_TYPE_GIT = 3;
	const DATASET_TYPE_EXTERNAL_CSV = 4;
	const DATASET_TYPE_REGEX = 5;
	const DATASET_TYPE_EXTERNAL_JSON = 6;
	const DATASET_TYPE_LOCAL_SPREADSHEET = 7;
	const DATASET_TYPE_LOCAL_JSON = 8;
	const LOCAL_FILE_TYPES = [self::DATASET_TYPE_LOCAL_CSV, self::DATASET_TYPE_LOCAL_SPREADSHEET, self::DATASET_TYPE_LOCAL_JSON];

	public function __construct(
		string           $appName,
		IRequest         $request,
		LoggerInterface  $logger,
		Github           $GithubService,
		LocalCsv         $LocalCsvService,
		Regex            $RegexService,
		ExternalJson     $ExternalJsonService,
		LocalJson        $LocalJsonService,
		ExternalCsv      $ExternalCsvService,
		LocalSpreadsheet $LocalSpreadsheetService,
		IL10N            $l10n,
		IEventDispatcher $dispatcher,
		private DatasourcePolicy $policy,
		VariableService  $VariableService,
		IUserSession     $userSession,
		private DatasourceIconResolver $icons,
	) {
		parent::__construct($appName, $request);
		$this->logger = $logger;
		$this->ExternalCsvService = $ExternalCsvService;
		$this->GithubService = $GithubService;
		$this->RegexService = $RegexService;
		$this->LocalCsvService = $LocalCsvService;
		$this->ExternalJsonService = $ExternalJsonService;
		$this->LocalJsonService = $LocalJsonService;
		$this->LocalSpreadsheetService = $LocalSpreadsheetService;
		$this->dispatcher = $dispatcher;
		$this->l10n = $l10n;
		$this->VariableService = $VariableService;
		$this->userSession = $userSession;
	}

	/**
	 * get all data source ids + names
	 *
	 * @param int|null $datasourceType
	 * @return array
	 */
	#[NoAdminRequired]
	public function index(?int $datasourceType = null) {
		return $this->buildDatasourceIndex($this->getDatasources($datasourceType));
	}

	/**
	 * get internal data source ids + names without dispatching registered datasource listeners
	 *
	 * @return array
	 */
	#[NoAdminRequired]
	public function own() {
		return $this->buildDatasourceIndex($this->filterDisabledDatasources($this->getOwnDatasources()));
	}

	/**
	 * get registered data source ids + names
	 *
	 * @return array
	 */
	#[NoAdminRequired]
	public function registered() {
		return $this->buildDatasourceIndex($this->filterDisabledDatasources($this->getRegisteredDatasources()));
	}

	/**
	 * get one data source
	 *
	 * @param int|null $datasourceType
	 * @return array
	 */
	#[NoAdminRequired]
	public function indexFiltered(?int $datasourceType = null) {
		return $this->index($datasourceType);
	}

	/**
	 * get all data source templates
	 *
	 * @return array
	 */
	#[NoAdminRequired]
	public function getTemplates() {
		$result = array();
		foreach ($this->getDatasources() as $key => $class) {
			$result[$key] = $class->getTemplate();
		}
		return $result;
	}

	/**
	 * Validate submitted datasource options against the current user's template.
	 */
	public function encodeOptionsForStorage(int $datasourceId, mixed $options, bool $fromExport = false): string {
		if ($options !== null && !is_string($options)) {
			throw new \InvalidArgumentException($this->l10n->t('Invalid data source options'));
		}
		$decoded = json_decode($options ?? '', true);
		if ($decoded === null && in_array($options, [null, '', 'null'], true)) {
			$this->validateOptions($datasourceId, []);
			return 'null';
		}
		if (!is_array($decoded)) {
			throw new \InvalidArgumentException($this->l10n->t('Invalid data source options'));
		}

		// Exported data loads already contain the storage escaping applied on save.
		if ($fromExport) {
			foreach ($decoded as $key => $value) {
				if (is_string($value)) {
					$decoded[$key] = htmlspecialchars_decode($value, ENT_NOQUOTES);
				}
			}
		}
		$this->validateOptions($datasourceId, $decoded);
		foreach ($decoded as $key => $value) {
			$decoded[$key] = htmlspecialchars((string)$value, ENT_NOQUOTES, 'UTF-8');
		}
		return json_encode($decoded, JSON_THROW_ON_ERROR);
	}

	private function validateOptions(int $datasourceId, array $options): void {
		foreach ($options as $value) {
			if ($value !== null && !is_scalar($value)) {
				throw new \InvalidArgumentException($this->l10n->t('Invalid data source options'));
			}
		}
		if (in_array($datasourceId, [self::DATASET_TYPE_GROUP, self::DATASET_TYPE_INTERNAL_DB], true)) {
			return;
		}
		$datasource = $this->resolve($datasourceId);
		foreach ($datasource->getTemplate() as $field) {
			if (in_array($field['type'] ?? null, ['valueList', 'tf'], true) && array_key_exists($field['id'], $options)) {
				$this->validateValueList($field, $options[$field['id']]);
			}
		}
	}

	private function validateValueList(array $field, mixed $value): void {
		$placeholder = $field['placeholder'];
		// Numeric values can have labels containing slashes.
		$entries = preg_match('/^\d+(?::\d+)?-/', $placeholder)
			? preg_split('/\/(?=\d+(?::\d+)?-)/', rtrim($placeholder, '/'))
			: explode('/', $placeholder);
		$allowed = array_map(static fn (string $entry): string => explode('-', $entry, 2)[0], $entries);
		if ((!is_string($value) && !is_int($value)) || !in_array((string)$value, $allowed, true)) {
			throw new \InvalidArgumentException($this->l10n->t('Select an available value for %s', [$field['name']]));
		}
	}

	/**
	 * Worksheet suggestions for a file accessible to the current user.
	 */
	#[NoAdminRequired]
	public function spreadsheetSheets(string $link = ''): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null || trim($link) === '') {
			return new DataResponse(['sheets' => []], 400);
		}

		try {
			$source = $this->resolve(self::DATASET_TYPE_LOCAL_SPREADSHEET);
			$path = $this->VariableService->replaceDatasourceText($link);
			return new DataResponse(['sheets' => $source->listWorksheetNames($user->getUID(), $path)]);
		} catch (DatasourceBlockedException $e) {
			return new DataResponse(['sheets' => [], 'error' => $e->getMessage()], 400);
		} catch (\Throwable $e) {
			$this->logger->debug('Could not list spreadsheet sheets', ['exception' => $e]);
			return new DataResponse(['sheets' => []], 400);
		}
	}

	/** Browse only a JSON source supplied by the authenticated user, never a shared report. */
	#[NoAdminRequired]
	public function jsonContent(int $type, string $options = '{}'): DataResponse {
		$user = $this->userSession->getUser();
		$settings = json_decode($options, true);
		if ($user === null || !is_array($settings)
			|| !in_array($type, [self::DATASET_TYPE_LOCAL_JSON, self::DATASET_TYPE_EXTERNAL_JSON], true)) {
			return new DataResponse(['error' => $this->l10n->t('Data source not available anymore')], 400);
		}
		try {
			$this->validateOptions($type, $settings);
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['error' => $e->getMessage()], 400);
		}
		// Browsing must work before an extraction path has been chosen.
		if ($type === self::DATASET_TYPE_LOCAL_JSON && isset($settings['link'])) {
			$settings['link'] = htmlspecialchars((string)$settings['link'], ENT_NOQUOTES, 'UTF-8');
		}
		$settings['path'] = '';
		$settings['timestamp'] = 'false';
		try {
			$result = $this->read($type, [
				'link' => json_encode($settings), 'user_id' => $user->getUID(), 'filteroptions' => '',
			], false);
			if (!empty($result['error']) || !is_string($result['rawdata'] ?? null)) {
				return new DataResponse(['error' => $this->l10n->t('Could not load JSON data. Check the datasource settings.')], 400);
			}
			if (strlen($result['rawdata']) > 2 * 1024 * 1024) {
				return new DataResponse(['error' => $this->l10n->t('This JSON is too large to browse. Enter the Object path manually.')], 400);
			}
			// Do not return request headers, authentication, or other datasource metadata.
			return new DataResponse(['content' => $result['rawdata']]);
		} catch (\Throwable $e) {
			$this->logger->debug('Could not browse JSON data', ['exception' => $e]);
			return new DataResponse(['error' => $this->l10n->t('Could not load JSON data. Check the datasource settings.')], 400);
		}
	}

	/**
     * Get the data from a data source;
	 *
	 * @param int $datasourceId
	 * @param $datasetMetadata
	 * @param bool $forLiveReport Live reports can reuse cached data and expect numeric chart values.
	 * @return array
	 */
	#[NoAdminRequired]
	public function read(int $datasourceId, $datasetMetadata, bool $forLiveReport = true) {
		try {
			$datasource = $this->resolve($datasourceId);
		} catch (DatasourceBlockedException $e) {
			return ['error' => $e->getMessage(), 'data' => [], 'blocked' => true];
		} catch (\InvalidArgumentException $e) {
			return ['error' => $e->getMessage(), 'data' => []];
		}

		// Before 3.1 the link was a raw path. Only stored JSON settings are escaped.
		$link = $datasetMetadata['link'] ?? '';
		$storedOptions = str_starts_with($link, '{');
		$option = $storedOptions ? json_decode($link, true) : ['link' => $link];
		unset($option['cacheKey']);
		$option['user_id'] = $datasetMetadata['user_id'];
		if (isset($option['link']) && in_array($datasourceId, self::LOCAL_FILE_TYPES, true)) {
			if ($storedOptions) {
				foreach (['link', 'sheet'] as $field) {
					if (isset($option[$field])) {
						$option[$field] = htmlspecialchars_decode((string)$option[$field], ENT_NOQUOTES);
					}
				}
			}
			$option['link'] = $this->VariableService->replaceDatasourceText((string)$option['link']);
		}
		if ($forLiveReport && isset($datasetMetadata['cacheKey']) && $datasetMetadata['cacheKey'] !== '') {
			$option['cacheKey'] = $datasetMetadata['cacheKey'];
		}

		try {
			// read the data from the source
			$result = $datasource->readData($option);
			unset($result['blocked']); // Only a policy decision can suppress a scheduled failure.
			if (isset($result['cache']['notModified']) && $result['cache']['notModified'] === true) {
				return $result;
			}

			// if data source should be timestamped/snapshoted
			if (isset($option['timestamp']) && ($option['timestamp'] === 'true' || $option['timestamp'] === 'filename')) {
				$timestamp = $this->getDatasourceTimestamp($option);
				if ($timestamp === null) {
					return [
						'error' => $this->l10n->t('No valid timestamp found in datasource filename'),
						'data' => [],
						'status' => 'nodata',
					];
				}

				$result['data'] = array_map(function ($tag) use ($timestamp) {
					$columns = count($tag);
					if ($columns > 1) {
						// shift values by one dimension and stores date in second column
						return array($tag[$columns - 2], $timestamp, $tag[$columns - 1]);
					} else {
						// just return 2 columns if the original data only has one column
						return array($timestamp, $tag[$columns - 1]);
					}
				}, $result['data']);
			}

			\OCA\Analytics\Service\PanoramaFilterService::validateDimensions(
				$datasetMetadata['panoramaMappings'] ?? [], $result['dimensions'] ?? []
			);
			$originalFilterOptions = $datasetMetadata['filteroptions'] ?? null;
			if (isset($result['header']) && is_array($result['header'])) {
				$sourceHeader = array_values($result['header']);
				$result['sourceColumns'] = array_map(static function ($name, $index) use ($sourceHeader): array {
					return [
						'ref' => 'source:' . $index,
						'name' => (string)$name,
						'role' => $index === count($sourceHeader) - 1 ? 'measure' : 'dimension',
						'defaultAggregation' => 'sum',
					];
				}, $sourceHeader, array_keys($sourceHeader));
			}
			$datasetMetadata['filteroptions'] = $this->normalizeFilterOptionsForData(
				$originalFilterOptions,
				$result['header'] ?? []
			);
			if (is_string($originalFilterOptions)
				&& trim($originalFilterOptions) !== ''
				&& $datasetMetadata['filteroptions'] !== $originalFilterOptions) {
				// Return sanitized report options so callers can persist updated settings.
				$result['filteroptions'] = $datasetMetadata['filteroptions'];
			}

			// filter data
			// data sources have their dimension array with index numbers e.g. 0: test
			// not typed like internal storage with e.g. dimension1: test
			// due to this, we first need to filter because aggregation would alter the index numbers
			$result = $this->filterData($result, $datasetMetadata['filteroptions']);
			$preparedOptions = json_decode($datasetMetadata['filteroptions'], true);
			if (!isset($preparedOptions['transformations'])) {
				$csvImport = !$forLiveReport && in_array($datasourceId, [self::DATASET_TYPE_LOCAL_CSV, self::DATASET_TYPE_EXTERNAL_CSV], true);
				$result = $this->aggregateData($result, $datasetMetadata['filteroptions'], $csvImport);
			}

		} catch (NotFoundException $e) {
			$result = [
				// TRANSLATORS: %s is the missing file path, e.g. reports/sales.csv.
				'error' => $this->l10n->t('File not found: %s', [$option['link'] ?? '']),
				'data' => [],
				'status' => 'nodata',
			];
		} catch (\Error $e) {
			$result['error'] = $e->getMessage();
		}

		if (empty($result['data'])) {
			$result['status'] = 'nodata';
		}
		return $result;
	}

	private function getDatasourceTimestamp(array $option): ?string {
		if ($option['timestamp'] === 'true') {
			return gmdate('Y-m-d H:i:s') . 'Z';
		}

		$filename = basename((string)($option['file'] ?? $option['link'] ?? ''));
		return $this->parseTimestampFromFilename($filename);
	}

	private function parseTimestampFromFilename(string $filename): ?string {
		if (preg_match('/(?<!\d)(\d{10})(?!\d)/', $filename, $matches) === 1) {
			$date = (new \DateTimeImmutable('@' . $matches[1]))->setTimezone(new \DateTimeZone('UTC'));
			return $date->format('Y-m-d H:i:s') . 'Z';
		}

		if (preg_match('/(?<!\d)(\d{4})-(\d{2})-(\d{2})[_T ](\d{2})[:-](\d{2})[:-](\d{2})(?!\d)/', $filename, $matches) === 1) {
			return $this->formatParsedUtcTimestamp($matches[1], $matches[2], $matches[3], $matches[4], $matches[5], $matches[6]);
		}

		if (preg_match('/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/', $filename, $matches) === 1) {
			return $this->formatParsedUtcTimestamp($matches[1], $matches[2], $matches[3]);
		}

		if (preg_match('/(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/', $filename, $matches) === 1) {
			return $this->formatParsedUtcTimestamp($matches[1], $matches[2], $matches[3]);
		}

		return null;
	}

	private function formatParsedUtcTimestamp(string $year, string $month, string $day, string $hour = '00', string $minute = '00', string $second = '00'): ?string {
		if (!checkdate((int)$month, (int)$day, (int)$year)) {
			return null;
		}
		if ((int)$hour > 23 || (int)$minute > 59 || (int)$second > 59) {
			return null;
		}

		return sprintf('%04d-%02d-%02d %02d:%02d:%02dZ', $year, $month, $day, $hour, $minute, $second);
	}

	/**
	 * combine internal and registered data sources
	 * @param int|null $datasourceType
	 * @return array
	 */
	private function getDatasources(?int $datasourceType = null) {
		return $this->filterDisabledDatasources($this->getOwnDatasources($datasourceType) + $this->getRegisteredDatasources($datasourceType));
	}

	/**
	 * @param array $datasourceIndex
	 * @return array
	 */
	private function buildDatasourceIndex(array $datasourceIndex): array {
		$result = [];
		$datasources = [];
		$options = [];
		$reportTemplates = [];
		$icons = [];

		foreach ($datasourceIndex as $key => $class) {
			$datasources[$key] = $class->getName();
			$icons[$key] = $this->icons->resolve($class);
			$options[$key] = $class->getTemplate();
			if ($class instanceof IReportTemplateProvider) {
				$reportTemplates[$key] = $class->getReportTemplates();
			} else {
				$reportTemplates[$key] = [];
			}
		}

		$result['datasources'] = $datasources;
		$result['options'] = $options;
		$result['reportTemplates'] = $reportTemplates;
		// Keep the legacy empty catalogue and avoid serializing an empty map as a list.
		if ($icons !== []) {
			$result['icons'] = $icons;
		}

		return $result;
	}

	/**
	 * @param array $datasources
	 * @return array
	 */
	private function filterDisabledDatasources(array $datasources): array {
		$policy = $this->policy->current();
		return array_filter($datasources, static fn ($source, $id) => DatasourcePolicy::allows($policy, $id, $source::class), ARRAY_FILTER_USE_BOTH);
	}

	/** Discover the complete inventory without asking for user-specific options. */
	public function inventory(): array {
		$inventory = [];
		foreach ($this->getOwnDatasources() + $this->getRegisteredDatasources(strict: true) as $id => $source) {
			$inventory[$id] = [
				'id' => $id,
				'name' => $source->getName(),
				'class' => $source::class,
				'icon' => $this->icons->resolve($source),
			];
		}
		return $inventory;
	}

	public function assertAvailable(int $id): void {
		if (!in_array($id, [self::DATASET_TYPE_GROUP, self::DATASET_TYPE_INTERNAL_DB], true)) {
			$this->resolve($id);
		}
	}

	private function resolve(int $id): object {
		$source = $this->getOwnDatasources($id)[$id] ?? $this->getRegisteredDatasources($id)[$id] ?? null;
		if ($source === null) {
			throw new \InvalidArgumentException($this->l10n->t('The selected data source is unavailable'));
		}
		$policy = $this->policy->current();
		if (!DatasourcePolicy::allows($policy, $id, $source::class)) {
			if ($policy['mode'] === 'invalid') {
				throw new \InvalidArgumentException($this->l10n->t('Data source settings could not be read. Contact your administrator.'));
			}
			throw new DatasourceBlockedException($this->l10n->t('Your administrator has disabled this data source.'));
		}
		return $source;
	}

	/**
	 * map all internal data sources to their IDs
	 * @param int|null $datasourceType
	 * @return array
	 */
	private function getOwnDatasources(?int $datasourceType = null) {
		$dataSources = [];
		$serviceMapping = [
			self::DATASET_TYPE_GIT => $this->GithubService,
			self::DATASET_TYPE_LOCAL_CSV => $this->LocalCsvService,
			self::DATASET_TYPE_LOCAL_SPREADSHEET => $this->LocalSpreadsheetService,
			self::DATASET_TYPE_EXTERNAL_CSV => $this->ExternalCsvService,
			self::DATASET_TYPE_REGEX => $this->RegexService,
			self::DATASET_TYPE_EXTERNAL_JSON => $this->ExternalJsonService,
			self::DATASET_TYPE_LOCAL_JSON => $this->LocalJsonService,
		];

		if ($datasourceType !== null && isset($serviceMapping[$datasourceType])) {
			$dataSources[$datasourceType] = $serviceMapping[$datasourceType];
		} elseif ($datasourceType === null) {
			$dataSources = $serviceMapping;
		}

		return $dataSources;
	}

	/**
	 * map all registered data sources to their IDs
	 * @param int|null $datasourceType
	 * @return array
	 */
	private function getRegisteredDatasources(?int $datasourceType = null, bool $strict = false) {
		$dataSources = [];
		$event = new DatasourceEvent();
		$this->dispatcher->dispatchTyped($event);

		foreach ($event->getDataSources() as $class) {
			try {
				$source = \OC::$server->get($class);
				$uniqueId = '99' . $source->getId();
				if (!ctype_digit($uniqueId) || (string)(int)$uniqueId !== $uniqueId || isset($dataSources[$uniqueId])) {
					throw new \InvalidArgumentException('Invalid or duplicate data source ID: ' . $uniqueId);
				}
				if ($datasourceType === null || $datasourceType === (int)$uniqueId) {
					$dataSources[$uniqueId] = $source;
				}
			} catch (\Throwable $e) {
				$this->logger->error('Cannot initialize data source ' . $class, ['exception' => $e]);
				if ($strict) {
					throw $e;
				}
			}
		}
		return $dataSources;
	}

	/**
	 * apply the fiven filters to the hole result set
	 *
	 * @param $data
	 * @param $filter
	 * @return array
	 */
	private function filterData($data, $filter) {
		$options = json_decode($filter, true);
		if (isset($options['filter'])) {
			foreach ($this->groupFiltersByDimension($options['filter']) as $key => $filters) {
				$filtered = array();

				foreach ($data['data'] as $record) {
					if ($this->recordMatchesAnyFilter($record, $key, $filters)) {
						$filtered[] = $record;
					}
				}
				$data['data'] = $filtered;
			}
		}
		return $data;
	}

	private function groupFiltersByDimension(array $filters): array {
		$groups = [];
		foreach ($filters as $key => $value) {
			$dimension = $value['dimension'] ?? $key;
			$groups[$dimension][] = $value;
		}
		return $groups;
	}

	private function recordMatchesAnyFilter(array $record, $key, array $filters): bool {
		$hasPositiveFilter = false;
		$matchesPositiveFilter = false;

		foreach ($filters as $value) {
			$filterValue = $value['value'];
			$filterValueNoQuotes = trim($value['value'], "'");
			$filterOption = $value['option'];

			if ($filterOption === 'NOTLIKE') {
				if ($this->matchesLikeFilter($record[$key], $filterValueNoQuotes)) {
					return false;
				}
				continue;
			}

			if ($filterOption === 'IN' || $filterOption === 'NOTIN') {
				preg_match_all("/\\s*'(?:[^'\\\\]|\\\\.)*'|[^,;]+/", $filterValue, $matches);
				$valuesArray = array_map(function($v) {
					return trim($v, " '");
				}, $matches[0]);

				if ($filterOption === 'NOTIN') {
					if (in_array($record[$key], $valuesArray)) {
						return false;
					}
					continue;
				}
				$hasPositiveFilter = true;
				if (in_array($record[$key], $valuesArray)) {
					$matchesPositiveFilter = true;
				}
				continue;
			}

			$hasPositiveFilter = true;

			if (($filterOption === 'EQ' && $record[$key] === $filterValueNoQuotes) || ($filterOption === 'GT' && $record[$key] > $filterValueNoQuotes) || ($filterOption === 'LT' && $record[$key] < $filterValueNoQuotes) || ($filterOption === 'LIKE' && $this->matchesLikeFilter($record[$key], $filterValueNoQuotes))) {
				$matchesPositiveFilter = true;
			}
		}

		return !$hasPositiveFilter || $matchesPositiveFilter;
	}

	private function matchesLikeFilter($value, string $filterValue): bool {
		$value = (string)$value;
		if (strpbrk($filterValue, '*?') === false) {
			return strpos($value, $filterValue) !== false;
		}

		$pattern = '/^' . str_replace(['\\*', '\\?'], ['.*', '.'], preg_quote($filterValue, '/')) . '$/u';
		return preg_match($pattern, $value) === 1;
	}

	private function aggregateData($data, $filter, bool $csvImport = false) {
		$options = json_decode($filter, true);
		if (!is_array($options)) {
			$options = [];
		}

		$header = isset($data['header']) && is_array($data['header']) ? $data['header'] : [];
		$dimensionCount = max(count($header) - 1, 0);
		$hiddenDrilldownIndices = $this->getHiddenDrilldownIndices($options, $dimensionCount);
		if (!empty($hiddenDrilldownIndices)) {
			$data = $this->removeColumnsByIndex($data, $hiddenDrilldownIndices);
		}

		if (!$this->shouldAggregate($options)) {
			return $data;
		}

		return $this->aggregateRows($data, $csvImport);
	}

	private function normalizeFilterOptionsForData($filterOptions, array $header): string {
		if (!is_string($filterOptions) || trim($filterOptions) === '') {
			return '{}';
		}

		$options = json_decode($filterOptions, true);
		if (!is_array($options)) {
			return '{}';
		}

		if (isset($options['drilldown']) && is_array($options['drilldown'])) {
			$dimensionCount = max(count($header) - 1, 0);
			$validDrilldown = [];
			foreach ($options['drilldown'] as $index => $hidden) {
				$drilldownIndex = filter_var($index, FILTER_VALIDATE_INT);
				if ($drilldownIndex === false || $drilldownIndex < 0 || $drilldownIndex >= $dimensionCount) {
					continue;
				}
				$validDrilldown[(string)$drilldownIndex] = $hidden;
			}

			if (empty($validDrilldown)) {
				unset($options['drilldown']);
			} else {
				$options['drilldown'] = $validDrilldown;
			}
		}

		return $this->encodeFilterOptions($options);
	}

	private function getHiddenDrilldownIndices(array $options, int $dimensionCount): array {
		if (!isset($options['drilldown']) || !is_array($options['drilldown'])) {
			return [];
		}

		$hiddenIndices = [];
		foreach ($options['drilldown'] as $index => $hidden) {
			$drilldownIndex = filter_var($index, FILTER_VALIDATE_INT);
			if ($drilldownIndex === false || $drilldownIndex < 0 || $drilldownIndex >= $dimensionCount) {
				continue;
			}
			if ($hidden === false || $hidden === 'false' || $hidden === 0 || $hidden === '0') {
				$hiddenIndices[] = $drilldownIndex;
			}
		}

		return $hiddenIndices;
	}

	private function removeColumnsByIndex(array $data, array $indices): array {
		rsort($indices, SORT_NUMERIC);

		foreach ($indices as $removeIndex) {
			if (isset($data['header']) && is_array($data['header'])) {
				unset($data['header'][$removeIndex]);
			}

			if (!isset($data['data']) || !is_array($data['data'])) {
				continue;
			}

			foreach ($data['data'] as $rowIndex => $row) {
				if (!is_array($row)) {
					continue;
				}

				unset($row[$removeIndex]);
				$data['data'][$rowIndex] = array_values($row);
			}
		}

		if (isset($data['header']) && is_array($data['header'])) {
			$data['header'] = array_values($data['header']);
		}

		return $data;
	}

	private function shouldAggregate(array $options): bool {
		if (!array_key_exists('aggregate', $options)) {
			// Default behavior: aggregate unless explicitly disabled.
			return true;
		}

		$value = $options['aggregate'];
		return !($value === false || $value === 'false' || $value === 0 || $value === '0');
	}

	private function aggregateRows(array $data, bool $csvImport): array {
		if (!isset($data['data']) || !is_array($data['data']) || empty($data['data'])) {
			return $data;
		}

		$aggregatedData = [];
		$groupDimensions = [];

		foreach ($data['data'] as $row) {
			if (!is_array($row) || empty($row)) {
				continue;
			}

			$row = array_values($row);
			$value = array_pop($row);
			// Keep the existing string normalization without using dimension content as a delimiter.
			$dimensions = array_map('strval', $row);
			$key = serialize($dimensions);
			$groupDimensions[$key] = $dimensions;

			if (!isset($aggregatedData[$key])) {
				$aggregatedData[$key] = 0;
			}

			if (is_numeric($value)) {
				$aggregatedData[$key] = $csvImport && is_numeric($aggregatedData[$key])
					? CsvNumberFormat::add($aggregatedData[$key], $value)
					: $aggregatedData[$key] + $value;
			} elseif ($value !== null && $value !== '') {
				$aggregatedData[$key] = $value;
			}
		}

		if (empty($aggregatedData)) {
			$data['data'] = [];
			return $data;
		}

		$result = [];
		foreach ($aggregatedData as $aKey => $aValue) {
			if ($groupDimensions[$aKey] === []) {
				if (!isset($data['header']) || !is_array($data['header'])) {
					$data['header'] = [''];
				} else {
					array_unshift($data['header'], '');
				}
				$result[] = [$this->l10n->t('Total'), $aValue];
			} else {
				$components = $groupDimensions[$aKey];
				$result[] = array_merge($components, [$aValue]);
			}
		}
		$data['data'] = $result;
		return $data;
	}

	private function encodeFilterOptions(array $options): string {
		if (empty($options)) {
			return '{}';
		}

		$encoded = json_encode($options);
		return $encoded === false ? '{}' : $encoded;
	}
}

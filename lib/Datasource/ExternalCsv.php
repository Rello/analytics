<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Datasource;

use OCA\Analytics\Security\ExternalHttpClient;
use OCP\IL10N;
use Psr\Log\LoggerInterface;
use OCA\Analytics\Service\VariableService;

class ExternalCsv implements IDatasource
{
    private const CACHE_TTL_SECONDS = 30;

    private $logger;
    private $userId;
    private $l10n;
    private $VariableService;
	private ExternalHttpClient $httpClient;

    public function __construct(
        $userId,
        IL10N $l10n,
        LoggerInterface $logger,
		VariableService $VariableService,
		ExternalHttpClient $httpClient,
    )
    {
        $this->userId = $userId;
        $this->l10n = $l10n;
        $this->logger = $logger;
        $this->VariableService = $VariableService;
		$this->httpClient = $httpClient;
    }

    /**
     * @return string Display Name of the data source
     */
    public function getName(): string
    {
        return $this->l10n->t('External') . ': CSV';
    }

    /**
     * @return int digit unique data source id
     */
    public function getId(): int
    {
        return 4;
    }

    /**
     * @return array available options of the data source
     */
    public function getTemplate(): array
    {
        $template = array();
        $template[] = ['id' => 'link', 'name' => $this->l10n->t('External URL'), 'placeholder' => 'url'];
        $template[] = ['id' => 'hasHeader', 'name' => $this->l10n->t('Header row'), 'placeholder' => 'true-' . $this->l10n->t('Yes').'/false-'.$this->l10n->t('No'), 'type' => 'valueList'];
        $template[] = ['id' => 'offset', 'name' => $this->l10n->t('Ignore leading rows'), 'placeholder' => $this->l10n->t('Number of rows'), 'type' => 'number'];
        $template[] = ['id' => 'columns', 'name' => $this->l10n->t('Select columns'), 'placeholder' => $this->l10n->t('e.g. 1,2,4 or leave empty'), 'type' => 'columnPicker'];
        $template[] = CsvNumberFormat::getTemplate($this->l10n);
        return $template;
    }

    /**
     * Read the Data
     * @param $option
     * @return array available options of the data source
     */
    public function readData($option): array
    {
        $cache = $this->getCacheMetadata($option);
        if ($cache['notModified'] === true) {
            return [
                'header' => [],
                'dimensions' => [],
                'data' => [],
                'rawdata' => null,
                'error' => 0,
                'cache' => $cache,
            ];
        }

        $url = htmlspecialchars_decode($option['link'], ENT_NOQUOTES);
		$response = $this->httpClient->request($url, 'GET', [
			'User-Agent' => 'Nextcloud Analytics',
		]);
		if ($response['error'] !== null) {
            return [
                'header' => [],
                'dimensions' => [],
                'data' => [],
				'error' => $response['error'],
                'cache' => $cache,
            ];
        }
		$curlResult = $response['body'];
		$http_code = $response['status'];
		if ($curlResult === '') {
			return ['header' => [], 'dimensions' => [], 'data' => [], 'rawdata' => '', 'error' => 'External response is empty', 'cache' => $cache];
		}

        $rows = str_getcsv($curlResult, "\n");

        // remove x number of rows from the beginning
        if (isset($option['offset']) and is_numeric($option['offset'])) {
            $rows = array_slice($rows, $option['offset']);
        }

        $selectedColumns = array();
        if (isset($option['columns']) && strlen($option['columns']) > 0) {
            $selectedColumns = str_getcsv($option['columns'], ',');
        }

        // get the delimiter by reading the first row
        $delimiter = $this->detectDelimiter($rows[0]);

        // the first row will define the column headers, even if it is not a real header
        // trim removes any leading or ending spaces
        $header = array_map('trim', str_getcsv($rows[0], $delimiter));

        // if the data has a real header, remove the first row
        if (!isset($option['hasHeader']) or $option['hasHeader'] !== 'false') {
            $rows = array_slice($rows, 1);
        }

        $parseCell = CsvNumberFormat::cellParser($option);
        $data = array();
        if (count($selectedColumns) !== 0) {
            // if only a subset of columns or fixed column values are set, they are replaced here
            $header = $this->minimizeRow($selectedColumns, $header);
            foreach ($rows as $row) {
                $data[] = $this->minimizeRow($selectedColumns, array_map($parseCell, str_getcsv($row, $delimiter)));
            }
        } else {
            foreach ($rows as $row) {
                $data[] = array_map($parseCell, str_getcsv($row, $delimiter));
            }
        }
        unset($rows);
        
        return [
            'header' => $header,
            'dimensions' => array_slice($header, 0, count($header) - 1),
            'data' => $data,
            'rawdata' => $curlResult,
            'error' => ($http_code>=200 && $http_code<300) ? 0 : 'HTTP response code: '.$http_code,
            'cache' => $cache,
        ];
    }

    private function getCacheMetadata($option): array
    {
        $currentCacheKey = 'csv-' . (string)floor(time() / self::CACHE_TTL_SECONDS);
        $clientCacheKey = isset($option['cacheKey']) ? trim((string)$option['cacheKey'], '"') : '';

        return [
            'cacheable' => true,
            'key' => $currentCacheKey,
            'notModified' => ($clientCacheKey !== '' && $clientCacheKey === $currentCacheKey),
        ];
    }

    private function minimizeRow($selectedColumns, $row)
    {
        $rowMinimized = array();
        foreach ($selectedColumns as $selectedColumn) {
            if (is_numeric($selectedColumn)) {
                $rowMinimized[] = $row[$selectedColumn - 1];
            } else {
                // if columns contain replacement variables, they are processed here
                $rowMinimized[] = $this->VariableService->replaceDatasourceColumns($selectedColumn);
             }
        }
        return $rowMinimized;
    }

    private function detectDelimiter($data)
    {
        $delimiters = ["\t", ";", "|", ","];
        $data_2 = array();
        $delimiter = $delimiters[0];
        foreach ($delimiters as $d) {
            //$firstRow = str_getcsv($data, "\n")[0];
            $data_1 = str_getcsv($data, $d);
            if (sizeof($data_1) > sizeof($data_2)) {
                $delimiter = $d;
                $data_2 = $data_1;
            }
        }
        return $delimiter;
    }
}

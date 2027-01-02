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

        return (new CsvParser($this->VariableService))->parse($curlResult, $option) + [
            'rawdata' => $curlResult,
            'error' => ($http_code >= 200 && $http_code < 300) ? 0 : 'HTTP response code: ' . $http_code,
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
}

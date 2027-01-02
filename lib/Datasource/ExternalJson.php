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

class ExternalJson implements IDatasource
{
    private const CACHE_TTL_SECONDS = 30;

    private LoggerInterface $logger;
    private IL10N $l10n;
	private ExternalHttpClient $httpClient;

    public function __construct(
        IL10N           $l10n,
		LoggerInterface $logger,
		ExternalHttpClient $httpClient,
    )
    {
        $this->l10n = $l10n;
        $this->logger = $logger;
		$this->httpClient = $httpClient;
    }

    /**
     * @return string Display Name of the data source
     */
    public function getName(): string
    {
        return $this->l10n->t('External') . ': JSON';
    }

    /**
     * @return int digit unique data source id
     */
    public function getId(): int
    {
        return 6;
    }

    /**
     * @return array available options of the data source
     */
    public function getTemplate(): array
    {
        $template = array();
        $template[] = ['id' => 'url', 'name' => 'URL', 'placeholder' => 'url'];
        $template[] = [
            'id' => 'method',
            'name' => $this->l10n->t('HTTP method'),
            'placeholder' => 'GET/POST/-' . $this->l10n->t('Default (GET)'),
            'type' => 'valueList',
        ];
        // TRANSLATORS: JSON datasource setting: path to the nested object or array from which data is extracted.
        $template[] = ['id' => 'path', 'name' => $this->l10n->t('Object path'), 'placeholder' => 'x/y/z'];
        $template[] = ['id' => 'section', 'name' => $this->l10n->t('More options'), 'type' => 'section'];
        $template[] = ['id' => 'content-type', 'name' => 'Header Content-Type', 'placeholder' => 'application/json'];
        $template[] = ['id' => 'customHeaders', 'name' => 'Custom headers', 'placeholder' => 'key: value,key: value'];
        $template[] = ['id' => 'auth', 'name' => $this->l10n->t('Authentication'), 'placeholder' => 'User:Password'];
        $template[] = ['id' => 'body', 'name' => 'Request body', 'placeholder' => ''];
        $template[] = ['id' => 'timestamp', 'name' => $this->l10n->t('Timestamp of data load'), 'placeholder' => 'true-' . $this->l10n->t('Yes') . '/false-' . $this->l10n->t('No'), 'type' => 'valueList'];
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

        $url = htmlspecialchars_decode($option['url'], ENT_NOQUOTES);
		$auth = (string)($option['auth'] ?? '');
		$method = ($option['method'] ?? 'GET') === 'POST' ? 'POST' : 'GET';
		$contentType = !empty($option['content-type']) ? (string)$option['content-type'] : 'application/json';
        $data = array();
        $http_code = '';
		$headers = $this->parseHeaders((string)($option['customHeaders'] ?? ''));
		$headers['OCS-APIRequest'] = 'true';
		$headers['Content-Type'] = $contentType;
		$response = $this->httpClient->request(
			$url,
			$method,
			$headers,
			isset($option['body']) && $option['body'] !== '' ? (string)$option['body'] : null,
			(string)$auth,
		);
		$rawResult = $response['body'];
		$http_code = $response['status'];
		if ($response['error'] !== null) {
			return ['header' => [], 'dimensions' => [], 'data' => [], 'error' => $response['error'], 'cache' => $cache];
		}

		$return = (new JsonParser())->parse($option['path'] ?? '', $rawResult);
		$return['rawdata'] = $rawResult;
		$return['URL'] = $url;
		$return['error'] = ($http_code >= 200 && $http_code < 300) ? 0 : 'HTTP response code: ' . $http_code;
		$return['cache'] = $cache;

		return $return;
	}

	/** @return array<string, string> */
	private function parseHeaders(string $customHeaders): array {
		$headers = [];
		foreach (explode(',', $customHeaders) as $header) {
			if (trim($header) === '') {
				continue;
			}
			[$name, $value] = array_pad(explode(':', $header, 2), 2, '');
			$headers[trim($name)] = trim($value);
		}
		return $headers;
	}

	private function getCacheMetadata($option): array {
		$currentCacheKey = 'json-' . (string)floor(time() / self::CACHE_TTL_SECONDS);
		$clientCacheKey = isset($option['cacheKey']) ? trim((string)$option['cacheKey'], '"') : '';

		return [
			'cacheable' => true,
			'key' => $currentCacheKey,
			'notModified' => ($clientCacheKey !== '' && $clientCacheKey === $currentCacheKey),
		];
	}
}

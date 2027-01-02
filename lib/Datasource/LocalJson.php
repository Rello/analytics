<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Datasource;

use OCP\Files\IRootFolder;
use OCP\IL10N;
use Psr\Log\LoggerInterface;

class LocalJson implements IDatasource {
	private $rootFolder;
	private LoggerInterface $logger;
	private IL10N $l10n;

	public function __construct(
		IL10N           $l10n,
		IRootFolder     $rootFolder,
		LoggerInterface $logger
	) {
		$this->l10n = $l10n;
		$this->rootFolder = $rootFolder;
		$this->logger = $logger;
	}

	/**
         * @return string Display Name of the data source
	 */
	public function getName(): string {
		return $this->l10n->t('Nextcloud Files') . ': JSON';
	}

	/**
         * @return int digit unique data source id
	 */
	public function getId(): int {
		return 2;
	}

	/**
         * @return array available options of the data source
	 */
	public function getTemplate(): array {
		$template = array();
		$template[] = [
			'id' => 'link',
			'name' => $this->l10n->t('File'),
			'placeholder' => $this->l10n->t('File'),
			'type' => 'filePicker',
			'allowTextVariables' => true
		];
		// TRANSLATORS: JSON datasource setting: path to the nested object or array from which data is extracted.
		$template[] = ['id' => 'path', 'name' => $this->l10n->t('Object path'), 'placeholder' => 'x/y/z'];
		$template[] = [
			'id' => 'timestamp',
			'name' => $this->l10n->t('Timestamp of data load'),
			'placeholder' => 'false-' . $this->l10n->t('No') . '/true-' . $this->l10n->t('Current time') . '/filename-' . $this->l10n->t('From filename'),
			'type' => 'valueList'
		];
		return $template;
	}

	/**
	 * Read the Data
	 * @param $option
	 * @return array available options of the data source
	 */
	public function readData($option): array {
		$file = $this->rootFolder->getUserFolder($option['user_id'])->get($option['link']);
		$cache = $this->getCacheMetadata($option, $file->getMTime());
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

		$rawResult = $file->getContent();

		$return = (new JsonParser())->parse($option['path'] ?? '', $rawResult);
		$return['rawdata'] = $rawResult;
		$return['error'] = 0;
		$return['cache'] = $cache;

		return $return;
	}

	private function getCacheMetadata(array $option, int $mtime): array {
		$currentCacheKey = 'ljson-' . md5($option['link'] . '|' . $mtime);
		$clientCacheKey = isset($option['cacheKey']) ? trim((string)$option['cacheKey'], '"') : '';

		return [
			'cacheable' => true,
			'key' => $currentCacheKey,
			'notModified' => ($clientCacheKey !== '' && $clientCacheKey === $currentCacheKey),
		];
	}
}

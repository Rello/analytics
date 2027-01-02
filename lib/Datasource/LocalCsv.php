<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Datasource;

use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\IL10N;
use Psr\Log\LoggerInterface;
use OCA\Analytics\Service\VariableService;

class LocalCsv implements IDatasource
{
    private $logger;
    private $rootFolder;
    private $userId;
    private $l10n;
    private $VariableService;

    public function __construct(
        $userId,
        IL10N $l10n,
        LoggerInterface $logger,
        IRootFolder $rootFolder,
        VariableService $VariableService
    )
    {
        $this->userId = $userId;
        $this->l10n = $l10n;
        $this->logger = $logger;
        $this->rootFolder = $rootFolder;
        $this->VariableService = $VariableService;
    }

    /**
     * @return string Display Name of the data source
     */
    public function getName(): string
    {
        return $this->l10n->t('Nextcloud Files') . ': CSV';
    }

    /**
     * @return int digit unique data source id
     */
    public function getId(): int
    {
        return 1;
    }

    /**
     * @return array available options of the data source
     */
    public function getTemplate(): array
    {
        $template = array();
        $template[] = ['id' => 'link', 'name' => $this->l10n->t('File'), 'placeholder' => $this->l10n->t('File'), 'type' => 'filePicker', 'allowTextVariables' => true];
        $template[] = ['id' => 'hasHeader', 'name' => $this->l10n->t('Header row'), 'placeholder' => 'true-' . $this->l10n->t('Yes').'/false-'.$this->l10n->t('No'), 'type' => 'valueList'];
        $template[] = ['id' => 'offset', 'name' => $this->l10n->t('Ignore leading rows'), 'placeholder' => $this->l10n->t('Number of rows'), 'type' => 'number'];
        $template[] = ['id' => 'columns', 'name' => $this->l10n->t('Select columns'), 'placeholder' => $this->l10n->t('e.g. 1,2,4 or leave empty'), 'type' => 'columnPicker'];
        $template[] = CsvNumberFormat::getTemplate($this->l10n);
        $template[] = ['id' => 'timestamp', 'name' => $this->l10n->t('Timestamp of data load'), 'placeholder' => 'false-' . $this->l10n->t('No') . '/true-' . $this->l10n->t('Current time') . '/filename-' . $this->l10n->t('From filename'), 'type' => 'valueList'];
        return $template;
    }

    /**
     * Read the Data
     * @param $option
     * @return array available options of the data source
     * @throws NotFoundException
     * @throws \OCP\Files\NotPermittedException
     */
    public function readData($option): array
    {
        $error = 0;
        $file = $this->rootFolder->getUserFolder($option['user_id'])->get($option['link']);
        $cache = $this->getCacheMetadata($option, $file->getMTime());
        if ($cache['notModified'] === true) {
            return [
                'header' => [],
                'dimensions' => [],
                'data' => [],
                'error' => $error,
                'cache' => $cache,
            ];
        }

        return (new CsvParser($this->VariableService))->parse($file->getContent(), $option, padSingleColumn: true)
            + ['error' => 0, 'cache' => $cache];
    }

    private function getCacheMetadata(array $option, int $mtime): array
    {
        $currentCacheKey = 'lcsv-' . md5($option['link'] . '|' . $mtime);
        $clientCacheKey = isset($option['cacheKey']) ? trim((string)$option['cacheKey'], '"') : '';

        return [
            'cacheable' => true,
            'key' => $currentCacheKey,
            'notModified' => ($clientCacheKey !== '' && $clientCacheKey === $currentCacheKey),
        ];
    }
}

<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Controller;

use OCA\Analytics\Service\DatasourcePolicy;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\DataResponse;
use OCP\IL10N;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

class AdminSettingsController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private DatasourceController $datasources,
		private DatasourcePolicy $policy,
		private IL10N $l10n,
		private LoggerInterface $logger,
	) {
		parent::__construct($appName, $request);
	}

	public function index(): DataResponse {
		try {
			return $this->state($this->datasources->inventory());
		} catch (\Throwable $e) {
			return $this->discoveryError($e);
		}
	}

	public function update(): DataResponse {
		$input = $this->request->getParams();
		unset($input['_route']);
		$mode = $input['mode'] ?? null;
		$selected = $input['allowed'] ?? null;
		if (count($input) !== 2 || !in_array($mode, ['all', 'review'], true)
			|| !is_array($selected) || !array_is_list($selected) || ($mode === 'all' && $selected !== [])) {
			return new DataResponse(['error' => $this->l10n->t('Invalid data source settings.')], 400);
		}

		try {
			$inventory = $this->datasources->inventory();
		} catch (\Throwable $e) {
			return $this->discoveryError($e);
		}
		$allowed = [];
		foreach ($selected as $pair) {
			$id = $pair['id'] ?? null;
			if (!is_array($pair) || count($pair) !== 2 || !is_int($id) || !is_string($pair['class'] ?? null) || isset($allowed[$id])) {
				return new DataResponse(['error' => $this->l10n->t('Invalid data source selection.')], 400);
			}
			if (($inventory[$id]['class'] ?? null) !== $pair['class']) {
				return new DataResponse(['error' => $this->l10n->t('A selected data source changed or disappeared. Reload the page and review your selection.')], 409);
			}
			$allowed[$id] = $pair['class'];
		}

		try {
			$this->policy->save($mode, $allowed);
		} catch (\Throwable $e) {
			$this->logger->error('Could not save Analytics data source settings', ['exception' => $e]);
			return new DataResponse(['error' => $this->l10n->t('Could not save data source settings.')], 500);
		}
		return $this->state($inventory);
	}

	private function state(array $inventory): DataResponse {
		$policy = $this->policy->current();
		$sources = [];
		foreach ($inventory as $id => $source) {
			$sources[] = $source + ['allowed' => DatasourcePolicy::allows($policy, $id, $source['class'])];
		}
		return new DataResponse(['mode' => $policy['mode'], 'legacy' => $policy['legacy'], 'sources' => $sources]);
	}

	private function discoveryError(\Throwable $e): DataResponse {
		$this->logger->error('Could not discover Analytics data sources', ['exception' => $e]);
		return new DataResponse(['error' => $this->l10n->t('Could not load all data sources. Reload the page and try again.')], 503);
	}
}

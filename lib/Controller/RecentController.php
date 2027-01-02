<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Controller;

use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\PanoramaMapper;
use OCA\Analytics\Db\ReportMapper;
use OCA\Analytics\Service\ShareService;
use OCA\Analytics\Service\VariableService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IConfig;
use OCP\IRequest;

class RecentController extends Controller {
	private const LIMIT = 5;
	private const KEY = 'recentlyOpened';

	public function __construct(
		string $appName,
		IRequest $request,
		private string $userId,
		private IConfig $config,
		private ReportMapper $reports,
		private PanoramaMapper $panoramas,
		private DatasetMapper $datasets,
		private ShareService $shares,
		private VariableService $variables,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	public function index(): DataResponse {
		$items = [];
		$shared = [];
		foreach ($this->keys() as $key) {
			[$type, $id] = explode(':', $key);
			$item = $this->resolve($type, (int)$id, $shared);
			if ($item !== null) {
				$items[] = [
					'item_type' => $type,
					'id' => (int)$id,
					'name' => $this->variables->replaceTextVariables($item)['name'],
				];
			}
		}
		return new DataResponse($items);
	}

	#[NoAdminRequired]
	public function record(string $itemType, int $id): DataResponse {
		if ($id <= 0 || $this->resolve($itemType, $id) === null) {
			return new DataResponse(false, 404);
		}

		$keys = $this->keys();
		$key = $itemType . ':' . $id;
		if (($keys[0] ?? null) !== $key) {
			$recent = array_slice(array_unique([$key, ...$keys]), 0, self::LIMIT);
			$this->config->setUserValue($this->userId, $this->appName, self::KEY, json_encode($recent, JSON_THROW_ON_ERROR));
		}
		return new DataResponse(true);
	}

	/** @return list<string> */
	private function keys(): array {
		$value = $this->config->getUserValue($this->userId, $this->appName, self::KEY, '[]');
		$keys = json_decode($value);
		if (!is_array($keys)) {
			return [];
		}
		$keys = array_filter($keys, static fn ($key) => is_string($key) && preg_match('/^(report|panorama|dataset):[1-9][0-9]*$/D', $key));
		return array_slice(array_unique($keys), 0, self::LIMIT);
	}

	// Match navigation visibility. A report embedded in a shared panorama alone is not a standalone share.
	private function resolve(string $type, int $id, array &$shared = []): ?array {
		$item = match ($type) {
			ShareService::SHARE_ITEM_TYPE_REPORT => $this->reports->readOwn($id),
			ShareService::SHARE_ITEM_TYPE_PANORAMA => $this->panoramas->readOwn($id),
			ShareService::SHARE_ITEM_TYPE_DATASET => $this->datasets->readOwn($id),
			default => null,
		};
		if (!$item && in_array($type, [ShareService::SHARE_ITEM_TYPE_REPORT, ShareService::SHARE_ITEM_TYPE_PANORAMA], true)) {
			$shared[$type] ??= array_column($this->shares->getSharedItems($type), null, 'id');
			$item = $shared[$type][$id] ?? null;
		}
		return $item && (int)$item['type'] !== DatasourceController::DATASET_TYPE_GROUP ? $item : null;
	}
}

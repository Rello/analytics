<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Service;

use OCA\Analytics\Datasource\IDatasourceIconProvider;
use OCP\App\IAppManager;
use OCP\IURLGenerator;

class DatasourceIconResolver {
	private const BUILTIN_NAMESPACE = 'OCA\\Analytics\\Datasource\\';

	public function __construct(
		private IURLGenerator $urls,
		private IAppManager $apps,
	) {
	}

	public function resolve(object $source): string {
		if ($source instanceof IDatasourceIconProvider) {
			try {
				$icon = $source->getIcon();
				if (preg_match('~^/(?!/)[^\x00-\x1f\\\\]+$~Du', $icon)) {
					return $icon;
				}
			} catch (\Throwable) {
				// A broken optional override must not prevent provider discovery.
			}
		}

		try {
			$class = $source::class;
			if (str_starts_with($class, self::BUILTIN_NAMESPACE)) {
				$name = strtolower(substr($class, strlen(self::BUILTIN_NAMESPACE)));
				return $this->urls->imagePath('analytics', 'datasources/' . $name . '.svg');
			}

			// Nextcloud 34 added the namespace lookup. Older providers need no changes.
			if (method_exists($this->apps, 'getAppFromNamespace')) {
				$appId = $this->apps->getAppFromNamespace($class);
				if ($appId !== null) {
					$icon = $this->apps->getAppIcon($appId);
					if ($icon !== null) {
						return $icon;
					}
				}
			}
		} catch (\RuntimeException) {
			// imagePath() throws if the image is missing.
		}

		return $this->urls->imagePath('analytics', 'dataset.svg');
	}
}

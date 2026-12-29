<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Sections;

use OCP\IL10N;
use OCP\IURLGenerator;
use OCP\Settings\IIconSection;

class Admin implements IIconSection {
	public function __construct(private IL10N $l10n, private IURLGenerator $urls) {
	}

	public function getID(): string {
		return 'analytics';
	}

	public function getName(): string {
		// TRANSLATORS: Name of the Analytics app in administration settings.
		return $this->l10n->t('Analytics');
	}

	public function getIcon(): string {
		return $this->urls->imagePath('analytics', 'app-dark.svg');
	}

	public function getPriority(): int {
		return 90;
	}
}

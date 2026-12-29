<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Settings;

use OCP\AppFramework\Http\TemplateResponse;
use OCP\Settings\ISettings;

class Usage implements ISettings {
	public function getForm(): TemplateResponse {
		return new TemplateResponse('analytics', 'admin-usage', [], '');
	}

	public function getSection(): string {
		return 'analytics';
	}

	public function getPriority(): int {
		return 20;
	}
}

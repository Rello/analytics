<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Datasource;

/** Optional override for data sources with their own monochrome icon. */
interface IDatasourceIconProvider {
	/** Return a root-relative image path from IURLGenerator::imagePath(). */
	public function getIcon(): string;
}

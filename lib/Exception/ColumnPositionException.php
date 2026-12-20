<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Exception;

final class ColumnPositionException extends \InvalidArgumentException {
	public function __construct(string $message, public readonly int $columnCount) {
		parent::__construct($message);
	}
}

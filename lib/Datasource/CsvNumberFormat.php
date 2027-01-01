<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Datasource;

use OCA\Analytics\Storage\DecimalMath;
use OCP\IL10N;

final class CsvNumberFormat {
	public static function getTemplate(IL10N $l10n): array {
		return [
			'id' => 'numberFormat',
			'name' => $l10n->t('Input number format'),
			'type' => 'valueList',
			// TRANSLATORS: Keep the original number format of the CSV file.
			'placeholder' => 'default-' . $l10n->t('Default')
				. '/comma-' . $l10n->t('Decimal comma') . ' (1.234,56)'
				. '/dot-' . $l10n->t('Decimal point') . ' (1,234.56)',
		];
	}

	public static function cellParser(array $options): callable {
		$format = $options['numberFormat'] ?? null;
		if ($format !== 'comma' && $format !== 'dot') {
			return 'trim';
		}

		return static function (?string $cell) use ($format): string {
			$value = trim($cell ?? '');
			if (strpbrk($value, ',.') === false) {
				return $value;
			}

			// Check the whole field in one notation before removing grouping separators.
			// Preserve leading-zero identifiers and never round through a float.
			$number = $format === 'comma' ? strtr($value, ',.', '.,') : $value;
			if (!preg_match('/^[+-]?(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?$/D', $number)) {
				return $value;
			}
			return str_replace(',', '', $number);
		};
	}

	/** Keep the first value exact and round only after the group has been summed. */
	public static function add(int|string $total, int|string $value): int|string {
		$value = trim((string)$value);
		// CSV also accepts scientific notation and values such as ".5" or "5.".
		if (!preg_match('/^[+-]?\d+(?:\.\d+)?$/D', $value)) {
			$value = DecimalMath::expand($value);
		}
		$result = $total === 0 ? $value : DecimalMath::add((string)$total, $value);
		return (string)(int)$result === $result ? (int)$result : $result;
	}
}

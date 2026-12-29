<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Storage;

final class ClassicDecimal {
	/** Normalize DECIMAL(30,10) without passing decimal strings through a float. */
	public static function normalize(mixed $value, bool $round = true): string|false {
		if (!is_string($value) && !is_int($value) && !is_float($value)) {
			return false;
		}
		if (is_float($value) && !is_finite($value)) {
			return false;
		}
		$text = is_float($value) ? json_encode($value, JSON_THROW_ON_ERROR) : trim((string)$value);
		// A single separator is decimal. Only strip unambiguous groups in localized input.
		if (preg_match('/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+|,\d{3})$/D', $text)) {
			$text = str_replace(',', '', $text);
		} elseif (preg_match('/^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+|\.\d{3})$/D', $text)) {
			$text = str_replace('.', '', $text);
		}
		$text = str_replace(',', '.', $text);
		if (!preg_match('/^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/D', $text, $parts)) {
			return false;
		}
		$digits = $parts[2] . ($parts[3] ?? '');
		if ($digits === '') {
			return false;
		}
		$significant = ltrim($digits, '0');
		if ($significant === '') {
			return '0.00';
		}

		// Work in units of 10^-10. Bound the shift before allocating any padding.
		$length = strlen($parts[2]) - (strlen($digits) - strlen($significant)) + 10 + (int)($parts[4] ?? 0);
		if ($length > 30) {
			return false;
		}
		if ($length < 0) {
			return $round ? '0.00' : false;
		}
		if (!$round && rtrim(substr($significant, $length), '0') !== '') {
			return false;
		}
		$units = str_pad(substr($significant, 0, $length), $length, '0');
		// Round half away from zero, carrying through any trailing nines.
		if (($significant[$length] ?? '0') >= '5') {
			$prefix = rtrim($units, '9');
			$units = $prefix === '' ? '1' . str_repeat('0', $length)
				: str_pad(substr($prefix, 0, -1) . ((int)substr($prefix, -1) + 1), $length, '0');
			if (strlen($units) > 30) {
				return false;
			}
		}
		$units = str_pad($units, 11, '0', STR_PAD_LEFT);
		$result = self::forReport(substr($units, 0, -10) . '.' . substr($units, -10));
		return $parts[1] === '-' && $result !== '0.00' ? '-' . $result : $result;
	}

	/** Preserve the old two-place representation and any additional significant digits. */
	public static function forReport(mixed $value): mixed {
		if (!is_string($value) || !str_contains($value, '.')) {
			return $value;
		}
		return preg_replace('/(\.\d{2}\d*?)0+$/D', '$1', $value);
	}
}

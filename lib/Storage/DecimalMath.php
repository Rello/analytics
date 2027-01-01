<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Storage;

use OCA\Analytics\Exception\FlexibleStorageException;

/** Decimal string arithmetic shared by flexible storage and CSV imports. */
final class DecimalMath {
	/** Convert a numeric string to a plain decimal without rounding its fractional digits. */
	public static function expand(string $number): string {
		[$base, $exponent] = array_pad(explode('e', strtolower(ltrim($number, '+-'))), 2, '0');
		// Bound padding before expanding a user-supplied exponent.
		if (abs((int)$exponent) > 1000) {
			throw new \ValueError('Decimal exponent out of range');
		}
		[$whole, $fraction] = array_pad(explode('.', $base), 2, '');
		$scale = strlen($fraction) - (int)$exponent;
		$digits = $whole . $fraction . str_repeat('0', max(0, -$scale));
		return self::formatDecimal(str_starts_with($number, '-') ? -1 : 1, $digits, max(0, $scale));
	}

	public static function add(string $left, string $right): string {
		[$leftSign, $leftDigits, $leftScale] = self::decimalParts($left);
		[$rightSign, $rightDigits, $rightScale] = self::decimalParts($right);
		$scale = max($leftScale, $rightScale);
		$leftDigits .= str_repeat('0', $scale - $leftScale);
		$rightDigits .= str_repeat('0', $scale - $rightScale);
		if ($leftSign === $rightSign) {
			$digits = self::unsignedAdd($leftDigits, $rightDigits);
			$sign = $leftSign;
		} else {
			$comparison = self::unsignedCompare($leftDigits, $rightDigits);
			if ($comparison === 0) {
				return '0';
			}
			[$larger, $smaller, $sign] = $comparison > 0
				? [$leftDigits, $rightDigits, $leftSign]
				: [$rightDigits, $leftDigits, $rightSign];
			$digits = self::unsignedSubtract($larger, $smaller);
		}
		return self::formatDecimal($sign, $digits, $scale);
	}

	public static function compare(string $left, string $right): int {
		[$leftSign, $leftDigits, $leftScale] = self::decimalParts($left);
		[$rightSign, $rightDigits, $rightScale] = self::decimalParts($right);
		if ($leftSign !== $rightSign) {
			return $leftSign <=> $rightSign;
		}
		$scale = max($leftScale, $rightScale);
		$comparison = self::unsignedCompare($leftDigits . str_repeat('0', $scale - $leftScale), $rightDigits . str_repeat('0', $scale - $rightScale));
		return $leftSign < 0 ? -$comparison : $comparison;
	}

	public static function divide(string $value, int $divisor): string {
		[$sign, $digits, $scale] = self::decimalParts($value);
		$targetScale = 10;
		if ($scale < $targetScale) {
			$digits .= str_repeat('0', $targetScale - $scale);
			$scale = $targetScale;
		}
		$quotient = '';
		$remainder = 0;
		foreach (str_split($digits) as $digit) {
			$current = ($remainder * 10) + (int)$digit;
			$quotient .= (string)intdiv($current, $divisor);
			$remainder = $current % $divisor;
		}
		$quotient = ltrim($quotient, '0') ?: '0';
		if ($remainder * 2 >= $divisor) {
			$quotient = self::unsignedAdd($quotient, '1');
		}
		return self::formatDecimal($sign, $quotient, $scale);
	}

	/** @return array{int,string,int} */
	private static function decimalParts(string $value): array {
		$value = trim($value);
		if (preg_match('/^([+-]?)([0-9]+)(?:\.([0-9]+))?$/D', $value, $match) !== 1) {
			throw new FlexibleStorageException('invalid_numeric_result', 'A database aggregate returned a non-decimal value.', ['value' => $value], 500);
		}
		$digits = ltrim($match[2] . ($match[3] ?? ''), '0') ?: '0';
		$sign = ($match[1] ?? '') === '-' && $digits !== '0' ? -1 : 1;
		return [$sign, $digits, strlen($match[3] ?? '')];
	}

	private static function unsignedCompare(string $left, string $right): int {
		$left = ltrim($left, '0') ?: '0';
		$right = ltrim($right, '0') ?: '0';
		return strlen($left) === strlen($right) ? strcmp($left, $right) <=> 0 : strlen($left) <=> strlen($right);
	}

	private static function unsignedAdd(string $left, string $right): string {
		$length = max(strlen($left), strlen($right));
		$left = str_pad($left, $length, '0', STR_PAD_LEFT);
		$right = str_pad($right, $length, '0', STR_PAD_LEFT);
		$result = '';
		$carry = 0;
		for ($index = $length - 1; $index >= 0; $index--) {
			$sum = (int)$left[$index] + (int)$right[$index] + $carry;
			$result = (string)($sum % 10) . $result;
			$carry = intdiv($sum, 10);
		}
		return ($carry > 0 ? (string)$carry : '') . $result;
	}

	private static function unsignedSubtract(string $left, string $right): string {
		$right = str_pad($right, strlen($left), '0', STR_PAD_LEFT);
		$result = '';
		$borrow = 0;
		for ($index = strlen($left) - 1; $index >= 0; $index--) {
			$digit = (int)$left[$index] - (int)$right[$index] - $borrow;
			if ($digit < 0) {
				$digit += 10;
				$borrow = 1;
			} else {
				$borrow = 0;
			}
			$result = (string)$digit . $result;
		}
		return ltrim($result, '0') ?: '0';
	}

	private static function formatDecimal(int $sign, string $digits, int $scale): string {
		$digits = str_pad($digits, $scale + 1, '0', STR_PAD_LEFT);
		if ($scale > 0) {
			$value = substr($digits, 0, -$scale) . '.' . substr($digits, -$scale);
			$value = rtrim(rtrim($value, '0'), '.');
		} else {
			$value = $digits;
		}
		$value = ltrim($value, '0');
		if ($value === '' || str_starts_with($value, '.')) {
			$value = '0' . $value;
		}
		return $sign < 0 && $value !== '0' ? '-' . $value : $value;
	}
}

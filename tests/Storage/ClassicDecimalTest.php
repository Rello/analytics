<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Tests\Storage;

use OCA\Analytics\Storage\ClassicDecimal;
use PHPUnit\Framework\TestCase;

class ClassicDecimalTest extends TestCase {
	/** @dataProvider measures */
	public function testNormalize(mixed $input, string|false $expected): void {
		$this->assertSame($expected, ClassicDecimal::normalize($input));
	}

	public static function measures(): array {
		return [
			[0.00033, '0.00033'], ['-0,00042', '-0.00042'], [1e-10, '0.0000000001'],
			['1,234.56789', '1234.56789'], ['1.234,56789', '1234.56789'],
			['12.345', '12.345'], ['.05', '0.05'], ['-0.00', '0.00'],
			['99999999999999999999.9999999999', '99999999999999999999.9999999999'],
			['99999999999999999999.99999999995', false], ['1e20', false],
			['-0.00000000005', '-0.0000000001'], ['-0.00000000004', '0.00'],
			['1.99999999995', '2.00'], ['1.23456789015', '1.2345678902'],
			['1e-9999999', '0.00'], ['1e9999999', false], ['1.2.3', false], [INF, false],
		];
	}

	public function testReportValuesPreserveLegacyScaleAndNewPrecision(): void {
		$this->assertSame('0.00', ClassicDecimal::forReport('0.0000000000'));
		$this->assertSame('42.00', ClassicDecimal::forReport('42.0000000000'));
		$this->assertSame('-12.50', ClassicDecimal::forReport('-12.5000000000'));
		$this->assertSame('0.00033', ClassicDecimal::forReport('0.0003300000'));
		$this->assertSame('0.1234567891', ClassicDecimal::forReport('0.1234567891'));
		$this->assertNull(ClassicDecimal::forReport(null));
	}
}

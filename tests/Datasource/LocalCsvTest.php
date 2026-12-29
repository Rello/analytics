<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Tests\Datasource;

use OCA\Analytics\Datasource\LocalCsv;
use OCA\Analytics\Service\VariableService;
use OCA\Analytics\Tests\Stubs\FakeL10N;
use OCP\Files\IRootFolder;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class LocalCsvTest extends TestCase {
	private function readCsv(string $contents, array $options = []): array {
		$file = new class($contents) {
			public function __construct(private string $contents) {
			}

			public function getMTime(): int {
				return 1;
			}

			public function getContent(): string {
				return $this->contents;
			}
		};
		$userFolder = new class($file) {
			private $file;

			public function __construct($file) {
				$this->file = $file;
			}

			public function get(string $path) {
				return $this->file;
			}
		};
		$rootFolder = $this->createMock(IRootFolder::class);
		$rootFolder->expects($this->once())
			->method('getUserFolder')
			->with('u1')
			->willReturn($userFolder);

		$csv = new LocalCsv(
			'u1',
			new FakeL10N(),
			new NullLogger(),
			$rootFolder,
			$this->createMock(VariableService::class)
		);

		return $csv->readData([
			'user_id' => 'u1',
			'link' => '/EXPENDITURE.CATEGORIES.csv',
		] + $options);
	}

	public function testReadDataPreservesTwoColumnRows(): void {
		$result = $this->readCsv("CATEGORY,EURO\nENTERTAINMENT,9798\nLIVING,10943");

		$this->assertSame(['CATEGORY', 'EURO'], $result['header']);
		$this->assertSame([
			['ENTERTAINMENT', '9798'],
			['LIVING', '10943'],
		], $result['data']);
	}

	/** @dataProvider numberFormats */
	public function testNumberFormatOnlyAppliesToMatchingFields(array $options, array $expected): void {
		$result = $this->readCsv("Code;1.234,50;Cost;Quantity;Rate\n00123;1.234,50;-1,234.50;1.234;1,234", $options);

		$this->assertSame(['Code', '1.234,50', 'Cost', 'Quantity', 'Rate'], $result['header']);
		$this->assertSame([$expected], $result['data']);
	}

	public static function numberFormats(): array {
		$original = ['00123', '1.234,50', '-1,234.50', '1.234', '1,234'];
		return [
			'legacy report' => [[], $original],
			'explicit default' => [['numberFormat' => 'default'], $original],
			'decimal comma' => [['numberFormat' => 'comma'], ['00123', '1234.50', '-1,234.50', '1234', '1.234']],
			'decimal point' => [['numberFormat' => 'dot'], ['00123', '1.234,50', '-1234.50', '1.234', '1234']],
		];
	}

	public function testSelectedColumnsPreservePrecisionAndNonNumericValues(): void {
		$result = $this->readCsv(
			"Skip;Price;Rate;Code;Date;Text;Invalid;Year\nA;+1.234.567,8901234567;-0,00033;01.234;24.12.2026;12,50 EUR;1.23.456,78;2026",
			['numberFormat' => 'comma', 'columns' => '4,5,6,7,8,2,3']
		);

		$this->assertSame(['Code', 'Date', 'Text', 'Invalid', 'Year', 'Price', 'Rate'], $result['header']);
		$this->assertSame([
			['01.234', '24.12.2026', '12,50 EUR', '1.23.456,78', '2026', '+1234567.8901234567', '-0.00033'],
		], $result['data']);
	}
}

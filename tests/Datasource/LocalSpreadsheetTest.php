<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Tests\Datasource;

use OCA\Analytics\Datasource\LocalSpreadsheet;
use OCA\Analytics\Tests\Stubs\FakeL10N;
use PHPUnit\Framework\TestCase;
use PhpOffice\PhpSpreadsheet\Shared\Date;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use Psr\Log\NullLogger;

class LocalSpreadsheetTest extends TestCase {
	private const WORKBOOK_MTIME = 1700000000;

	private function workbookDatasource(int $reads = 1): LocalSpreadsheet {
		$path = __DIR__ . '/../../vendor/phpoffice/phpspreadsheet/src/PhpSpreadsheet/Calculation/locale/Translations.xlsx';
		$file = $this->getMockBuilder(\OCP\Files\File::class)
			->onlyMethods(['getStorage', 'getInternalPath'])
			->addMethods(['getMTime'])
			->getMock();
		$file->method('getMTime')->willReturn(self::WORKBOOK_MTIME);
		$file->method('getInternalPath')->willReturn('book.xlsx');
		$file->expects($this->once())->method('getStorage')->willReturn(new class($path) {
			public function __construct(private string $path) {}
			public function getLocalFile(string $internalPath): string { return $this->path; }
		});
		$folder = new class($file) {
			public function __construct(private $file) {}
			public function get(string $path) { return $this->file; }
		};
		$root = $this->createMock(\OCP\Files\IRootFolder::class);
		$root->expects($this->exactly($reads))->method('getUserFolder')->with('u1')->willReturn($folder);
		return new LocalSpreadsheet(new FakeL10N(), new NullLogger(), $root);
	}

	public function testListWorksheetNamesReadsSelectedWorkbook(): void {
		$datasource = $this->workbookDatasource();
		$this->assertSame(['Excel Localisation', 'Excel Functions'], $datasource->listWorksheetNames('u1', '/reports/book.xlsx'));
	}

	public function testMissingWorksheetCannotFallBackToTheActiveSheet(): void {
		$result = $this->workbookDatasource()->readData([
			'user_id' => 'u1', 'link' => '/reports/book.xlsx', 'sheet' => 'Missing', 'range' => 'C1:D2',
		]);
		$this->assertSame([], $result['data']);
		$this->assertSame('The selected worksheet is unavailable.', $result['error']);
	}

	public function testReadDataRefreshesCachedSpreadsheetsWithRoundedPercentagesOnce(): void {
		$datasource = $this->workbookDatasource(2);
		$options = [
			'user_id' => 'u1',
			'link' => '/reports/book.xlsx',
			'sheet' => 'Excel Localisation',
			'range' => 'C1:D2',
		];
		$options['cacheKey'] = 'lsx-v2-' . md5($options['link'] . '|' . self::WORKBOOK_MTIME);

		$fresh = $datasource->readData($options);
		$this->assertFalse($fresh['cache']['notModified']);
		$this->assertNotSame($options['cacheKey'], $fresh['cache']['key']);
		$this->assertNotEmpty($fresh['data']);

		$options['cacheKey'] = $fresh['cache']['key'];
		$cached = $datasource->readData($options);
		$this->assertTrue($cached['cache']['notModified']);
		$this->assertSame([], $cached['data']);
	}

	public function testValidateRangesRejectsOversizedRange(): void {
		$spreadsheet = new LocalSpreadsheet(
			new FakeL10N(),
			new NullLogger(),
			$this->createMock(\OCP\Files\IRootFolder::class)
		);

		$method = new \ReflectionMethod(LocalSpreadsheet::class, 'validateRanges');
		$method->setAccessible(true);

		$this->assertSame('Spreadsheet range is too large', $method->invoke($spreadsheet, 'A1:A9999999'));
	}

	public function testConvertExcelDatePreservesPercentagePrecision(): void {
		$datasource = new LocalSpreadsheet(
			new FakeL10N(),
			new NullLogger(),
			$this->createMock(\OCP\Files\IRootFolder::class)
		);
		$spreadsheet = new Spreadsheet();
		$sheet = $spreadsheet->getActiveSheet();
		$sheet->fromArray([[0.00033, 0.0009, -0.00042, 0, 0.25]], null, 'A1', true);
		$sheet->getStyle('A1:E1')->getNumberFormat()->setFormatCode('0.000%');
		$values = $sheet->rangeToArray('A1:E1', null, true, true, false);

		$method = new \ReflectionMethod(LocalSpreadsheet::class, 'convertExcelDate');
		$method->setAccessible(true);

		$this->assertSame(
			[[0.00033, 0.0009, -0.00042, 0.0, 0.25]],
			$method->invoke($datasource, $spreadsheet, $values, 'A1:E1')
		);
	}

	public function testConvertExcelDateReturnsCanonicalDateAndTimeValues(): void {
		$datasource = new LocalSpreadsheet(
			new FakeL10N(),
			new NullLogger(),
			$this->createMock(\OCP\Files\IRootFolder::class)
		);
		$spreadsheet = new Spreadsheet();
		$sheet = $spreadsheet->getActiveSheet();
		$sheet->setCellValue('A1', Date::PHPToExcel(new \DateTimeImmutable('2026-08-28 01:15:00')));
		$sheet->getStyle('A1')->getNumberFormat()->setFormatCode('dd.mm.yy hh:mm');
		$sheet->setCellValue('B1', Date::PHPToExcel(new \DateTimeImmutable('2026-08-28')));
		$sheet->getStyle('B1')->getNumberFormat()->setFormatCode('dd/mm/yy');
		$sheet->setCellValue('C1', Date::PHPToExcel(new \DateTimeImmutable('2026-08-28 01:15:30')));
		$sheet->getStyle('C1')->getNumberFormat()->setFormatCode('dd.mm.yy hh:mm:ss');
		$sheet->setCellValue('D1', Date::PHPToExcel(new \DateTimeImmutable('1899-12-31 01:15:00')));
		$sheet->getStyle('D1')->getNumberFormat()->setFormatCode('[h]:mm');

		$method = new \ReflectionMethod(LocalSpreadsheet::class, 'convertExcelDate');
		$method->setAccessible(true);

		$this->assertSame(
			[['2026-08-28 01:15', '2026-08-28', '2026-08-28 01:15:30', 75.0]],
			$method->invoke($datasource, $spreadsheet, [['', '', '', '']], 'A1:D1')
		);
	}
}

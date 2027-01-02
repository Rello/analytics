<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Datasource;

use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\IL10N;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Reader\Exception;
use PhpOffice\PhpSpreadsheet\Shared\Date;
use Psr\Log\LoggerInterface;

class LocalSpreadsheet implements IDatasource {
	private const MAX_RANGE_ROWS = 10000;
	private const MAX_RANGE_CELLS = 100000;

	private $logger;
	private $rootFolder;
	private $l10n;

	public function __construct(
		IL10N           $l10n,
		LoggerInterface $logger,
		IRootFolder     $rootFolder
	) {
		$this->l10n = $l10n;
		$this->logger = $logger;
		$this->rootFolder = $rootFolder;
	}

	/**
         * @return string Display Name of the data source
	 */
	public function getName(): string {
		return $this->l10n->t('Nextcloud Files') . ': Spreadsheet';
	}

	/**
         * @return int digit unique data source id
	 */
	public function getId(): int {
		return 7;
	}

	/**
	 * @return array available options of the data source
	 */
	public function getTemplate(): array {
		$template = array();
		$template[] = [
			'id' => 'link',
			'name' => $this->l10n->t('File'),
			'placeholder' => $this->l10n->t('File'),
			'type' => 'filePicker',
			'allowTextVariables' => true
		];
		$template[] = [
			'id' => 'sheet',
			// TRANSLATORS: Noun: a worksheet within a spreadsheet file.
			'name' => $this->l10n->t('Sheet'),
			'placeholder' => $this->l10n->t('sheet name'),
			'type' => 'sheetPicker'
		];
		$template[] = [
			'id' => 'range',
			'name' => $this->l10n->t('Cell range'),
			'placeholder' => $this->l10n->t('e.g. A1:C3,A5:C5')
		];
		return $template;
	}

	/**
	 * List worksheet names without loading the workbook's cell data.
	 */
	public function listWorksheetNames(string $userId, string $path): array {
		$file = $this->rootFolder->getUserFolder($userId)->get($path);
		if (!$file instanceof \OCP\Files\File) {
			throw new \InvalidArgumentException('Spreadsheet path is not a file');
		}

		include_once __DIR__ . '/../../vendor/autoload.php';
		$fileName = $file->getStorage()->getLocalFile($file->getInternalPath());
		$reader = IOFactory::createReader(IOFactory::identify($fileName));
		return $reader->listWorksheetNames($fileName);
	}

	/**
	 * Read the Data
	 * @param $option
	 * @return array
	 * @throws NotFoundException
	 * @throws \OCP\Files\NotPermittedException
	 * @throws Exception
	 * @throws \PhpOffice\PhpSpreadsheet\Exception
	 */
	public function readData($option): array {
		$header = $dataClean = $data = array();
		$headerrow = $error = 0;

		$file = $this->rootFolder->getUserFolder($option['user_id'])->get($option['link']);
		$cache = $this->getCacheMetadata($option, $file->getMTime());
		if ($cache['notModified'] === true) {
			return [
				'header' => [],
				'dimensions' => [],
				'data' => [],
				'error' => $error,
				'cache' => $cache,
			];
		}

		include_once __DIR__ . '/../../vendor/autoload.php';
		$fileName = $file->getStorage()->getLocalFile($file->getInternalPath());

		$inputFileType = IOFactory::identify($fileName);
		$reader = IOFactory::createReader($inputFileType);
		//$reader->setReadDataOnly(true); disabled as idDate is not working otherwise
		$sheet = (string)($option['sheet'] ?? '');
		if ($sheet !== '') {
			if (!in_array($sheet, $reader->listWorksheetNames($fileName), true)) {
				return [
					'header' => [], 'dimensions' => [], 'data' => [], 'cache' => $cache,
					'error' => $this->l10n->t('The selected worksheet is unavailable.'),
				];
			}
			$reader->setLoadSheetsOnly([$sheet]);
		}

		$rangeError = $this->validateRanges((string)$option['range']);
		if ($rangeError !== null) {
			return [
				'header' => [],
				'dimensions' => [],
				'data' => [],
				'error' => $rangeError,
				'cache' => $cache,
			];
		}

		$spreadsheet = $reader->load($fileName);
		if ($sheet !== '') $spreadsheet->setActiveSheetIndexByName($sheet);

		// separated columns can be selected via ranges e.g. "A1:B9,C1:C9"
		// these ranges are read and linked
		$ranges = str_getcsv($option['range']);
		foreach ($ranges as $range) {
			$values = $spreadsheet->getActiveSheet()
								  ->rangeToArray($range, // The worksheet range that we want to retrieve
									  null,         // Value that should be returned for empty cells
									  true,   // Should formulas be calculated (the equivalent of getCalculatedValue() for each cell)
									  true,        // Should values be formatted (the equivalent of getFormattedValue() for each cell)
									  false       // Should the array be indexed by cell row and cell column
								  );

			$values = $this->convertExcelDate($spreadsheet, $values, $range);

			if (empty($data)) {
				// first range will fill the array with all rows
				$data = $values;
			} else {
				// further columns will be attached to the first ones
				foreach ($data as $key => $value) {
					$data[$key] = array_merge($value, $values[$key]);
				}
			}
		}

		// Remove columns that are completely null
		$data = $this->removeNullColumns($data);

		foreach ($data as $key => $value) {
			if ($headerrow === 0) {
				$header = array_values($value);
				$headerrow = 1;
			} else if (!$this->containsOnlyNull($value)) {
				array_push($dataClean, array_values($value));
			}
		}

		return [
			'header' => $header,
			'dimensions' => array_slice($header, 0, count($header) - 1),
			'data' => $dataClean,
			'error' => $error,
			'cache' => $cache,
		];
	}

	private function getCacheMetadata(array $option, int $mtime): array {
		$currentCacheKey = 'lsx-v3-' . md5($option['link'] . '|' . ($option['sheet'] ?? '') . '|' . $mtime);
		$clientCacheKey = isset($option['cacheKey']) ? trim((string)$option['cacheKey'], '"') : '';

		return [
			'cacheable' => true,
			'key' => $currentCacheKey,
			'notModified' => ($clientCacheKey !== '' && $clientCacheKey === $currentCacheKey),
		];
	}

	private function validateRanges(string $rangeList): ?string {
		$ranges = str_getcsv($rangeList);
		$totalCells = 0;
		foreach ($ranges as $range) {
			$range = strtoupper(trim($range));
			if ($range === '') {
				return $this->l10n->t('Invalid spreadsheet range');
			}

			if (preg_match('/^(?<startColumn>[A-Z]{1,3})(?<startRow>[1-9][0-9]*)(?::(?<endColumn>[A-Z]{1,3})(?<endRow>[1-9][0-9]*))?$/', $range, $matches) !== 1) {
				return $this->l10n->t('Invalid spreadsheet range');
			}

			$endColumn = ($matches['endColumn'] ?? '') !== '' ? $matches['endColumn'] : $matches['startColumn'];
			$endRow = ($matches['endRow'] ?? '') !== '' ? $matches['endRow'] : $matches['startRow'];
			$rows = abs((int)$endRow - (int)$matches['startRow']) + 1;
			if ($rows > self::MAX_RANGE_ROWS) {
				return $this->l10n->t('Spreadsheet range is too large');
			}

			try {
				[$startColumn] = Coordinate::coordinateFromString($matches['startColumn'] . $matches['startRow']);
				[$validatedEndColumn] = Coordinate::coordinateFromString($endColumn . $endRow);
				$columns = abs(Coordinate::columnIndexFromString($validatedEndColumn) - Coordinate::columnIndexFromString($startColumn)) + 1;
			} catch (\PhpOffice\PhpSpreadsheet\Exception $e) {
				return $this->l10n->t('Invalid spreadsheet range');
			}
			$totalCells += $columns * $rows;

			if ($totalCells > self::MAX_RANGE_CELLS) {
				return $this->l10n->t('Spreadsheet range is too large');
			}
		}

		return null;
	}

	private function removeNullColumns(array $data): array {
		// Transpose the data to work with columns as rows
		$transposedData = array_map(null, ...$data);

		// Filter out columns that contain only null values
		$filteredData = array_filter($transposedData, function ($column) {
			return !$this->containsOnlyNull($column);
		});

		// Transpose back to original row-column structure
		return array_map(null, ...$filteredData);
	}

	/**
	 * @param $array
	 * @return bool
	 */
	private function containsOnlyNull($array): bool {
		return !(array_reduce($array, function ($carry, $item) {
				return $carry += (is_null($item) ? 0 : 1);
			}, 0) > 0);
	}

	/**
	 * every cell is checked if it is an excel date (stored in number of days since 1990)
	 * then, the date format from excel is reapplied in php
	 * @param $spreadsheet
	 * @param $values
	 * @param $range
	 * @return array
	 * @throws \PhpOffice\PhpSpreadsheet\Exception
	 */
	private function convertExcelDate($spreadsheet, $values, $range): array {
		$start = str_getcsv($range, ':');
		$startCell = Coordinate::coordinateFromString($start[0]);
		$startColumn = (int)Coordinate::columnIndexFromString($startCell[0]);
		$startRow = (int)$startCell[1];

		foreach ($values as $rowIndex => $row) {
			foreach ($row as $columnIndex => $cellValue) {
				$columnLetter = Coordinate::stringFromColumnIndex($columnIndex + $startColumn);
				$rowNumber = $rowIndex + $startRow;
				$coordinate = $columnLetter . $rowNumber;
				$cell = $spreadsheet->getActiveSheet()->getCell($coordinate);

				// Check if it's part of a merged range
				if ($cell->isInMergeRange()) {
					// Overwrite the cell with the top-left cell of the merged range
					$mergedRange = $cell->getMergeRange();
					[$startCell] = explode(':', $mergedRange);
					$cell = $spreadsheet->getActiveSheet()->getCell($startCell);
					$values[$rowIndex][$columnIndex] = $cell->getValue();
				}

				$excelFormat = $cell->getStyle()->getNumberFormat()->getFormatCode();

				if (preg_match('/%/', $excelFormat)) {
					// Spreadsheet percentages are already stored as fractions.
					$cellValue = $cell->getCalculatedValue();
					if (is_numeric($cellValue)) {
						$values[$rowIndex][$columnIndex] = (float)$cellValue;
					}
				} elseif (Date::isDateTime($cell)) {
					// handle date values
					$excelFormat = rtrim($excelFormat, ";@");

					// Check if it's a duration format (e.g., h:mm, [h]:mm, h:mm:ss).
					// A date-time format can contain the same time tokens.
					if (!preg_match('/[dy]/i', $excelFormat) && preg_match('/(?:\[h+\]|h+):?m+(?::?s+)?/i', $excelFormat)) {
						// Convert time duration to decimal
						$excelTime = $cell->getCalculatedValue();
						$totalHours = Date::excelToDateTimeObject($excelTime)->format('G'); // Extract hours
						$totalMinutes = Date::excelToDateTimeObject($excelTime)->format('i'); // Extract minutes
						$totalSeconds = Date::excelToDateTimeObject($excelTime)->format('s'); // Extract seconds

						// Convert the time to decimal (minutes)
						$totalMinutesValue = ($totalHours * 60) + $totalMinutes + ($totalSeconds / 60);
						$values[$rowIndex][$columnIndex] = round($totalMinutesValue, 2); // Rounded to 2 decimal places
					} else {
						// Keep date values independent of spreadsheet and server locales.
						// Charts can parse the ISO value reliably; presentation formatting
						// is applied by the client without changing the underlying value.
						$date = Date::excelToDateTimeObject($cell->getCalculatedValue());
						$formatTokens = preg_replace('/"[^"]*"|\\\\.|\[[^\]]*\]/', '', $excelFormat);
						$targetFormat = 'Y-m-d';
						if (preg_match('/[hs]/i', $formatTokens)) {
							$targetFormat .= preg_match('/s/i', $formatTokens) ? ' H:i:s' : ' H:i';
						}
						$values[$rowIndex][$columnIndex] = $date->format($targetFormat);
					}
				}
			}
		}
		return $values;
	}
}

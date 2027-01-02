<?php
/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Datasource;

use OCA\Analytics\Service\VariableService;

final class CsvParser {
	public function __construct(private VariableService $variables) {
	}

	public function parse(string $content, array $options, bool $padSingleColumn = false): array {
		$rows = str_getcsv($content, "\n");
		if (is_numeric($options['offset'] ?? null)) {
			$rows = array_slice($rows, (int)$options['offset']);
		}
		if (!isset($rows[0])) {
			return ['header' => [], 'dimensions' => [], 'data' => []];
		}

		$delimiter = self::detectDelimiter($rows[0]);
		$header = array_map('trim', str_getcsv($rows[0], $delimiter));
		if (($options['hasHeader'] ?? null) !== 'false') {
			array_shift($rows);
		}
		$columns = ($options['columns'] ?? '') !== '' ? str_getcsv($options['columns']) : [];
		if ($columns) $header = $this->selectColumns($columns, $header);

		$parseCell = CsvNumberFormat::cellParser($options);
		$data = [];
		foreach ($rows as $row) {
			$values = array_map($parseCell, str_getcsv($row, $delimiter));
			if ($columns) {
				$values = $this->selectColumns($columns, $values);
			} elseif ($padSingleColumn && count($values) === 1) {
				// Local files historically put a lone value in the third column.
				$values = [null, null, $values[0]];
			}
			$data[] = $values;
		}
		return ['header' => $header, 'dimensions' => array_slice($header, 0, -1), 'data' => $data];
	}

	private function selectColumns(array $columns, array $row): array {
		$selected = [];
		foreach ($columns as $column) {
			$selected[] = is_numeric($column)
				? ($row[$column - 1] ?? null)
				: $this->variables->replaceDatasourceColumns($column);
		}
		return $selected;
	}

	public static function detectDelimiter(string $row): string {
		$delimiter = "\t";
		$width = 0;
		foreach (["\t", ";", "|", ","] as $candidate) {
			$count = count(str_getcsv($row, $candidate));
			if ($count > $width) {
				$delimiter = $candidate;
				$width = $count;
			}
		}
		return $delimiter;
	}
}

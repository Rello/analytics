<?php
/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2022 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Service;

use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\FlexibleStorageMapper;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IDateTimeFormatter;
use Psr\Log\LoggerInterface;

class VariableService {
	private $logger;
	private $DatasetMapper;
	private $IDateTimeFormatter;

	public function __construct(
		LoggerInterface    $logger,
		DatasetMapper      $DatasetMapper,
		IDateTimeFormatter $IDateTimeFormatter,
		private ITimeFactory $time,
		private FlexibleStorageMapper $flexibleStorage
	) {
		$this->logger = $logger;
		$this->DatasetMapper = $DatasetMapper;
		$this->IDateTimeFormatter = $IDateTimeFormatter;
	}

	/**
	 * replace %*% text variables in thresholds
	 *
	 * @param array $thresholds
	 * @return array
	 */
	public function replaceThresholdsVariables($thresholds) {
		foreach ($thresholds as &$threshold) {
			// Notification queries return the stored target, display queries alias it to value.
			$field = array_key_exists('target', $threshold) ? 'target' : 'value';
			$parsed = $this->parseFilter($threshold[$field] ?? '');
			if ($parsed) {
				$start = is_array($parsed['value']) ? $parsed['value'][0] : $parsed['value'];
				$threshold[$field] = date('Y-m-d', $start);
			}
		}
		return $thresholds;
	}

	/**
	 * replace %*% text variables in name and subheader
	 *
	 * @param array $datasetMetadata
	 * @return array
	 */
	public function replaceTextVariables($datasetMetadata) {
		$fields = ['name', 'subheader'];
		$datasetId = (int)(($datasetMetadata['item_type'] ?? '') === ShareService::SHARE_ITEM_TYPE_DATASET
			? $datasetMetadata['id'] : ($datasetMetadata['dataset'] ?? 0));
		$now = $this->time->now()->getTimestamp();
		foreach ($fields as $field) {
			isset($datasetMetadata[$field]) ? $name = $datasetMetadata[$field] : $name = '';

			preg_match_all("/%.*?%/", $name, $matches);
			if (count($matches[0]) > 0) {
				foreach ($matches[0] as $match) {
					$replace = null;
					if ($match === '%currentDate%') {
						$replace = $this->IDateTimeFormatter->formatDate($now, 'short');
					} elseif ($match === '%currentTime%') {
						$replace = $this->IDateTimeFormatter->formatTime($now, 'short');
					} elseif ($match === '%now%') {
						$replace = $now;
					} elseif ($datasetId > 0 && ($match === '%lastUpdateDate%' || $match === '%lastUpdateTime%')) {
						$timestamp = $this->DatasetMapper->getLastUpdate($datasetId);
						$replace = !$timestamp ? '' : ($match === '%lastUpdateDate%'
							? $this->IDateTimeFormatter->formatDate($timestamp, 'short')
							: $this->IDateTimeFormatter->formatTime($timestamp, 'short'));
					} elseif ($datasetId > 0 && $match === '%owner%') {
						$replace = $this->DatasetMapper->getOwner($datasetId);
					}
					if ($replace !== null) {
						$datasetMetadata[$field] = preg_replace('/' . $match . '/', $replace, $datasetMetadata[$field]);
					}
				}
			}
		}
		return $datasetMetadata;
	}

	/**
	 * replace variables in single field or dimension
	 * used in StorageService when data is loaded or entered manually
	 *
	 * @param $field
	 * @return array
	 */
	public function replaceTextVariablesSingle($field) {
		if ($field !== null) {
			preg_match_all("/%.*?%/", $field, $matches);
			if (count($matches[0]) > 0) {
				$now = $this->time->now()->getTimestamp();
				foreach ($matches[0] as $match) {
					$replace = null;
					if ($match === '%currentDate%') {
						$replace = date("Y-m-d", $now);
					} elseif ($match === '%currentTime%') {
						$replace = $this->IDateTimeFormatter->formatTime($now, 'short');
					} elseif ($match === '%now%') {
						$replace = $now;
					}
					if ($replace !== null) {
						$field = preg_replace('/' . $match . '/', $replace, $field);
					}
				}
			}
		}
		return $field;
	}

	/**
	 * replace variables in single field
	 * used in: API
	 *
	 * @param $columns
	 * @return string
	 */
	public function replaceDatasourceColumns($columns) {
		$parsed = $this->parseFilter($columns);
		$format = $this->parseFormat($columns);
		// A single column cannot represent both ends of a quarter range.
		if (!$parsed || is_array($parsed['value'])) return $columns;
		return date($format, $parsed['value']);
	}

	/**
	 * Replace date variables embedded in data source text, such as file paths.
	 *
	 * @param string $text
	 * @return string
	 */
	public function replaceDatasourceText(string $text): string {
		return preg_replace_callback(
			'/%[^%]+%(?:\([^)]*\))?/',
			function (array $match): string {
				$parsed = $this->parseFilter($match[0]);
				if (!$parsed || is_array($parsed['value'])) {
					return $match[0];
				}

				return date($this->parseFormat($match[0]), $parsed['value']);
			},
			$text
		);
	}

	/**
	 * replace variables in filters and apply format
	 *
	 * @param $reportMetadata
	 * @return array
	 */
	public function replaceFilterVariables($reportMetadata) {
		if ($reportMetadata['filteroptions'] !== null) {
			$filteroptions = json_decode($reportMetadata['filteroptions'], true);
			if (isset($filteroptions['filter'])) {
				$columns = $reportMetadata['columns'] ?? null;
				foreach ($filteroptions['filter'] as $key => $value) {

					if (!is_string($value['value'] ?? null)) continue;
					$parsed = $this->parseFilter($value['value']);
					if (!$parsed) continue;

					// $parsed['option'] is coming from the parser and returns always GT - or BETWEEN for quarters
					// GT is best fit for most filters as most text variables return ranges
					// if a user specifically chooses LT, it should be kept on purpose e.g. for deletion filters
					if ($parsed['option'] === 'BETWEEN' || $filteroptions['filter'][$key]['option'] !== 'LT') {
						$filteroptions['filter'][$key]['option'] = $parsed['option'];
					}

					$reference = $value['dimension'] ?? $key;
					// Shared reports can arrive without a dataset descriptor.
					if ($columns === null && str_starts_with((string)$reference, 'c_') && !empty($reportMetadata['dataset'])) {
						$columns = $this->flexibleStorage->getColumns((int)$reportMetadata['dataset']);
					}
					$type = array_column($columns ?? [], 'type', 'ref')[$reference] ?? null;
					$format = $this->parseFormat($value['value'], match ($type) {
						'date' => 'Y-m-d',
						'datetime' => DATE_ATOM,
						default => 'Y-m-d H:i:s',
					});

					// translate commonly known X timestamp format to U for php
					if ($format === 'X') $format = 'U';

					if (is_array($parsed['value'])) {
						// Format both start and end values for BETWEEN
						$filteroptions['filter'][$key]['value'] = [
							date($format, $parsed['value'][0]),
							date($format, $parsed['value'][1])
						];
					} else {
						$filteroptions['filter'][$key]['value'] = date($format, $parsed['value']);
					}
				}
			}
			$reportMetadata['filteroptions'] = json_encode($filteroptions);
		}
		return $reportMetadata;
	}

	/**
	 * parsing of %*% variables
	 *
	 * @param $filter
	 * @return array|bool
	 */
	private function parseFilter($filter) {
		preg_match_all("/(?<=%).*(?=%)/", $filter, $matches);
		if (count($matches[0]) > 0) {
			$filter = $matches[0][0];
			preg_match('/(first|second|third|fourth|last|next|current|to|yester)?/', $filter, $directionMatch); // direction
			preg_match('/[0-9]+/', $filter, $offsetMatch); // how much
			preg_match('/(day|days|week|weeks|month|months|year|years|quarter|quarters)$/', $filter, $unitMatch); // unit

			if (empty($directionMatch[0]) || empty($unitMatch[0])) {
				// no known text variables found
				return false;
			}

			// if no offset is specified, apply 1 as default
			!isset($offsetMatch[0]) ? $offset = 1 : $offset = $offsetMatch[0];

			// remove "s" to unify e.g. weeks => week
			$unit = rtrim($unitMatch[0], 's');
			$direction = strtolower($directionMatch[0]);
			$now = $this->time->now()->getTimestamp();

			if ($unit === 'quarter') {
				$currentMonth = (int)date('n', $now);
				$currentYear = (int)date('Y', $now);
				$currentQuarter = (int)ceil($currentMonth / 3);
				$currentQuarterIndex = (($currentYear - 1) * 4) + $currentQuarter - 1;

				$targetQuarter = $currentQuarter;
				$targetYear = $currentYear;
				if ($direction === 'last' || $direction === 'yester' || $direction === 'next') {
					// Keep the target in the four-digit year range before converting the offset.
					$maxOffset = $direction === 'next' ? (9999 * 4) - 1 - $currentQuarterIndex : $currentQuarterIndex;
					$offset = ltrim((string)$offset, '0');
					$offset = $offset === '' ? '0' : $offset;
					if (strlen($offset) > strlen((string)$maxOffset)
						|| (strlen($offset) === strlen((string)$maxOffset) && strcmp($offset, (string)$maxOffset) > 0)) {
						return false;
					}
					$targetQuarterIndex = $currentQuarterIndex + ($direction === 'next' ? (int)$offset : -(int)$offset);
					$targetYear = intdiv($targetQuarterIndex, 4) + 1;
					$targetQuarter = ($targetQuarterIndex % 4) + 1;
				}

				switch ($direction) {
					case 'first':
						$targetQuarter = 1;
						break;
					case 'second':
						$targetQuarter = 2;
						break;
					case 'third':
						$targetQuarter = 3;
						break;
					case 'fourth':
						$targetQuarter = 4;
						break;
					case 'last':
					case 'yester':
					case 'next':
						break;
					case 'current':
					default:
						// current quarter, do nothing
						break;
				}

				// First month of the target quarter
				$firstMonthOfQuarter = (($targetQuarter - 1) * 3) + 1;
				$startTS = strtotime("{$targetYear}-{$firstMonthOfQuarter}-01");
				$start = date("Y-m-d", $startTS);

				// Last month of the target quarter
				$lastMonthOfQuarter = $firstMonthOfQuarter + 2;
				$endTS = strtotime("last day of {$targetYear}-{$lastMonthOfQuarter}-01 23:59:59");
				$end = date("Y-m-d", $endTS);

				$return = [
					'value' => [$startTS, $endTS],
					'option' => 'BETWEEN',
					'1$filter' => $filter,
					'2$direction' => $direction,
					'3$target_quarter' => $targetQuarter,
					'4$target_year' => $targetYear,
					'5$startDate' => $start,
					'6$startTS' => $startTS,
					'7$endDate' => $end,
					'8$endTS' => $endTS,
				];
				//$this->logger->info('parseFilter quarter: ' . json_encode($return));
			} else {
				if ($direction === "last" || $direction === "yester") {
					$dir = '-';
				} elseif ($direction === "next") {
					$dir = '+';
				} else {
					$dir = '+';
					$offset = 0;
				}
				$timeString = $dir . $offset . ' ' . $unit;
				// Anchor first so offsets from the 31st cannot overflow a shorter month.
				$startString = match ($unit) {
					'day' => 'today',
					'week' => 'monday this week midnight',
					'month' => 'first day of this month midnight',
					'year' => 'first day of January midnight',
				};
				$baseDate = strtotime($startString, $now);
				$startTS = strtotime($timeString, $baseDate);
				$start = date("Y-m-d", $startTS);

				$return = [
					'value' => $startTS,
					'option' => 'GT',
					'1$filter' => $filter,
					'2$timestring' => $timeString,
					'3$target' => $baseDate,
					'4$target_clean' => date("Y-m-d", $baseDate),
					'5$startString' => $startString,
					'6$startDate' => $start,
					'7$startTS' => $startTS,
				];
				//$this->logger->info('parseFilter: ' . json_encode($return));
			}
		} else {
			$return = false;
		}
		return $return;
	}

	/**
	 * parsing of ( ) format instructions
	 *
	 * @param $filter
	 * @return string
	 */
	private function parseFormat($filter, string $default = 'Y-m-d H:i:s') {
		preg_match_all("/(?<=\().*(?=\))/", $filter, $matches);
		if (count($matches[0]) > 0) {
			return $matches[0][0];
		} else {
			return $default;
		}
	}
}

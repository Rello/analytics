<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\Analytics\Tests\Service;

use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\FlexibleStorageMapper;
use OCA\Analytics\Db\ReportMapper;
use OCA\Analytics\Service\FlexibleStorageService;
use OCA\Analytics\Service\TransformationService;
use OCA\Analytics\Service\ThresholdService;
use OCA\Analytics\Storage\DatasetStorageResolver;
use OCA\Analytics\Storage\FlexibleValueNormalizer;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class FlexibleStorageServiceTest extends TestCase {
    public function testNotInNormalizesListForStorage(): void {
        $mapper = $this->createMock(FlexibleStorageMapper::class);
        $mapper->method('getColumns')->willReturn($this->columns());
        $mapper->expects($this->once())->method('query')->with(
            7, $this->anything(),
            $this->callback(static fn (array $filters): bool =>
                $filters[0]['operator'] === 'NOTIN'
                && $filters[0]['value'] === ['Germany', 'France', 'Name, with comma']),
            $this->anything(), $this->anything(), $this->anything(), $this->anything()
        )->willReturn([]);
        $service = $this->createServiceWithMapper($mapper, $this->createMock(ReportMapper::class));
        $service->query(7, [
            'filters' => [['column' => 'c_2', 'operator' => 'NOTIN', 'value' => "Germany; France, 'Name, with comma'"]],
        ], true);
    }

	public static function monthlyPages(): array {
		return [
			'first month retains decimal precision' => [0, [['2026-01-01', 'North', '99999999999999999999.3']]],
			'offset skips one whole month' => [1, [['2026-02-01', 'South', '3']]],
			'after the final month' => [2, []],
		];
	}

	/** @dataProvider monthlyPages */
	public function testTimeAggregationRunsBeforePaginationWithoutFloatConversion(int $offset, array $expected): void {
		$service = $this->createService([
			['c_1' => '2026-01-01 00:00:00', 'c_2' => 'North', 'c_3' => '99999999999999999999.1000000000'],
			['c_1' => '2026-01-15 00:00:00', 'c_2' => 'North', 'c_3' => '0.2000000000'],
			['c_1' => '2026-02-01 00:00:00', 'c_2' => 'South', 'c_3' => '3.0000000000'],
		]);

		$result = $service->query(7, [
			'aggregate' => true,
			'dimensions' => ['c_1', 'c_2'],
			'measures' => [['column' => 'c_3', 'aggregation' => 'sum']],
			'timeAggregation' => ['column' => 'c_1', 'grouping' => 'month', 'mode' => 'summation'],
			'limit' => 1,
			'offset' => $offset,
		], true);

		$this->assertSame($expected, $result['data']);
		$this->assertSame(2, $result['queryProcessing']['totalAfterProcessing']);
		$this->assertTrue($result['queryProcessing']['timeAggregation']);
	}

	public function testQuarterAggregationKeepsCalendarBoundariesAndOtherDimensions(): void {
		foreach (['summation' => '6', 'average' => '3'] as $mode => $expected) {
			$service = $this->createService([
				['c_1' => '2026-01-01', 'c_2' => 'North', 'c_3' => '2'],
				['c_1' => '2026-03-31', 'c_2' => 'North', 'c_3' => '4'],
				['c_1' => '2026-04-01', 'c_2' => 'North', 'c_3' => '8'],
				['c_1' => '2026-07-01', 'c_2' => 'North', 'c_3' => '10'],
				['c_1' => '2026-10-01', 'c_2' => 'North', 'c_3' => '12'],
				['c_1' => '2027-01-01', 'c_2' => 'North', 'c_3' => '14'],
				['c_1' => '2026-03-31', 'c_2' => 'South', 'c_3' => '16'],
			]);
			$result = $service->query(7, [
				'aggregate' => true,
				'dimensions' => ['c_1', 'c_2'],
				'measures' => [['column' => 'c_3', 'aggregation' => 'sum']],
				'timeAggregation' => ['column' => 'c_1', 'grouping' => 'quarter', 'mode' => $mode],
			], true);
			$this->assertSame([
				['2026-01-01', 'North', $expected],
				['2026-04-01', 'North', '8'],
				['2026-07-01', 'North', '10'],
				['2026-10-01', 'North', '12'],
				['2027-01-01', 'North', '14'],
				['2026-01-01', 'South', '16'],
			], $result['data']);
		}
	}

	public function testTopNUsesExplicitMeasureAndAggregatesAllOthersMeasures(): void {
		$service = $this->createService([
			['c_1' => '2026-01-01 00:00:00', 'c_2' => 'A', 'c_3' => '10.0', 'c_4' => '1.0'],
			['c_1' => '2026-01-01 00:00:00', 'c_2' => 'B', 'c_3' => '5.0', 'c_4' => '2.0'],
			['c_1' => '2026-01-01 00:00:00', 'c_2' => 'C', 'c_3' => '2.0', 'c_4' => '4.0'],
		]);

		$result = $service->query(7, [
			'aggregate' => true,
			'dimensions' => ['c_1', 'c_2'],
			'measures' => [
				['column' => 'c_3', 'aggregation' => 'sum'],
				['column' => 'c_4', 'aggregation' => 'sum'],
			],
			'topN' => ['dimension' => 'c_2', 'measure' => 'c_3', 'type' => 'top', 'number' => 1, 'others' => true],
		], true);

		$this->assertSame([
			['2026-01-01', 'A', '10.0', '1.0'],
			['2026-01-01', 'others', '7', '6'],
		], $result['data']);
		$this->assertTrue($result['queryProcessing']['topN']);
	}

	public function testReportQueryStartsWithEveryDatasetColumn(): void {
		$storageMapper = $this->createMock(FlexibleStorageMapper::class);
		$storageMapper->expects($this->exactly(2))->method('getColumns')->with(7)->willReturn($this->columns());
		$storageMapper->expects($this->once())->method('query')->with(
			7,
			$this->callback(static function (array $projection): bool {
				return array_column(array_column($projection, 'column'), 'ref') === ['c_1', 'c_2', 'c_3', 'c_4']
					&& array_column($projection, 'aggregation') === ['', '', 'sum', 'sum'];
			}),
			[],
			[],
			true,
			1000,
			0,
		)->willReturn([[
			'c_1' => '2026-01-01 00:00:00',
			'c_2' => 'North',
			'c_3' => '10',
			'c_4' => '4',
		]]);
		$service = $this->createServiceWithMapper($storageMapper, $this->createMock(ReportMapper::class));

		$result = $service->queryForReport(7, [
			'dimension1' => 'c_1',
			'value' => 'c_3',
			'dataoptions' => json_encode([
				'flexibleQuery' => [
					'dimensions' => ['c_1'],
					'measures' => [['column' => 'c_3', 'aggregation' => 'sum']],
				],
			], JSON_THROW_ON_ERROR),
		]);

		$this->assertSame(['Date', 'Region', 'Revenue', 'Cost'], $result['header']);
		$this->assertSame(['c_1', 'c_2', 'c_3', 'c_4'], $result['columnRefs']);
	}

	public function testAfterAggregationReportCalculationUsesCompleteSqlGroups(): void {
		$mapper = $this->createMock(FlexibleStorageMapper::class);
		$mapper->expects($this->once())->method('getColumns')->with(7)->willReturn($this->columns());
		$mapper->expects($this->once())->method('query')->with(
			7,
			$this->callback(static fn (array $projection): bool =>
				array_column(array_column($projection, 'column'), 'ref') === ['c_2', 'c_3', 'c_4']
				&& array_column($projection, 'aggregation') === ['', 'sum', 'sum']),
			[], [], true, 0, 0
		)->willReturn([['c_2' => 'North', 'c_3' => '15', 'c_4' => '5']]);
		$service = $this->createServiceWithMapper($mapper, $this->createMock(ReportMapper::class));
		$options = ['drilldown' => ['c_1' => false], 'transformations' => [
			'version' => 1,
			'calculations' => [[
				'id' => 'calc:margin', 'name' => 'Margin', 'expression' => '{c_3} / {c_4}', 'phase' => 'after',
			]],
		]];
		$source = $service->queryForReport(7, ['filteroptions' => json_encode($options, JSON_THROW_ON_ERROR)]);
		$this->assertTrue($source['queryProcessing']['aggregation']);
		$result = (new TransformationService())->execute($source, $options['transformations'], $options);
		$this->assertSame(['Region', 'Revenue', 'Cost', 'Margin'], $result['header']);
		$this->assertSame([['North', '15', '5', 3.0]], $result['data']);
	}

	public function testBeforeAggregationReportCalculationFetchesAllSourceRows(): void {
		$mapper = $this->createMock(FlexibleStorageMapper::class);
		$mapper->expects($this->once())->method('getColumns')->with(7)->willReturn($this->columns());
		$mapper->expects($this->once())->method('query')->with(
			7,
			$this->callback(static fn (array $projection): bool =>
				array_column(array_column($projection, 'column'), 'ref') === ['c_1', 'c_2', 'c_3', 'c_4']),
			[], [], false, 0, 0
		)->willReturn([
			['c_1' => '2026-01-01', 'c_2' => 'North', 'c_3' => '2', 'c_4' => '10'],
			['c_1' => '2026-01-01', 'c_2' => 'North', 'c_3' => '3', 'c_4' => '20'],
		]);
		$service = $this->createServiceWithMapper($mapper, $this->createMock(ReportMapper::class));
		$options = ['transformations' => [
			'version' => 1,
			'calculations' => [[
				'id' => 'calc:amount', 'name' => 'Amount', 'expression' => '{c_3} * {c_4}', 'phase' => 'before',
			]],
		]];
		$source = $service->queryForReport(7, ['filteroptions' => json_encode($options, JSON_THROW_ON_ERROR)]);
		$this->assertFalse($source['queryProcessing']['aggregation']);
		$result = (new TransformationService())->execute($source, $options['transformations'], $options);
		$this->assertSame(80.0, $result['data'][0][4]);
	}

	public function testNoneMeasureFetchesSourceRowsForMixedGrouping(): void {
		$mapper = $this->createMock(FlexibleStorageMapper::class);
		$mapper->expects($this->once())->method('getColumns')->with(7)->willReturn($this->columns());
		$mapper->expects($this->once())->method('query')->with(
			7,
			$this->callback(static fn (array $projection): bool => array_column($projection, 'aggregation') === ['', '', '', '']),
			[], [], false, 0, 0
		)->willReturn([
			['c_1' => '2026-01-01', 'c_2' => 'North', 'c_3' => '2', 'c_4' => '10'],
			['c_1' => '2026-01-01', 'c_2' => 'North', 'c_3' => '2', 'c_4' => '20'],
			['c_1' => '2026-01-01', 'c_2' => 'North', 'c_3' => '3', 'c_4' => '20'],
		]);
		$service = $this->createServiceWithMapper($mapper, $this->createMock(ReportMapper::class));
		$options = ['transformations' => [
			'version' => 1, 'calculations' => [], 'aggregations' => ['c_3' => 'none', 'c_4' => 'count'],
		]];
		$source = $service->queryForReport(7, ['filteroptions' => json_encode($options, JSON_THROW_ON_ERROR)]);
		$this->assertFalse($source['queryProcessing']['aggregation']);
		$result = (new TransformationService())->execute($source, $options['transformations'], $options);
		$this->assertSame([['2026-01-01', 'North', '2', 2], ['2026-01-01', 'North', '3', 1]], $result['data']);
	}

	public function testMappedLoadStoresOnlyMappedColumnsAndLastDuplicateWins(): void {
		$storageMapper = $this->createMock(FlexibleStorageMapper::class);
		$storageMapper->method('getColumns')->with(7)->willReturn($this->columns());
		$storageMapper->expects($this->once())->method('beginTransaction');
		$storageMapper->expects($this->once())->method('commit');
		$storageMapper->expects($this->never())->method('rollBack');
		$storageMapper->expects($this->once())->method('findRecordId')->willReturn(null);
		$storageMapper->expects($this->once())->method('createRecord')->willReturn(99);
		$written = [];
		$storageMapper->expects($this->exactly(4))->method('writeValue')
			->willReturnCallback(function (int $datasetId, int $recordId, int $columnId, ?array $value) use (&$written): void {
				$this->assertSame(7, $datasetId);
				$this->assertSame(99, $recordId);
				$written[$columnId] = $value['canonical'] ?? null;
			});
		$reportMapper = $this->createMock(ReportMapper::class);
		$reportMapper->expects($this->once())->method('increaseVersionByDataset')->with(7);
		$thresholdService = $this->createMock(ThresholdService::class);
		$thresholdService->expects($this->once())->method('validateFlexibleRecords')
			->with(7, [[
				'values' => ['c_1' => '2026-01-01', 'c_2' => 'North', 'c_3' => '12', 'c_4' => '5'],
				'insert' => true,
			]]);
		$service = $this->createServiceWithMapper($storageMapper, $reportMapper, $thresholdService);

		$result = $service->executeMappedLoad(7, [
			'schemaVersion' => 1,
			'sourceHeader' => ['Date', 'Region', 'Revenue', 'Cost', 'Comment', 'Unused'],
			'columns' => [
				['column' => 'c_1', 'sourceIndex' => 0],
				['column' => 'c_2', 'sourceIndex' => 1],
				['column' => 'c_3', 'sourceIndex' => 2],
				['column' => 'c_4', 'sourceIndex' => 3],
			],
		], ['Date', 'Region', 'Revenue', 'Cost', 'Comment', 'Unused'], [
			['2026-01-01', 'North', '10.00', '4.00', 'first', 'ignored'],
			['2026-01-01', 'North', '12.00', '5.00', 'last', 'ignored'],
		], false);

		ksort($written);
		$this->assertSame([1 => '2026-01-01', 2 => 'North', 3 => '12', 4 => '5'], $written);
		$this->assertSame(1, $result['insert']);
		$this->assertSame(0, $result['update']);
	}

	public static function storedBooleans(): array {
		return [
			'integer' => [1, true],
			'string' => ['1', true],
			'short scale' => ['1.0', true],
			'DECIMAL(30,10) true' => ['1.0000000000', true],
			'false string' => ['0', false],
			'DECIMAL(30,10) false' => ['0.0000000000', false],
			'null' => [null, null],
		];
	}

	/** @dataProvider storedBooleans */
	public function testBooleanIsReadFromEveryDecimalRepresentation(mixed $stored, ?bool $expected): void {
		$mapper = $this->createMock(FlexibleStorageMapper::class);
		$mapper->method('getColumns')->willReturn($this->columnsWithBoolean());
		$mapper->method('query')->willReturn([['record_id' => 1, 'c_5' => $stored]]);
		$service = $this->createServiceWithMapper($mapper, $this->createMock(ReportMapper::class));

		$result = $service->query(7, ['aggregate' => false, 'columns' => ['c_5']], true);

		$this->assertSame([[$expected]], $result['data']);
	}

	public function testTimeAggregationSeparatesAndSortsBooleans(): void {
		$rows = [
			['c_1' => '2026-01-01 00:00:00', 'c_5' => '1.0000000000', 'c_3' => '1.0000000000'],
			['c_1' => '2026-01-02 00:00:00', 'c_5' => '0.0000000000', 'c_3' => '10.0000000000'],
			['c_1' => '2026-01-03 00:00:00', 'c_5' => '1.0000000000', 'c_3' => '100.0000000000'],
			['c_1' => '2026-01-04 00:00:00', 'c_5' => null, 'c_3' => '1000.0000000000'],
		];
		$expected = [['2026-01-01', null, '1000'], ['2026-01-01', false, '10'], ['2026-01-01', true, '101']];
		foreach (['ASC' => $expected, 'DESC' => array_reverse($expected)] as $direction => $data) {
			$mapper = $this->createMock(FlexibleStorageMapper::class);
			$mapper->method('getColumns')->willReturn($this->columnsWithBoolean());
			$mapper->method('query')->willReturn($rows);
			$service = $this->createServiceWithMapper($mapper, $this->createMock(ReportMapper::class));

			$result = $service->query(7, [
				'aggregate' => true,
				'dimensions' => ['c_1', 'c_5'],
				'measures' => [['column' => 'c_3', 'aggregation' => 'sum']],
				'timeAggregation' => ['column' => 'c_1', 'grouping' => 'month'],
				'sort' => [['column' => 'c_5', 'direction' => $direction]],
			], true);

			$this->assertSame($data, $result['data']);
		}
	}

	public static function topNOnBoolean(): array {
		return [
			'without others' => ['top', 2, false, [[false, '10.0000000000'], [true, '101.0000000000']]],
			'true and others' => ['top', 1, true, [[true, '101.0000000000'], ['others', '11']]],
			'both and others' => ['top', 2, true, [[false, '10.0000000000'], [true, '101.0000000000'], ['others', '1.0000000000']]],
			'null, false and others' => ['flop', 2, true, [[null, '1.0000000000'], [false, '10.0000000000'], ['others', '101.0000000000']]],
			'others starting with a null sum' => ['top', 1, true, [[true, '101.0000000000'], ['others', '10']], null],
		];
	}

	/** @dataProvider topNOnBoolean */
	public function testTopNSortsByBooleanDimension(string $type, int $number, bool $others, array $expected, ?string $sumOfNull = '1.0000000000'): void {
		foreach (['ASC' => $expected, 'DESC' => array_reverse($expected)] as $direction => $data) {
			$mapper = $this->createMock(FlexibleStorageMapper::class);
			$mapper->method('getColumns')->willReturn($this->columnsWithBoolean());
			$mapper->method('query')->willReturn([
				['c_5' => null, 'c_3' => $sumOfNull],
				['c_5' => '0.0000000000', 'c_3' => '10.0000000000'],
				['c_5' => '1.0000000000', 'c_3' => '101.0000000000'],
			]);
			$service = $this->createServiceWithMapper($mapper, $this->createMock(ReportMapper::class));

			$result = $service->query(7, [
				'aggregate' => true,
				'dimensions' => ['c_5'],
				'measures' => [['column' => 'c_3', 'aggregation' => 'sum']],
				'topN' => ['dimension' => 'c_5', 'measure' => 'c_3', 'type' => $type, 'number' => $number, 'others' => $others],
				'sort' => [['column' => 'c_5', 'direction' => $direction]],
			], true);

			$this->assertSame($data, $result['data']);
		}
	}

	/** @param list<array<string,mixed>> $rows */
	private function createService(array $rows): FlexibleStorageService {
		$storageMapper = $this->createMock(FlexibleStorageMapper::class);
		$storageMapper->method('getColumns')->with(7)->willReturn($this->columns());
		$storageMapper->expects($this->once())->method('query')
			->with(7, $this->anything(), $this->anything(), [], true, 0, 0)
			->willReturn($rows);
		return $this->createServiceWithMapper($storageMapper, $this->createMock(ReportMapper::class));
	}

	/** @return list<array<string,mixed>> */
	private function columns(): array {
		return [
			['id' => 1, 'ref' => 'c_1', 'name' => 'Date', 'type' => 'date', 'role' => 'dimension', 'position' => 0, 'nullable' => false, 'defaultAggregation' => null],
			['id' => 2, 'ref' => 'c_2', 'name' => 'Region', 'type' => 'text', 'role' => 'dimension', 'position' => 1, 'nullable' => false, 'defaultAggregation' => null],
			['id' => 3, 'ref' => 'c_3', 'name' => 'Revenue', 'type' => 'decimal', 'role' => 'measure', 'position' => 2, 'nullable' => true, 'defaultAggregation' => 'sum'],
			['id' => 4, 'ref' => 'c_4', 'name' => 'Cost', 'type' => 'decimal', 'role' => 'measure', 'position' => 3, 'nullable' => true, 'defaultAggregation' => 'sum'],
		];
	}

	/** @return list<array<string,mixed>> */
	private function columnsWithBoolean(): array {
		return [...$this->columns(), ['id' => 5, 'ref' => 'c_5', 'name' => 'Active', 'type' => 'boolean', 'role' => 'dimension', 'position' => 4, 'nullable' => true, 'defaultAggregation' => null]];
	}

	private function createServiceWithMapper(FlexibleStorageMapper $storageMapper, ReportMapper $reportMapper, ?ThresholdService $thresholdService = null): FlexibleStorageService {
		$resolver = $this->createMock(DatasetStorageResolver::class);
		$resolver->method('resolve')->willReturn([
			'mode' => DatasetStorageResolver::FLEXIBLE_SHARED,
			'dataset' => ['id' => 7, 'schema_version' => 1],
		]);

		return new FlexibleStorageService(
			$this->createMock(DatasetMapper::class),
			$storageMapper,
			$reportMapper,
			$resolver,
			new FlexibleValueNormalizer(),
			$thresholdService ?? $this->createMock(ThresholdService::class),
			new NullLogger(),
		);
	}
}

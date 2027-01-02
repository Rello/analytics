<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\Analytics\Tests\Controller;

use OCA\Analytics\Controller\ApiDataController;
use OCA\Analytics\Db\DatasetMapper;
use OCA\Analytics\Db\StorageMapper;
use OCA\Analytics\Service\DatasetService;
use OCA\Analytics\Service\FlexibleStorageService;
use OCA\Analytics\Service\ReportService;
use OCA\Analytics\Service\StorageService;
use OCA\Analytics\Service\ThresholdService;
use OCA\Analytics\Service\VariableService;
use OCA\Analytics\Storage\DatasetStorageResolver;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IDateTimeFormatter;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;

class ApiDataControllerTest extends TestCase {
	private const DATASET = ['id' => 42, 'storageMode' => 'legacy', 'dimension1' => 'Reading date', 'dimension2' => 'Source', 'value' => 'Revenue'];
	private const ROW = ['dimension1' => '2026-09-10', 'dimension2' => 'North', 'value' => '12.50'];
	private const FILTER = ['dimension2' => ['option' => 'EQ', 'value' => 'North']];

	private function writeRequest(array $params): IRequest {
		return new class($params) implements IRequest {
			public array $urlParams = ['datasetId' => '42'];
			public function __construct(private array $params) {}
			public function getParams(): array {
				return $this->params;
			}
		};
	}

	public static function rejectedWrites(): iterable {
		foreach (['addDataV4' => ['data' => [self::ROW]], 'deleteDataV4' => ['filter' => self::FILTER]] as $method => $params) {
			yield "$method foreign dataset" => [$method, [], $params, 9003];
			yield "$method flexible dataset" => [$method, ['storageMode' => 'flexible_shared'] + self::DATASET, $params, 9004];
		}
		yield 'missing filter' => ['deleteDataV4', self::DATASET, [], 9002];
		yield 'empty filter' => ['deleteDataV4', self::DATASET, ['filter' => []], 9002];
		yield 'unknown column after valid condition' => ['deleteDataV4', self::DATASET, ['filter' => self::FILTER + ['unknown' => self::FILTER['dimension2']]], 9002];
		yield 'unknown operator' => ['deleteDataV4', self::DATASET, ['filter' => ['Source' => ['option' => 'OTHER', 'value' => 'North']]], 9002];
		yield 'missing condition value' => ['deleteDataV4', self::DATASET, ['filter' => ['Source' => ['option' => 'EQ']]], 9002];
		yield 'empty contains filter' => ['deleteDataV4', self::DATASET, ['filter' => ['Source' => ['option' => 'LIKE', 'value' => '']]], 9002];
		yield 'empty exclusion list' => ['deleteDataV4', self::DATASET, ['filter' => ['Source' => ['option' => 'NOTIN', 'value' => ' , ; ']]], 9002];
		yield 'blank condition after valid filter' => ['deleteDataV4', self::DATASET, ['filter' => self::FILTER + ['dimension1' => ['option' => 'GT', 'value' => '  ']]], 9002];
		yield 'missing data' => ['addDataV4', self::DATASET, [], 9002];
		yield 'empty data' => ['addDataV4', self::DATASET, ['data' => []], 9002];
		yield 'invalid row' => ['addDataV4', self::DATASET, ['data' => ['North']], 9002];
		yield 'missing dimension' => ['addDataV4', self::DATASET, ['data' => [['dimension2' => 'North', 'value' => 12]]], 9002];
		yield 'non-scalar field' => ['addDataV4', self::DATASET, ['data' => [['value' => []] + self::ROW]], 9002];
		yield 'boolean value' => ['addDataV4', self::DATASET, ['data' => [['value' => true] + self::ROW]], 9002];
	}

	/** @dataProvider rejectedWrites */
	public function testRejectedWriteNeverTouchesStorage(string $method, array $metadata, array $params, int $code): void {
		$datasets = $this->createMock(DatasetService::class);
		$datasets->expects($this->once())->method('readOwn')->with(42)->willReturn($metadata);
		$datasets->expects($this->never())->method('provider');
		$reports = $this->createMock(ReportService::class);
		$reports->expects($this->never())->method('increaseVersionByDataset');
		$storage = $this->createMock(StorageService::class);
		$storage->expects($this->never())->method('update');
		$storage->expects($this->never())->method('deleteWithFilter');
		$variables = $this->createMock(VariableService::class);
		$variables->expects($this->never())->method('replaceFilterVariables');
		$response = $this->createController($this->writeRequest($params), $datasets, $storage, $variables, $reports)->$method(99);

		$this->assertSame(200, $response->getStatus());
		$this->assertFalse($response->getData()['success']);
		$this->assertSame($code, $response->getData()['error']['code']);
		$this->assertNotEmpty($response->getData()['error']['message']);
	}

	public static function addBatches(): iterable {
		$other = ['Reading date' => '2026-09-11', 'Source' => 'South', 'Revenue' => '0'];
		$invalid = ['value' => 'not numeric'] + self::ROW;
		$failed = ['dimension2' => 'Rejected'] + self::ROW;
		$north = ['2026-09-10', 'North', '12.50'];
		$south = ['2026-09-11', 'South', '0.00'];
		yield 'insert and update using technical and configured names' => [[self::ROW, $other], [$north, $south], null];
		yield 'invalid numeric value' => [[$invalid], [], 9002];
		yield 'database exception' => [[$failed], [], 9001];
		yield 'threshold failure after successful insert' => [[self::ROW], [$north], 9001, true];
		yield 'invalid number between successful writes' => [[self::ROW, $invalid, $other], [$north, $south], 9002];
		yield 'failed storage before successful update' => [[$failed, $other], [$south], 9001];
		yield 'missing field after successful insert' => [[self::ROW, ['Source' => 'South']], [$north], 9002];
	}

	/** @dataProvider addBatches */
	public function testAddDataV4ReportsRowFailuresAndRefreshesOnlyChangedDatasets(array $rows, array $expectedWrites, ?int $code, bool $thresholdFailure = false): void {
		$datasets = $this->createMock(DatasetService::class);
		$datasets->expects($this->once())->method('readOwn')->with(42)->willReturn(self::DATASET);
		$datasets->expects($this->exactly($expectedWrites ? 1 : 0))->method('provider')->with(42);
		$reports = $this->createMock(ReportService::class);
		$reports->expects($this->exactly($expectedWrites ? 1 : 0))->method('increaseVersionByDataset')->with(42);
		$reports->expects($this->exactly(count($expectedWrites)))->method('reportsForDataset')->with(42)->willReturn([['id' => 17]]);
		$thresholds = $this->createMock(ThresholdService::class);
		$validation = $thresholds->expects($this->exactly(count($expectedWrites)))->method('validate')->with(17);
		if ($thresholdFailure) {
			$validation->willThrowException(new \RuntimeException('private notification details'));
		}
		$resolver = $this->createMock(DatasetStorageResolver::class);
		$resolver->method('resolve')->with(42)->willReturn(['mode' => DatasetStorageResolver::LEGACY]);
		$variables = $this->createMock(VariableService::class);
		$variables->method('replaceTextVariablesSingle')->willReturnArgument(0);
		$writes = [];
		$mapper = $this->createMock(StorageMapper::class);
		$attempts = count($expectedWrites) + ($code === 9001 && !$thresholdFailure ? 1 : 0);
		$mapper->expects($this->exactly($attempts))->method('create')->with(42)->willReturnCallback(static function ($id, $date, $source, $value) use (&$writes) {
			if ($source === 'Rejected') {
				throw new \RuntimeException('private database details');
			}
			$writes[] = [$date, $source, $value];
			return $source === 'North' ? 'insert' : 'update';
		});
		$storage = new StorageService(new NullLogger(), $mapper, $resolver, $this->createMock(FlexibleStorageService::class),
			$thresholds, $variables, $reports);
		$request = $this->writeRequest(['datasetId' => 99, 'data' => $rows]);
		$response = $this->createController($request, $datasets, $storage, $variables, $reports)->addDataV4(99);
		$this->assertSame($expectedWrites, $writes);
		$this->assertSame(200, $response->getStatus());
		if ($code === null) {
			$this->assertSame(['success' => true, 'message' => 'Data update successful'], $response->getData());
		} else {
			$this->assertFalse($response->getData()['success']);
			$this->assertSame($code, $response->getData()['error']['code']);
			$this->assertNotEmpty($response->getData()['error']['message']);
			$this->assertStringNotContainsString('private', $response->getData()['error']['message']);
			if ($thresholdFailure) {
				$this->assertStringContainsString('Threshold', $response->getData()['error']['message']);
			}
			if ($expectedWrites) {
				$this->assertStringContainsString(count($expectedWrites) . ' row(s) written', $response->getData()['error']['message']);
			}
		}
	}

	public function testDeleteDataV4ResolvesDateVariablesAndReturnsDeletionCount(): void {
		$request = $this->writeRequest([
			'filter' => self::FILTER + [
				'Reading date' => ['option' => 'LT', 'value' => '%last 5 days%'],
			],
		]);
		$datasetService = $this->createMock(DatasetService::class);
		$datasetService->method('readOwn')->with(42)->willReturn(self::DATASET);
		$datasetService->expects($this->once())->method('provider')->with(42);
		$clock = $this->createMock(ITimeFactory::class);
		$clock->method('now')->willReturn(new \DateTimeImmutable('2026-09-15 13:47:23'));
		$variableService = new VariableService(new NullLogger(), $this->createMock(DatasetMapper::class),
			$this->createMock(IDateTimeFormatter::class), $clock, $this->createMock(\OCA\Analytics\Db\FlexibleStorageMapper::class));
		$storageService = $this->createMock(StorageService::class);
		$storageService->expects($this->once())
			->method('deleteWithFilter')
			->with(42, [
				'filter' => self::FILTER + [
					'dimension1' => ['option' => 'LT', 'value' => '2026-09-10 00:00:00'],
				],
			])
			->willReturn(7);

		$response = $this->createController($request, $datasetService, $storageService, $variableService)
			->deleteDataV4(99);

		$this->assertSame(200, $response->getStatus());
		$this->assertSame([
			'success' => true,
			'message' => 'Data deleted',
			'delete' => 7,
		], $response->getData());
	}

	public function testDataGetV3RejectsForgedReportBeforeStorageRead(): void {
		$request = $this->getMockBuilder(IRequest::class)->addMethods(['getParams'])->getMock();
		$request->method('getParams')->willReturn([]);
		$reportService = $this->createMock(ReportService::class);
		$reportService->expects($this->once())->method('readOwnDatasetReport')->with(42)->willReturn([]);
		$storageService = $this->createMock(StorageService::class);
		$storageService->expects($this->never())->method('read');
		$response = $this->createController($request, $this->createMock(DatasetService::class),
			$storageService, $this->createMock(VariableService::class), $reportService)->dataGetV3(42);
		$this->assertSame(['message' => 'No data available for given report id'], $response->getData());
	}

	public function testDataGetV3ReadsAuthorizedReport(): void {
		$request = $this->getMockBuilder(IRequest::class)->addMethods(['getParams'])->getMock();
		$request->method('getParams')->willReturn([]);
		$metadata = ['type' => 2, 'dataset' => 77, 'filteroptions' => '{}'];
		$reportService = $this->createMock(ReportService::class);
		$reportService->method('readOwnDatasetReport')->with(42)->willReturn($metadata);
		$storageService = $this->createMock(StorageService::class);
		$storageService->expects($this->once())->method('read')->with(77, $metadata)
			->willReturn(['data' => [['dimension1' => 'safe']]]);
		$response = $this->createController($request, $this->createMock(DatasetService::class),
			$storageService, $this->createMock(VariableService::class), $reportService)->dataGetV3(42);
		$this->assertSame([['dimension1' => 'safe']], $response->getData());
	}

	private function createController(
		IRequest $request,
		DatasetService $datasetService,
		StorageService $storageService,
		VariableService $variableService,
		?ReportService $reportService = null
	): ApiDataController {
		return new ApiDataController(
			'analytics',
			$request,
			$this->createMock(LoggerInterface::class),
			$datasetService,
			$reportService ?? $this->createMock(ReportService::class),
			$storageService,
			$this->createMock(StorageMapper::class),
			$this->createMock(IDateTimeFormatter::class),
			$variableService
		);
	}
}

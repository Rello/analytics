<?php
namespace OCA\Analytics\Tests\Service;

use OCA\Analytics\Activity\ActivityManager;
use OCA\Analytics\BackgroundJob\StartOfDay;
use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Db\DataloadMapper;
use OCA\Analytics\Db\StorageMapper;
use OCA\Analytics\Notification\NotificationManager;
use OCA\Analytics\Service\DataloadService;
use OCA\Analytics\Service\DatasetService;
use OCA\Analytics\Service\FlexibleStorageService;
use OCA\Analytics\Service\ReportService;
use OCA\Analytics\Service\StorageService;
use OCA\Analytics\Service\ThresholdService;
use OCA\Analytics\Service\VariableService;
use OCA\Analytics\Storage\DatasetStorageResolver;
use OCA\Analytics\Tests\Stubs\FakeL10N;
use OCP\AppFramework\Http\NotFoundResponse;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;

class DataloadServiceTest extends TestCase {
	public function testFileImportUsesLastColumnAndReportsPartialFailure(): void {
		$source = $this->createMock(DatasourceController::class);
		$source->method('read')->willReturn(['error' => 0, 'data' => [
			['A', '12.345'], ['B', 'May', '999', '22'], ['C', 'June', 'invalid'],
		]]);
		$datasets = $this->createMock(DatasetService::class);
		$datasets->method('readOwn')->willReturn(['id' => 42]);
		$datasets->expects($this->once())->method('provider')->with(42);
		$storage = $this->createMock(StorageService::class);
		$rows = [];
		$storage->method('update')->willReturnCallback(static function ($id, $first, $second, $value) use (&$rows) {
			if ($value === 'invalid') {
				return ['insert' => 0, 'update' => 0, 'error' => 1, 'message' => 'Invalid number'];
			}
			$rows[] = [$id, $first, $second, $value];
			return ['insert' => 1, 'update' => 0, 'error' => 0];
		});
		$service = $this->createService($source, $this->createMock(DataloadMapper::class), $datasets, storageService: $storage);
		$result = $service->importFile(42, '/data.csv', true);
		$this->assertSame([[42, 'A', null, '12.345'], [42, 'B', 'May', '22']], $rows);
		$this->assertSame(['insert' => 2, 'update' => 0, 'error' => 1, 'message' => 'Invalid number'], $result);
	}

	public function testManualEntryAndClipboardPreserveThreeFractionalDigits(): void {
		$datasets = $this->createMock(DatasetService::class);
		$datasets->method('readOwn')->willReturn(['id' => 42]);
		$storage = $this->createMock(StorageService::class);
		$storage->expects($this->exactly(2))->method('update')->with(42, 'A', 'B', '12.345')
			->willReturn(['insert' => 1, 'update' => 0, 'validate' => '']);
		$service = $this->createService($this->createMock(DatasourceController::class),
			$this->createMock(DataloadMapper::class), $datasets, storageService: $storage);

		$this->assertSame(1, $service->updateData(42, 'A', 'B', '12.345', true)['insert']);
		$this->assertSame(1, $service->importClipboard(42, 'A;B;12.345', true)['insert']);
	}

	/** @dataProvider invalidDeletionOptions */
	public function testInvalidStoredDeletionJobCannotCountOrDeleteRows(string $options): void {
		$loads = $this->createMock(DataloadMapper::class);
		$metadata = ['datasource' => '0', 'dataset' => 11, 'option' => $options];
		$loads->method('readOwnById')->willReturn($metadata);
		$loads->method('getDataloadById')->willReturn($metadata);
		$datasets = $this->createMock(DatasetService::class);
		$datasets->method('read')->willReturn(['storageMode' => 'legacy']);
		$storage = $this->createMock(StorageService::class);
		$storage->expects($this->never())->method('deleteWithFilterSimulate');
		$storage->expects($this->never())->method('deleteWithFilter');
		$service = $this->createService($this->createMock(DatasourceController::class), $loads, $datasets, storageService: $storage);

		$this->assertNotEmpty($service->getDataFromDatasource(42)['error']);
		foreach ([true, false] as $enforceOwnership) {
			$result = $service->execute(42, null, $enforceOwnership);
			$this->assertSame(1, $result['error']);
			$this->assertSame(0, $result['delete']);
		}
	}

	public static function invalidDeletionOptions(): array {
		return [
			'incomplete saved job' => ['{}'],
			'invalid JSON' => ['{'],
			'unknown column' => ['{"filterDimension":"obsolete","filterOption":"EQ","filterValue":"0"}'],
			'unknown operator' => ['{"filterDimension":"dimension2","filterOption":"obsolete","filterValue":"%currentday%"}'],
			'missing value' => ['{"filterDimension":"dimension1","filterOption":"LIKE"}'],
			'empty contains' => ['{"filterDimension":"dimension1","filterOption":"LIKE","filterValue":" "}'],
			'empty exclusion list' => ['{"filterDimension":"dimension1","filterOption":"NOTIN","filterValue":";,"}'],
		];
	}

	public function testDeletionExecutionUsesTheSameLiteralFilterAsSimulation(): void {
		$value = 'Sales "North"';
		$options = ['filterDimension' => 'c_2', 'filterOption' => 'EQ', 'filterValue' => $value];
		$loads = $this->createMock(DataloadMapper::class);
		$loads->method('readOwnById')->willReturn(['datasource' => 0, 'dataset' => 11, 'option' => json_encode($options)]);
		$datasets = $this->createMock(DatasetService::class);
		$datasets->method('read')->willReturn(['storageMode' => 'flexible_shared', 'columns' => [['role' => 'dimension', 'ref' => 'c_2']]]);
		$variables = $this->createMock(VariableService::class);
		$variables->method('replaceFilterVariables')->willReturnArgument(0);
		$storage = $this->createMock(StorageService::class);
		$expected = ['filter' => ['c_2' => ['option' => 'EQ', 'value' => $value]]];
		$storage->expects($this->once())->method('deleteWithFilterSimulate')->with(11, $expected)->willReturn(['count' => 1]);
		$storage->expects($this->once())->method('deleteWithFilter')->with(11, $expected)->willReturn(1);
		$service = $this->createService($this->createMock(DatasourceController::class), $loads, $datasets, storageService: $storage, variableService: $variables);

		$this->assertSame(1, $service->execute(42)['delete']);
	}

	public function testDataloadUpdateValidatesOptionsForTheStoredDatasourceBeforeWriting(): void {
		$options = '{"mode":"unavailable"}';
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->method('readOwnById')->with(42)->willReturn(['datasource' => DatasourceController::DATASET_TYPE_LOCAL_CSV]);
		$dataloadMapper->expects($this->never())->method('update');
		$datasourceController = $this->createMock(DatasourceController::class);
		$datasourceController->expects($this->once())->method('encodeOptionsForStorage')
			->with(DatasourceController::DATASET_TYPE_LOCAL_CSV, $options)
			->willThrowException(new \InvalidArgumentException('Invalid source choice'));
		$service = $this->createService($datasourceController, $dataloadMapper);

		$this->expectExceptionMessage('Invalid source choice');
		$service->update(42, 'Data load', $options, '');
	}

	public function testGetDataFromDatasourceDisablesCacheValidation(): void {
		$datasourceController = $this->createMock(DatasourceController::class);
		$datasourceController->expects($this->once())
			->method('read')
			->with(
				DatasourceController::DATASET_TYPE_EXTERNAL_CSV,
				$this->callback(function ($metadata) {
					$this->assertSame('u1', $metadata['user_id']);
					$this->assertArrayNotHasKey('cacheKey', $metadata);
					$this->assertSame('persisted-cache', json_decode($metadata['link'], true)['cacheKey']);
					return true;
				}),
				false
			)
			->willReturn([
				'header' => ['d1', 'd2', 'value'],
				'dimensions' => ['d1', 'd2'],
				'data' => [['x', 'y', 1]],
				'error' => 0,
			]);

		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('readOwnById')
			->with(42)
			->willReturn([
				'datasource' => DatasourceController::DATASET_TYPE_EXTERNAL_CSV,
				'dataset' => 11,
				'user_id' => 'u1',
				'option' => '{"link":"https://example.org/data.csv","cacheKey":"persisted-cache"}',
				'cacheKey' => 'request-key-should-not-be-used',
			]);

		$service = $this->createService($datasourceController, $dataloadMapper);
		$result = $service->getDataFromDatasource(42);

		$this->assertSame(11, $result['datasetId']);
		$this->assertSame(0, $result['error']);
	}

	public function testGetDataFromDatasourceOverridesFileForFlowExecution(): void {
		$datasourceController = $this->createMock(DatasourceController::class);
		$datasourceController->expects($this->once())
			->method('read')
			->with(
				DatasourceController::DATASET_TYPE_LOCAL_JSON,
				$this->callback(function ($metadata) {
					$option = json_decode($metadata['link'], true);
					$this->assertSame('/flow/R&amp;D/import.json', $option['link']);
					$this->assertSame('/flow/R&D/import.json', $option['file']);
					$this->assertSame('items/{name,value}', $option['path']);
					return true;
				}),
				false
			)
			->willReturn([
				'header' => ['d1', 'd2', 'value'],
				'dimensions' => ['d1', 'd2'],
				'data' => [['x', 'y', 1]],
				'error' => 0,
			]);

		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('readOwnById')
			->with(42)
			->willReturn([
				'datasource' => DatasourceController::DATASET_TYPE_LOCAL_JSON,
				'dataset' => 11,
				'user_id' => 'u1',
				'option' => '{"link":"/configured/import.json","path":"items/{name,value}"}',
			]);

		$service = $this->createService($datasourceController, $dataloadMapper);
		$result = $service->getDataFromDatasource(42, '/flow/R&D/import.json');

		$this->assertSame(11, $result['datasetId']);
		$this->assertSame(0, $result['error']);
	}

	public function testCreateRejectsUnownedDataset(): void {
		$datasetService = $this->createMock(DatasetService::class);
		$datasetService->expects($this->once())
			->method('readOwn')
			->with(77)
			->willReturn(false);

		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->never())->method('create');

		$service = $this->createService(
			$this->createMock(DatasourceController::class),
			$dataloadMapper,
			$datasetService
		);

		$this->assertSame(0, $service->create(77, 0));
	}

	public function testUpdateDataRejectsUnownedDataset(): void {
		$datasetService = $this->createMock(DatasetService::class);
		$datasetService->expects($this->once())
			->method('readOwn')
			->with(77)
			->willReturn(false);

		$storageService = $this->createMock(StorageService::class);
		$storageService->expects($this->never())->method('update');

		$service = $this->createService(
			$this->createMock(DatasourceController::class),
			$this->createMock(DataloadMapper::class),
			$datasetService,
			null,
			$storageService
		);

		$this->assertFalse($service->updateData(77, 'a', 'b', '1', true));
	}

	public function testUpdateDataRejectsForgedReportDataset(): void {
		$reportService = $this->createMock(ReportService::class);
		$reportService->expects($this->once())->method('readOwnDatasetReport')->with(42)->willReturn([]);
		$storageService = $this->createMock(StorageService::class);
		$storageService->expects($this->never())->method('update');
		$service = $this->createService(
			$this->createMock(DatasourceController::class),
			$this->createMock(DataloadMapper::class), null, $reportService, $storageService
		);
		$this->assertFalse($service->updateData(42, 'a', 'b', '1', false));
	}

	public function testGetDataFromDatasourceRejectsUnownedDataload(): void {
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('readOwnById')
			->with(42)
			->willReturn(false);
		$dataloadMapper->expects($this->never())->method('getDataloadById');

		$datasourceController = $this->createMock(DatasourceController::class);
		$datasourceController->expects($this->never())->method('read');

		$service = $this->createService($datasourceController, $dataloadMapper);

		$this->assertInstanceOf(NotFoundResponse::class, $service->getDataFromDatasource(42));
	}

	public function testExecuteRejectsUnownedDataload(): void {
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('readOwnById')
			->with(42)
			->willReturn(false);

		$service = $this->createService(
			$this->createMock(DatasourceController::class),
			$dataloadMapper
		);

		$result = $service->execute(42);

		$this->assertSame(1, $result['error']);
		$this->assertSame(0, $result['insert']);
		$this->assertSame(0, $result['update']);
		$this->assertSame(0, $result['delete']);
	}

	public function testExecutePreservesDatasourceErrorMessage(): void {
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('readOwnById')
			->with(42)
			->willReturn([
				'datasource' => DatasourceController::DATASET_TYPE_EXTERNAL_CSV,
				'dataset' => 11,
				'user_id' => 'u1',
				'option' => '{"link":"http://10.0.0.150/data.csv"}',
			]);

		$datasourceController = $this->createMock(DatasourceController::class);
		$datasourceController->expects($this->once())
			->method('read')
			->willReturn([
				'header' => [],
				'dimensions' => [],
				'data' => [],
				'error' => 'Internal URL is not allowed by server configuration',
			]);

		$service = $this->createService($datasourceController, $dataloadMapper);
		$result = $service->execute(42);

		$this->assertSame(1, $result['error']);
		$this->assertSame('Internal URL is not allowed by server configuration', $result['message']);
	}

	public function testOutdatedConfirmationCannotRunAReplacement(): void {
		$append = ['dataset' => 11, 'datasource' => 1, 'user_id' => 'u1', 'option' => '{"delete":"false"}'];
		$replace = array_replace($append, ['option' => '{"delete":"true"}']);
		$jobs = $this->createMock(DataloadMapper::class);
		// First a stale tab, then a change while the provider reads its data.
		$jobs->expects($this->exactly(3))->method('readOwnById')->with(42)->willReturn($replace, $append, $replace);
		$jobs->expects($this->never())->method('beginTransaction');
		$source = $this->createMock(DatasourceController::class);
		$source->expects($this->once())->method('read')->willReturn(['error' => 0, 'data' => [['A', 1]]]);
		$storage = $this->createMock(StorageService::class);
		$storage->expects($this->never())->method('delete');
		$storage->expects($this->never())->method('update');
		$service = $this->createService($source, $jobs, storageService: $storage);
		foreach (['before confirmation', 'during provider request'] as $case) {
			$result = $service->execute(42, revision: $service->revision($append));
			$this->assertSame(1, $result['error'], $case);
			$this->assertSame(0, $result['delete']);
			$this->assertStringContainsString('changed', $result['message']);
		}
	}

	public function testScheduledLoadStopsWhenSourceChangesDuringRead(): void {
		$job = ['dataset' => 11, 'datasource' => 1, 'user_id' => 'u1', 'option' => '{"delete":"false"}'];
		$jobs = $this->createMock(DataloadMapper::class);
		$jobs->expects($this->exactly(2))->method('getDataloadById')->with(42)
			->willReturn($job, array_replace($job, ['option' => '{"delete":"true"}']));
		$jobs->expects($this->never())->method('beginTransaction');
		$source = $this->createMock(DatasourceController::class);
		$source->expects($this->once())->method('read')->willReturn(['error' => 0, 'data' => [['A', 1]]]);
		$result = $this->createService($source, $jobs)->execute(42, null, false);
		$this->assertSame(1, $result['error']);
		$this->assertSame(0, $result['delete']);
		$this->assertStringContainsString('changed', $result['message']);
	}

	public function testMalformedSourceRowsCannotEmptyAFlexibleDataset(): void {
		$jobs = $this->createMock(DataloadMapper::class);
		$jobs->method('readOwnById')->willReturn(['dataset' => 11, 'datasource' => 1, 'user_id' => 'u1', 'option' => '{"delete":"true"}']);
		$datasets = $this->createMock(DatasetService::class);
		$datasets->method('read')->willReturn(['storageMode' => 'flexible_shared', 'schemaVersion' => 1]);
		$source = $this->createMock(DatasourceController::class);
		$source->method('read')->willReturn(['error' => 0, 'header' => ['A'], 'data' => null]);
		$result = $this->createService($source, $jobs, $datasets)->execute(42);
		$this->assertSame(1, $result['error']);
		$this->assertSame(0, $result['delete']);
		$this->assertSame('Invalid data source result', $result['message']);
	}

	public function testExecuteNormalizesTwoColumnRowsForStorage(): void {
		$metadata = [
			'id' => 42,
			'datasource' => DatasourceController::DATASET_TYPE_LOCAL_CSV,
			'dataset' => 11,
			'user_id' => 'u1',
			'option' => '{"link":"/EXPENDITURE.CATEGORIES.csv"}',
		];
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->exactly(2))
			->method('readOwnById')
			->with(42)
			->willReturn($metadata);

		$datasourceController = $this->createMock(DatasourceController::class);
		$datasourceController->expects($this->once())
			->method('read')
			->with(
				DatasourceController::DATASET_TYPE_LOCAL_CSV,
				$this->callback(function (array $dataloadMetadata): bool {
					$this->assertSame('u1', $dataloadMetadata['user_id']);
					return true;
				}),
				false
			)
			->willReturn([
				'header' => ['CATEGORY', 'EURO'],
				'dimensions' => ['CATEGORY'],
				'data' => [['ENTERTAINMENT', '9798']],
				'error' => 0,
			]);

		$storageService = $this->createMock(StorageService::class);
		$storageService->expects($this->once())
			->method('getRecordCount')
			->with(11, 'u1')
			->willReturn(['count' => 1]);
		$storageService->expects($this->once())
			->method('update')
			->with(11, 'ENTERTAINMENT', null, '9798', 'u1', null, null, false)
			->willReturn(['insert' => 0, 'update' => 0, 'error' => 0]);

		$service = $this->createService(
			$datasourceController,
			$dataloadMapper,
			null,
			null,
			$storageService
		);

		$result = $service->execute(42);

		$this->assertSame(0, $result['error']);
	}

	public function testExecutePreservesStorageErrorMessage(): void {
		$metadata = [
			'id' => 42,
			'datasource' => DatasourceController::DATASET_TYPE_EXTERNAL_CSV,
			'dataset' => 11,
			'user_id' => 'u1',
			'option' => '{"link":"https://example.org/data.csv"}',
		];
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->exactly(2))
			->method('readOwnById')
			->with(42)
			->willReturn($metadata);

		$datasourceController = $this->createMock(DatasourceController::class);
		$datasourceController->expects($this->once())
			->method('read')
			->willReturn([
				'header' => ['Object', 'Date', 'Value'],
				'dimensions' => ['Object', 'Date'],
				'data' => [['Solar', '09/2026', 'invalid']],
				'error' => 0,
			]);

		$storageService = $this->createMock(StorageService::class);
		$storageService->method('getRecordCount')->willReturn(['count' => 1]);
		$storageService->expects($this->once())
			->method('update')
			->willReturn([
				'insert' => 0,
				'update' => 0,
				'error' => 1,
				'message' => 'Last field must be a valid number',
			]);

		$service = $this->createService(
			$datasourceController,
			$dataloadMapper,
			null,
			null,
			$storageService
		);
		$result = $service->execute(42);

		$this->assertSame(1, $result['error']);
		$this->assertSame('Last field must be a valid number', $result['message']);
	}

	/** @dataProvider classicLoadCases */
	public function testClassicLoadPreservesCommittedRows(array $rows, bool $replace, array $expected, int $errors, ?string $message = null): void {
		// Share a transaction between the job and fact mappers, as in Nextcloud.
		$db = new \PDO('sqlite::memory:');
		$db->exec("CREATE TABLE facts (dataset INTEGER, label TEXT CHECK (label <> 'rejected'), value NUMERIC)");
		$db->exec("INSERT INTO facts VALUES (11, 'old', 12), (12, 'other', 7)");
		$db->exec('CREATE TABLE report (version INTEGER)');
		$db->exec('INSERT INTO report VALUES (42)');
		$jobs = $this->createMock(DataloadMapper::class);
		$jobs->method('readOwnById')->with(42)->willReturn([
			'datasource' => DatasourceController::DATASET_TYPE_LOCAL_SPREADSHEET, 'dataset' => 11,
			'user_id' => 'u1', 'option' => json_encode(['delete' => $replace ? 'true' : 'false']),
		]);
		foreach (['beginTransaction', 'commit', 'rollBack'] as $method) {
			$jobs->method($method)->willReturnCallback([$db, $method]);
		}
		$source = $this->createMock(DatasourceController::class);
		$source->method('read')->willReturn(['header' => ['Item', 'Rate'], 'data' => $rows, 'error' => 0]);

		$facts = $this->createMock(StorageMapper::class);
		$facts->method('getRecordCount')->willReturn(['count' => 1]);
		$facts->method('delete')->with(11, '*', '*', 'u1')->willReturnCallback(static function (int $dataset) use ($db) {
			$statement = $db->prepare('DELETE FROM facts WHERE dataset = ?');
			$statement->execute([$dataset]);
			return $statement->rowCount();
		});
		$facts->method('create')->willReturnCallback(static function ($dataset, $label, $dimension, $value) use ($db) {
			$db->prepare('INSERT INTO facts VALUES (?, ?, ?)')->execute([$dataset, $label, $value]);
			return 'insert';
		});
		$resolver = $this->createMock(DatasetStorageResolver::class);
		$resolver->method('resolve')->willReturn(['mode' => DatasetStorageResolver::LEGACY]);
		$variables = $this->createMock(VariableService::class);
		$variables->method('replaceTextVariablesSingle')->willReturnArgument(0);
		$reports = $this->createMock(ReportService::class);
		$reports->method('reportsForDataset')->willReturn([['id' => 9]]);
		$reports->method('increaseVersionByDataset')->with(11)->willReturnCallback(
			static fn () => $db->exec('UPDATE report SET version = version + 1') === 1
		);
		$thresholds = $this->createMock(ThresholdService::class);
		$notifications = [];
		$thresholds->method('validate')->willReturnCallback(
			static function ($report, $label, $dimension, $value) use (&$notifications, $db) {
				$notifications[] = [$label, (float)$value, $db->inTransaction()];
				if ($label === 'alert failure') {
					throw new \RuntimeException('Notification failed');
				}
			}
		);
		$storage = new StorageService(new NullLogger(), $facts, $resolver, $this->createMock(FlexibleStorageService::class), $thresholds, $variables, $reports);
		$datasets = $this->createMock(DatasetService::class);
		$written = array_diff_key($expected, ['old' => true]);
		$deleted = (int)!isset($expected['old']);
		$datasets->expects($written || $deleted ? $this->once() : $this->never())->method('provider')->with(11);
		$service = $this->createService($source, $jobs, $datasets, $reports, $storage);

		$result = $service->execute(42);

		$this->assertFalse($db->inTransaction());
		$this->assertSame($expected === ['old' => 12] ? 42 : 43, $db->query('SELECT version FROM report')->fetchColumn());
		$this->assertSame($expected, $db->query('SELECT label, value FROM facts WHERE dataset = 11 ORDER BY label')->fetchAll(\PDO::FETCH_KEY_PAIR));
		$this->assertSame(['other' => 7], $db->query('SELECT label, value FROM facts WHERE dataset = 12')->fetchAll(\PDO::FETCH_KEY_PAIR));
		$this->assertSame(count($written), $result['insert']);
		$this->assertSame($deleted, $result['delete']);
		$this->assertSame(0, $result['update']);
		$this->assertSame($errors, $result['error']);
		$this->assertSame($message, $result['message'] ?? null);
		$this->assertSame(count($written), count($notifications));
		foreach ($notifications as [$label, $value, $inTransaction]) {
			$this->assertSame($written[$label], $value);
			if ($replace) {
				$this->assertFalse($inTransaction);
			}
		}
	}

	public static function classicLoadCases(): array {
		$valid = ['A', 0.25];
		$invalid = ['B', '#DIV/0!'];
		$message = 'Last field must be a valid number';
		return [
			'invalid percentage' => [[['B', 'N/A']], true, ['old' => 12], 1, $message],
			'formula error after a full batch' => [[...array_fill(0, 501, $valid), $invalid], true, ['old' => 12], 1, $message],
			'storage failure' => [[$valid, ['rejected', 1]], true, ['old' => 12], 1, 'Storage operation failed; see preceding Analytics log entry'],
			'short row' => [[$valid, ['B']], true, ['old' => 12], 1, 'Data rows with only one column cannot be loaded'],
			'valid replacement' => [[$valid], true, ['A' => 0.25], 0],
			'threshold failure after commit' => [[['alert failure', 0.5], $valid], true, ['A' => 0.25, 'alert failure' => 0.5], 1, 'Threshold evaluation failed after saving data'],
			'empty replacement' => [[], true, [], 0],
			'ordinary load keeps valid rows' => [[$valid, $invalid], false, ['A' => 0.25, 'old' => 12], 1, $message],
		];
	}

	public function testClassicReplacementRollsBackOnException(): void {
		$jobs = $this->createMock(DataloadMapper::class);
		$jobs->method('getDataloadById')->with(42)->willReturn([
			'datasource' => DatasourceController::DATASET_TYPE_LOCAL_CSV, 'dataset' => 11,
			'user_id' => 'u2', 'option' => '{"delete":"true"}',
		]);
		$jobs->expects($this->once())->method('beginTransaction');
		$jobs->expects($this->once())->method('rollBack');
		$jobs->expects($this->never())->method('commit');
		$source = $this->createMock(DatasourceController::class);
		$source->method('read')->willReturn(['data' => [['A', 1]], 'error' => 0]);
		$storage = $this->createMock(StorageService::class);
		$storage->expects($this->once())->method('delete')->with(11, '*', '*', 'u2')->willReturn(true);
		$storage->expects($this->once())->method('update')->willThrowException(new \RuntimeException('Write interrupted'));
		$service = $this->createService($source, $jobs, storageService: $storage);

		$this->expectExceptionMessage('Write interrupted');
		$service->execute(42, null, false);
	}

	/** @dataProvider registeredSources */
	public function testStartOfDayLoadUsesStoredProviderOptionsAndOwner(int $source, string $options): void {
		$load = [
			'id' => 42, 'name' => 'Morning', 'schedule' => 'b', 'dataset' => 11,
			'datasource' => $source, 'option' => $options, 'user_id' => 'u2',
		];
		$loads = $this->createMock(DataloadMapper::class);
		$loads->expects($this->once())->method('getDataloadBySchedule')->with('b')->willReturn([$load]);
		$loads->expects($this->never())->method('readOwnById');
		$loads->method('getDataloadById')->with(42)->willReturn($load);
		$datasources = $this->createMock(DatasourceController::class);
		$datasources->expects($this->once())->method('read')->with(
			$source,
			$this->callback(static fn (array $metadata): bool => $metadata['user_id'] === 'u2' && $metadata['link'] === $options),
			false
		)->willReturn(['header' => ['Region', 'Team', 'Count'], 'data' => [['West', 'Sales', 2]], 'error' => 0]);

		$storage = $this->createMock(StorageService::class);
		$storage->method('getRecordCount')->with(11, 'u2')->willReturn(['count' => 0]);
		$storage->expects($this->once())->method('update')->with(11, 'West', 'Sales', 2, 'u2')
			->willReturn(['insert' => 1, 'update' => 0, 'error' => 0]);
		$service = $this->createService($datasources, $loads, storageService: $storage);
		$clock = $this->createMock(ITimeFactory::class);
		$clock->method('now')->willReturn(new \DateTimeImmutable('2026-03-11 00:05:00'));

		(new StartOfDay($clock, new NullLogger(), $service))->run(null);
	}

	public static function registeredSources(): array {
		return [
			'Tables view' => [9955, '{"tableId":"12:3","columns":"1,2,3","timestamp":"false"}'],
			'Forms' => [9966, '{"formId":"9","timestamp":"false"}'],
		];
	}

	public function testBlockedSourceCannotCreateCopyOrReplaceRows(): void {
		$source = $this->createMock(DatasourceController::class);
		$source->expects($this->exactly(2))->method('assertAvailable')->with(1)
			->willThrowException(new \InvalidArgumentException('Blocked'));
		$source->expects($this->exactly(2))->method('read')->with(1, $this->anything(), false)
			->willReturn(['blocked' => true, 'error' => 'Blocked', 'data' => []]);
		$loads = $this->createMock(DataloadMapper::class);
		$loads->method('readOwnById')->willReturn(['dataset' => 11, 'datasource' => 1,
			'option' => '{"delete":"true"}', 'storage_mapping' => '{"mapping":"original"}']);
		foreach (['create', 'copy', 'update', 'beginTransaction'] as $method) {
			$loads->expects($this->never())->method($method);
		}
		$datasets = $this->createMock(DatasetService::class);
		$datasets->method('readOwn')->willReturn(['id' => 11]);
		$datasets->expects($this->never())->method('read');
		$datasets->expects($this->never())->method('provider');
		$storage = $this->createMock(StorageService::class);
		$storage->expects($this->never())->method('delete');
		$storage->expects($this->never())->method('update');
		$service = $this->createService($source, $loads, $datasets, storageService: $storage);
		$this->assertSame(['insert' => 0, 'update' => 0, 'error' => 'Blocked'], $service->importFile(11, 'file.csv', true));
		$this->assertTrue($service->execute(42, 'flow.csv')['blocked']);
		foreach (['create' => [11, 1], 'copy' => [42]] as $method => $args) {
			try {
				$service->$method(...$args);
				$this->fail('Blocked data load accepted');
			} catch (\InvalidArgumentException $e) {
				$this->assertSame('Blocked', $e->getMessage());
			}
		}
	}

	public function testScheduleSkipsOnlyBlockedLoadsAndResumesWithoutChangingSchedule(): void {
		$jobs = [];
		foreach ([1, 4, 9955] as $source) {
			$jobs[$source] = ['id' => $source, 'dataset' => 11, 'user_id' => 'owner', 'schedule' => 'h',
				'name' => 'Job ' . $source, 'option' => '{}', 'datasource' => $source];
		}
		$loads = $this->createMock(DataloadMapper::class);
		$loads->expects($this->exactly(2))->method('getDataloadBySchedule')->with('h')->willReturn($jobs);
		$loads->method('getDataloadById')->willReturnCallback(static fn ($id) => $jobs[$id]);
		$loads->expects($this->never())->method('update');
		$loads->expects($this->never())->method('delete');
		$approved = false;
		$sources = $this->createMock(DatasourceController::class);
		$sources->method('read')->willReturnCallback(static function ($id) use (&$approved) {
			if (!$approved && $id === 1) return ['blocked' => true, 'error' => 'Unavailable'];
			if (!$approved && $id === 4) return ['error' => 'Unavailable'];
			return ['error' => 0, 'data' => [[$id, 'region', 1]]];
		});
		$datasets = $this->createMock(DatasetService::class);
		$datasets->method('read')->willReturn(['name' => 'Dataset']);
		$storage = $this->createMock(StorageService::class);
		$storage->method('getRecordCount')->willReturn(['count' => 0]);
		$storage->expects($this->exactly(4))->method('update')->withConsecutive(
			[11, 9955, 'region', 1, 'owner'], [11, 1, 'region', 1, 'owner'],
			[11, 4, 'region', 1, 'owner'], [11, 9955, 'region', 1, 'owner']
		)->willReturn(['insert' => 1, 'update' => 0, 'error' => 0]);
		$notifications = $this->createMock(NotificationManager::class);
		$notifications->expects($this->once())->method('triggerNotification')
			->with(NotificationManager::DATALOAD_ERROR, 11, 4);
		$service = $this->createService($sources, $loads, $datasets, storageService: $storage, notifications: $notifications);
		try {
			$service->executeBySchedule('h');
			$this->fail('A genuine error was ignored');
		} catch (\RuntimeException $e) {
			$this->assertSame('Scheduled Analytics data loads failed: 4', $e->getMessage());
		}
		$approved = true;
		$service->executeBySchedule('h');
	}

	public function testScheduledDataloadDoesNotNotifyForPartialSuccess(): void {
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('getDataloadBySchedule')
			->with('h')
			->willReturn([[
				'id' => 42,
				'dataset' => 11,
				'datasource' => 4,
				'name' => 'Partial load',
				'user_id' => 'u1',
			]]);

		$datasetService = $this->createMock(DatasetService::class);
		$datasetService->expects($this->never())->method('read');

		$notificationManager = $this->createMock(NotificationManager::class);
		$notificationManager->expects($this->never())->method('triggerNotification');

		$service = $this->createScheduledServiceMock(
			['insert' => 1, 'update' => 0, 'delete' => 0, 'error' => 1],
			$dataloadMapper,
			$datasetService,
			$notificationManager
		);

		$service->executeBySchedule('h');
	}

	public function testScheduledDataloadNotifiesForCompleteFailure(): void {
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('getDataloadBySchedule')
			->with('d')
			->willReturn([[
				'id' => 42,
				'dataset' => 11,
				'datasource' => 4,
				'name' => 'Failed load',
				'user_id' => 'u1',
			]]);

		$datasetService = $this->createMock(DatasetService::class);
		$datasetService->expects($this->once())
			->method('read')
			->with(11)
			->willReturn(['name' => 'Dataset']);

		$notificationManager = $this->createMock(NotificationManager::class);
		$notificationManager->expects($this->once())
			->method('triggerNotification')
			->with(
				NotificationManager::DATALOAD_ERROR,
				11,
				42,
				['dataloadName' => 'Failed load', 'datasetName' => 'Dataset'],
				'u1'
			);

		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())
			->method('error')
			->with('Scheduled Analytics data load 42 for dataset 11 failed: External request failed (insert: 0, update: 0, delete: 0, errors: 3)', [
				'schedule' => 'd',
				'dataloadId' => 42,
				'datasetId' => 11,
				'datasourceId' => 4,
				'insert' => 0,
				'update' => 0,
				'delete' => 0,
				'error' => 3,
				'errorMessage' => 'External request failed',
			]);

		$service = $this->createScheduledServiceMock(
			['insert' => 0, 'update' => 0, 'delete' => 0, 'error' => 3, 'message' => 'External request failed'],
			$dataloadMapper,
			$datasetService,
			$notificationManager,
			$logger
		);

		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('Scheduled Analytics data loads failed: 42');
		$service->executeBySchedule('d');
	}

	public function testScheduledDataloadContinuesAfterException(): void {
		$dataloadMapper = $this->createMock(DataloadMapper::class);
		$dataloadMapper->expects($this->once())
			->method('getDataloadBySchedule')
			->with('h')
			->willReturn([
				[
					'id' => 42,
					'dataset' => 11,
					'datasource' => 4,
					'name' => 'Failed load',
					'user_id' => 'u1',
				],
				[
					'id' => 43,
					'dataset' => 12,
					'datasource' => 3,
					'name' => 'Successful load',
					'user_id' => 'u2',
				],
			]);

		$datasetService = $this->createMock(DatasetService::class);
		$datasetService->expects($this->never())->method('read');
		$notificationManager = $this->createMock(NotificationManager::class);
		$notificationManager->expects($this->never())->method('triggerNotification');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())
			->method('error')
			->with(
				'Scheduled Analytics data load threw an exception',
				$this->callback(function (array $context): bool {
					$this->assertSame('h', $context['schedule']);
					$this->assertSame(42, $context['dataloadId']);
					$this->assertSame(11, $context['datasetId']);
					$this->assertSame(4, $context['datasourceId']);
					$this->assertInstanceOf(\RuntimeException::class, $context['exception']);
					return true;
				})
			);

		$service = $this->getMockBuilder(DataloadService::class)
			->setConstructorArgs([
				'u1',
				new FakeL10N(),
				$logger,
				$this->createMock(ActivityManager::class),
				$this->createMock(DatasourceController::class),
				$this->createMock(ReportService::class),
				$datasetService,
				$this->createMock(StorageService::class),
				$this->createMock(VariableService::class),
				$notificationManager,
				$dataloadMapper,
				$this->createMock(FlexibleStorageService::class),
			])
			->onlyMethods(['execute'])
			->getMock();
		$service->expects($this->exactly(2))
			->method('execute')
			->willReturnCallback(function (int $dataloadId, ?string $file, bool $enforceOwnership): array {
				$this->assertNull($file);
				$this->assertFalse($enforceOwnership);
				if ($dataloadId === 42) {
					throw new \RuntimeException('Transport failure');
				}
				$this->assertSame(43, $dataloadId);
				return ['insert' => 1, 'update' => 0, 'delete' => 0, 'error' => 0];
			});

		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('Scheduled Analytics data loads failed: 42');
		$service->executeBySchedule('h');
	}

	private function createScheduledServiceMock(
		array $result,
		DataloadMapper $dataloadMapper,
		DatasetService $datasetService,
		NotificationManager $notificationManager,
		?LoggerInterface $logger = null
	) {
		$service = $this->getMockBuilder(DataloadService::class)
			->setConstructorArgs([
				'u1',
				new FakeL10N(),
				$logger ?? new NullLogger(),
				$this->createMock(ActivityManager::class),
				$this->createMock(DatasourceController::class),
				$this->createMock(ReportService::class),
				$datasetService,
				$this->createMock(StorageService::class),
				$this->createMock(VariableService::class),
					$notificationManager,
					$dataloadMapper,
					$this->createMock(FlexibleStorageService::class),
			])
			->onlyMethods(['execute'])
			->getMock();

		$service->expects($this->once())
			->method('execute')
			->with(42, null, false)
			->willReturn($result);

		return $service;
	}

	private function createService(
		DatasourceController $datasourceController,
		DataloadMapper $dataloadMapper,
		?DatasetService $datasetService = null,
		?ReportService $reportService = null,
		?StorageService $storageService = null,
		?VariableService $variableService = null,
		?NotificationManager $notifications = null
	): DataloadService {
		return new DataloadService(
			'u1',
			new FakeL10N(),
			new NullLogger(),
			$this->createMock(ActivityManager::class),
			$datasourceController,
			$reportService ?? $this->createMock(ReportService::class),
			$datasetService ?? $this->createMock(DatasetService::class),
			$storageService ?? $this->createMock(StorageService::class),
			$variableService ?? $this->createMock(VariableService::class),
			$notifications ?? $this->createMock(NotificationManager::class),
				$dataloadMapper,
				$this->createMock(FlexibleStorageService::class)
		);
	}
}

<?php
namespace OCA\Analytics\Tests\Controller;

use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Tests\Stubs\FakeL10N;
use PHPUnit\Framework\TestCase;

class DatasourceControllerTest extends TestCase {
    public function testNewReportIncludesRegisteredPickerMeasureOnlyOnce(): void {
        $provider = $this->createMock(\OCA\Analytics\Datasource\IDatasource::class);
        $provider->method('getId')->willReturn(42);
        $provider->method('getTemplate')->willReturn([
            ['id' => 'pick', 'type' => 'columnPicker'],
            ['id' => 'source', 'type' => 'tf', 'name' => 'Source', 'placeholder' => '9-Sales/'],
        ]);
        $provider->expects($this->exactly(5))->method('readData')
            ->with(['source' => '9', 'user_id' => 'creator'])
            ->willReturn(['header' => ['Date', 'Region', 'Units'], 'data' => [], 'error' => 0]);

        $this->withRegisteredSource($provider, function ($controller) {
            $encode = static function ($selection, $new = true) use ($controller) {
                $options = json_encode(['source' => '9', 'pick' => $selection, 'user_id' => 'other', 'cacheKey' => 'old']);
                return json_decode($controller->encodeOptionsForStorage(9942, $options, reportOperation: $new ? DatasourceController::REPORT_CREATE : DatasourceController::REPORT_UPDATE), true)['pick'];
            };
            $this->assertSame('2,3', $encode('2'));
            $this->assertSame('3', $encode('3'));
            $this->assertSame('2', $encode('2', false));
            foreach (['', '1,2', '2,3', 'literal'] as $selection) {
                $this->assertSame($selection, $encode($selection));
            }
            $this->expectExceptionMessage('Select an available value for Source');
            $controller->encodeOptionsForStorage(9942, '{"source":"99","pick":"2"}', reportOperation: DatasourceController::REPORT_CREATE);
        });
    }

    public function testRegisteredPickerChecksEveryPositionOnCreateAndUpdate(): void {
        $provider = $this->createMock(\OCA\Analytics\Datasource\IDatasource::class);
        $provider->method('getId')->willReturn(42);
        $provider->method('getTemplate')->willReturn([['id' => 'pick', 'type' => 'columnPicker']]);
        $provider->method('readData')->willReturn(['header' => ['Date', 'Team', 'Units']]);
        $this->withRegisteredSource($provider, function ($controller) {
            foreach ([DatasourceController::REPORT_CREATE, DatasourceController::REPORT_UPDATE] as $operation) {
                foreach (['91', '91,125', '2,4', '0', '-1', '1.5', 'text,99', '"4"'] as $selection) {
                    try {
                        $controller->encodeOptionsForStorage(9942, json_encode(['pick' => $selection]), reportOperation: $operation);
                        $this->fail("Accepted $selection on $operation");
                    } catch (\OCA\Analytics\Exception\ColumnPositionException $e) {
                        $this->assertSame(3, $e->columnCount);
                        $this->assertStringContainsString('1 to 3', $e->getMessage());
                    }
                }
            }
            $this->assertSame('{"pick":"91"}', $controller->encodeOptionsForStorage(9942, '{"pick":"91"}'));
        });
    }

    public function testNewReportLeavesBuiltInPickerAndRegisteredNonPickerAlone(): void {
        $csv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $csv->method('getTemplate')->willReturn([['id' => 'columns', 'type' => 'columnPicker']]);
        $csv->expects($this->never())->method('readData');
        $controller = $this->createController(localCsv: $csv);
        $options = '{"columns":"2"}';
        foreach ([1, 2] as $type) {
            $this->assertSame($options, $controller->encodeOptionsForStorage($type, $options, reportOperation: DatasourceController::REPORT_CREATE));
        }
        $provider = $this->createMock(\OCA\Analytics\Datasource\IDatasource::class);
        $provider->method('getId')->willReturn(42);
        $provider->method('getTemplate')->willReturn([['id' => 'columns', 'type' => 'text']]);
        $provider->expects($this->never())->method('readData');
        $this->withRegisteredSource($provider, function ($controller) use ($options) {
            $this->assertSame($options, $controller->encodeOptionsForStorage(9942, $options, reportOperation: DatasourceController::REPORT_CREATE));
        });
    }

    public function testNewReportRejectsFailedPickerRead(): void {
        $provider = $this->createMock(\OCA\Analytics\Datasource\IDatasource::class);
        $provider->method('getId')->willReturn(42);
        $provider->method('getTemplate')->willReturn([['id' => 'columns', 'type' => 'columnPicker']]);
        $provider->method('readData')->willReturn(['error' => 1, 'header' => ['Region', 'Count']]);
        $this->expectExceptionMessage('Could not read data source columns');
        $this->withRegisteredSource($provider, function ($controller) {
            $controller->encodeOptionsForStorage(9942, '{"columns":"1"}', reportOperation: DatasourceController::REPORT_CREATE);
        });
    }

    private function withRegisteredSource($provider, callable $test): void {
        if (!class_exists('OC')) {
            $stub = new class { public static $server; };
            class_alias($stub::class, 'OC');
        }
        $previous = \OC::$server;
        $dispatcher = $this->createMock(\OCP\EventDispatcher\IEventDispatcher::class);
        $dispatcher->method('dispatchTyped')->willReturnCallback(static function ($event) {
            $event->registerDatasource('ExampleProvider');
            return $event;
        });
        $user = $this->createMock(\OCP\IUser::class);
        $user->method('getUID')->willReturn('creator');
        $session = $this->createMock(\OCP\IUserSession::class);
        $session->method('getUser')->willReturn($user);
        \OC::$server = new class($provider) {
            public function __construct(private $provider) {}
            public function get($class) { return $this->provider; }
        };
        try {
            $test($this->createController(dispatcher: $dispatcher, userSession: $session));
        } finally {
            \OC::$server = $previous;
        }
    }

    public function testSaveChecksValueListAndLegacyDropdownAgainstFreshChoices(): void {
        $datasource = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $modes = ['id' => 'mode', 'name' => 'Mode', 'type' => 'valueList', 'placeholder' => 'first/second'];
        $source = ['id' => 'sourceId', 'name' => 'Source', 'type' => 'tf', 'placeholder' => '12-Planning/Archive/12:3-View/'];
        $datasource->expects($this->exactly(2))->method('getTemplate')->willReturnOnConsecutiveCalls(
            [$modes, $source],
            [$modes, array_replace($source, ['placeholder' => '12-Planning/Archive/'])]
        );
        $controller = $this->createController(localCsv: $datasource);
        $options = '{"mode":"second","sourceId":"12:3","path":"one & two"}';

        $this->assertSame(
            ['mode' => 'second', 'sourceId' => '12:3', 'path' => 'one &amp; two'],
            json_decode($controller->encodeOptionsForStorage(DatasourceController::DATASET_TYPE_LOCAL_CSV, $options), true)
        );

        $this->expectExceptionMessage('Select an available value for Source');
        $controller->encodeOptionsForStorage(DatasourceController::DATASET_TYPE_LOCAL_CSV, $options);
    }

    public function testSaveRejectsPartOfANumericChoiceLabelAsAValue(): void {
        $datasource = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $datasource->method('getTemplate')->willReturn([
            ['id' => 'sourceId', 'name' => 'Source', 'type' => 'valueList', 'placeholder' => '12-Planning/Archive/12:3-View/'],
        ]);
        $controller = $this->createController(localCsv: $datasource);

        $this->expectExceptionMessage('Select an available value for Source');
        $controller->encodeOptionsForStorage(DatasourceController::DATASET_TYPE_LOCAL_CSV, '{"sourceId":"Archive"}');
    }

    public function testSaveRejectsAnUnlistedValueListChoice(): void {
        $datasource = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $datasource->method('getTemplate')->willReturn([
            ['id' => 'mode', 'name' => 'Mode', 'type' => 'valueList', 'placeholder' => 'first-First mode/second-Second mode'],
        ]);
        $controller = $this->createController(localCsv: $datasource);

        $this->expectExceptionMessage('Select an available value for Mode');
        $controller->encodeOptionsForStorage(DatasourceController::DATASET_TYPE_LOCAL_CSV, '{"mode":"Second mode"}');
    }

    public function testExportedOptionsRoundTripWithoutAdditionalEscaping(): void {
        $datasource = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $datasource->method('getTemplate')->willReturn([
            ['id' => 'mode', 'name' => 'Mode', 'type' => 'valueList', 'placeholder' => 'A&B-Combined'],
        ]);
        $controller = $this->createController(localCsv: $datasource);
        $stored = $controller->encodeOptionsForStorage(1, '{"mode":"A&B","path":"A &amp; B"}');
        $this->assertSame($stored, $controller->encodeOptionsForStorage(1, $stored, fromExport: true));
        $this->expectException(\InvalidArgumentException::class);
        $controller->encodeOptionsForStorage(1, '{"mode":"stale"}', fromExport: true);
    }

    public function testJsonBrowseRejectsAnUnavailableDropdownBeforeReading(): void {
        $json = $this->createMock(\OCA\Analytics\Datasource\LocalJson::class);
        $json->method('getTemplate')->willReturn([
            ['id' => 'timestamp', 'name' => 'Timestamp', 'type' => 'valueList', 'placeholder' => 'true/false'],
        ]);
        $json->expects($this->never())->method('readData');
        $session = $this->createMock(\OCP\IUserSession::class);
        $session->method('getUser')->willReturn($this->createMock(\OCP\IUser::class));
        $controller = $this->createController(userSession: $session, localJson: $json);
        $this->assertSame(400, $controller->jsonContent(8, '{"timestamp":"stale"}')->getStatus());
    }

    public function testJsonBrowseUsesCurrentUserAndReturnsOnlyContent(): void {
        $json = $this->createMock(\OCA\Analytics\Datasource\LocalJson::class);
        $json->expects($this->once())->method('readData')->with($this->callback(function ($options) {
            $this->assertSame('u1', $options['user_id']);
            $this->assertSame('', $options['path']);
            $this->assertSame('false', $options['timestamp']);
            $this->assertArrayNotHasKey('cacheKey', $options);
            return true;
        }))->willReturn(['rawdata' => '{"value":0}', 'auth' => 'secret', 'error' => 0, 'data' => []]);
        $user = $this->createMock(\OCP\IUser::class);
        $user->method('getUID')->willReturn('u1');
        $session = $this->createMock(\OCP\IUserSession::class);
        $session->method('getUser')->willReturn($user);
        $controller = $this->createController(userSession: $session, localJson: $json);
        $response = $controller->jsonContent(8, '{"link":"/test.json","path":"old","user_id":"other","cacheKey":"old","timestamp":"true"}');
        $this->assertSame(200, $response->getStatus());
        $this->assertSame(['content' => '{"value":0}'], $response->getData());
    }

    public function testJsonBrowseRejectsUnauthenticatedAndOtherDatasourceTypes(): void {
        $json = $this->createMock(\OCA\Analytics\Datasource\LocalJson::class);
        $json->expects($this->never())->method('readData');
        $controller = $this->createController(localJson: $json);
        $this->assertSame(400, $controller->jsonContent(8)->getStatus());
        $user = $this->createMock(\OCP\IUser::class);
        $session = $this->createMock(\OCP\IUserSession::class);
        $session->method('getUser')->willReturn($user);
        $controller = $this->createController(userSession: $session, localJson: $json);
        $this->assertSame(400, $controller->jsonContent(1)->getStatus());
        $this->assertSame(400, $controller->jsonContent(8, 'invalid')->getStatus());
    }

    public function testJsonBrowseLimitsResponseSize(): void {
        $json = $this->createMock(\OCA\Analytics\Datasource\LocalJson::class);
        $json->method('readData')->willReturn(['rawdata' => str_repeat(' ', 2 * 1024 * 1024 + 1), 'error' => 0, 'data' => []]);
        $user = $this->createMock(\OCP\IUser::class);
        $user->method('getUID')->willReturn('u1');
        $session = $this->createMock(\OCP\IUserSession::class);
        $session->method('getUser')->willReturn($user);
        $response = $this->createController(userSession: $session, localJson: $json)->jsonContent(8);
        $this->assertSame(400, $response->getStatus());
        $this->assertArrayNotHasKey('content', $response->getData());
    }

    public function testSpreadsheetSheetsListsNamesForCurrentUsersFile(): void {
        $spreadsheet = $this->createMock(\OCA\Analytics\Datasource\LocalSpreadsheet::class);
        $spreadsheet->expects($this->once())->method('listWorksheetNames')
            ->with('u1', '/reports/current.xlsx')
            ->willReturn(['Summary', 'Details']);
        $variableService = $this->createMock(\OCA\Analytics\Service\VariableService::class);
        $variableService->expects($this->once())->method('replaceDatasourceText')
            ->with('/reports/%today%.xlsx')
            ->willReturn('/reports/current.xlsx');
        $user = $this->createMock(\OCP\IUser::class);
        $user->method('getUID')->willReturn('u1');
        $userSession = $this->createMock(\OCP\IUserSession::class);
        $userSession->method('getUser')->willReturn($user);

        $response = $this->createController(null, null, null, $variableService, $spreadsheet, $userSession)
            ->spreadsheetSheets('/reports/%today%.xlsx');

        $this->assertSame(200, $response->getStatus());
        $this->assertSame(['sheets' => ['Summary', 'Details']], $response->getData());
    }

    public function testSpreadsheetSheetsRequiresASelectedFile(): void {
        $spreadsheet = $this->createMock(\OCA\Analytics\Datasource\LocalSpreadsheet::class);
        $spreadsheet->expects($this->never())->method('listWorksheetNames');

        $response = $this->createController(null, null, null, null, $spreadsheet)->spreadsheetSheets();

        $this->assertSame(400, $response->getStatus());
        $this->assertSame(['sheets' => []], $response->getData());
    }

    /**
     * Verifies datasource providers expose their report templates via indexFiltered().
     */
    public function testIndexFilteredIncludesReportTemplatesForDatasourceProviders(): void {
        $github = $this->createMock(\OCA\Analytics\Datasource\Github::class);
        $github->expects($this->once())
            ->method('getName')
            ->willReturn('GitHub');
        $github->expects($this->once())
            ->method('getTemplate')
            ->willReturn([]);
        $github->expects($this->once())
            ->method('getReportTemplates')
            ->willReturn([
                'github_demo_downloads' => [
                    'name' => 'Demo: Analytics Downloads',
                    'report' => ['name' => 'Demo: Analytics Downloads'],
                ],
            ]);

        $controller = $this->createController(null, $github);
        $result = $controller->indexFiltered(DatasourceController::DATASET_TYPE_GIT);

        $this->assertArrayHasKey('reportTemplates', $result);
        $this->assertArrayHasKey(DatasourceController::DATASET_TYPE_GIT, $result['reportTemplates']);
        $this->assertArrayHasKey('github_demo_downloads', $result['reportTemplates'][DatasourceController::DATASET_TYPE_GIT]);
    }

    public function testOwnReturnsInternalDatasourcesWithoutDispatchingRegisteredDatasourceEvent(): void {
        $dispatcher = $this->createMock(\OCP\EventDispatcher\IEventDispatcher::class);
        $dispatcher->expects($this->never())
            ->method('dispatchTyped');

        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('getName')
            ->willReturn('Local CSV');
        $localCsv->expects($this->once())
            ->method('getTemplate')
            ->willReturn([]);

        $controller = $this->createController($localCsv, null, $dispatcher);
        $result = $controller->own();

        $this->assertArrayHasKey(DatasourceController::DATASET_TYPE_LOCAL_CSV, $result['datasources']);
        $this->assertSame('Local CSV', $result['datasources'][DatasourceController::DATASET_TYPE_LOCAL_CSV]);
    }

    /**
     * Verifies hidden drilldown indices are processed in numeric order and removed from headers.
     */
    public function testAggregateDataRemovesColumnsUsingNumericSorting() {
        $controller = $this->createController();

        $header = [];
        $row1 = [];
        $row2 = [];
        for ($i = 0; $i <= 10; $i++) {
            $header[] = 'col' . $i;
            $row1[] = 'r1c' . $i;
            $row2[] = 'r2c' . $i;
        }
        $header[] = 'Value';
        $row1[] = 1;
        $row2[] = 2;
        $data = ['header' => $header, 'data' => [$row1, $row2]];

        $filter = json_encode(['drilldown' => ['2' => false, '10' => false]]);
        $reflection = new \ReflectionClass(DatasourceController::class);
        $method = $reflection->getMethod('aggregateData');
        $result = $method->invoke($controller, $data, $filter);

        $this->assertSame('Value', end($result['header']));
        $this->assertNotContains('col2', $result['header']);
        $this->assertNotContains('col10', $result['header']);
        $this->assertCount(10, $result['header']);
    }

    public function testAggregationPreservesPipesAndDistinctDimensionTuples(): void {
        $data = [
            'header' => ['Country', 'Publication', 'Count'],
            'data' => [
                ['Spain', 'André Machado | Blog', 1],
                ['Spain', 'André Machado | Blog', 2],
                ['a|b', 'c', 4],
                ['a', 'b|c', 8],
                ['', '|', 16],
                ['|', '', 32],
            ],
        ];
        $method = (new \ReflectionClass(DatasourceController::class))->getMethod('aggregateData');
        $result = $method->invoke($this->createController(), $data, '{}');

        $this->assertSame($data['header'], $result['header']);
        $this->assertSame([
            ['Spain', 'André Machado | Blog', 3],
            ['a|b', 'c', 4],
            ['a', 'b|c', 8],
            ['', '|', 16],
            ['|', '', 32],
        ], $result['data']);
    }

    public function testAggregationPreservesFormerSentinelAndNumericDimensionGrouping(): void {
        $method = (new \ReflectionClass(DatasourceController::class))->getMethod('aggregateData');
        $result = $method->invoke($this->createController(), [
            'header' => ['Dimension', 'Count'],
            'data' => [['xxsingle_valuexx', 1], [1, 2], ['1', 3]],
        ], '{}');

        $this->assertSame(['Dimension', 'Count'], $result['header']);
        $this->assertSame([['xxsingle_valuexx', 1], ['1', 5]], $result['data']);
    }

    /**
     * Ensures persisted cache keys are not forwarded when cache validation is disabled.
     */
    public function testReadIgnoresPersistedCacheKeyWhenValidationIsDisabled(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->with($this->callback(function ($option) {
                $this->assertSame('/data.csv', $option['link']);
                $this->assertSame('u1', $option['user_id']);
                $this->assertArrayNotHasKey('cacheKey', $option);
                return true;
            }))
            ->willReturn([
                'header' => ['a', 'b', 'c'],
                'dimensions' => ['a', 'b'],
                'data' => [['x', 'y', 1]],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv","cacheKey":"persisted-key"}',
            'user_id' => 'u1',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertSame(0, $result['error']);
        $this->assertCount(1, $result['data']);
    }

    /**
     * Ensures only the request cache key is used when cache validation is active.
     */
    public function testReadUsesOnlyRequestCacheKeyForValidation(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->with($this->callback(function ($option) {
                $this->assertSame('/data.csv', $option['link']);
                $this->assertSame('u1', $option['user_id']);
                $this->assertSame('request-key', $option['cacheKey']);
                return true;
            }))
            ->willReturn([
                'header' => [],
                'dimensions' => [],
                'data' => [],
                'error' => 0,
                'cache' => [
                    'cacheable' => true,
                    'key' => 'request-key',
                    'notModified' => true,
                ],
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv","cacheKey":"persisted-key"}',
            'user_id' => 'u1',
            'cacheKey' => 'request-key',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata);

        $this->assertTrue($result['cache']['notModified']);
    }

    public function testReadReturnsReadableErrorWhenResolvedLocalFileIsMissing(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->with($this->callback(function ($option) {
                $this->assertSame('/reports/export_2026-07-12.csv', $option['link']);
                return true;
            }))
            ->willThrowException(new \OCP\Files\NotFoundException());

        $variableService = $this->createMock(\OCA\Analytics\Service\VariableService::class);
        $variableService->expects($this->once())
            ->method('replaceDatasourceText')
            ->with('/reports/export_%today%(Y-m-d).csv')
            ->willReturn('/reports/export_2026-07-12.csv');

        $controller = $this->createController($localCsv, null, null, $variableService);
        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, [
            'link' => '{"link":"/reports/export_%today%(Y-m-d).csv"}',
            'user_id' => 'u1',
        ], false);

        $this->assertSame('File not found: /reports/export_2026-07-12.csv', $result['error']);
        $this->assertSame([], $result['data']);
        $this->assertSame('nodata', $result['status']);
    }

    public function testReadUsesFilenameTimestampFromDatasourceFileOption(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->with($this->callback(function ($option) {
                $this->assertSame('/reports/current.csv', $option['link']);
                $this->assertSame('/flow/archive/report_2026-05-03.csv', $option['file']);
                return true;
            }))
            ->willReturn([
                'header' => ['Value'],
                'dimensions' => [],
                'data' => [[7]],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/reports/current.csv","file":"/flow/archive/report_2026-05-03.csv","timestamp":"filename"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertSame(0, $result['error']);
        $this->assertSame([['2026-05-03 00:00:00Z', 7]], $result['data']);
    }

    public function testReadUsesFilenameTimestampWithUnixSeconds(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Value'],
                'dimensions' => [],
                'data' => [[3]],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/reports/export_1767225600.json","timestamp":"filename"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertSame([['2026-01-01 00:00:00Z', 3]], $result['data']);
    }

    public function testReadReturnsErrorForInvalidFilenameTimestamp(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Value'],
                'dimensions' => [],
                'data' => [[5]],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/reports/no-date.csv","timestamp":"filename"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertSame('No valid timestamp found in datasource filename', $result['error']);
        $this->assertSame('nodata', $result['status']);
        $this->assertSame([], $result['data']);
    }

    public function testReadKeepsLegacyTrueTimestampShape(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Value'],
                'dimensions' => [],
                'data' => [[11]],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/reports/current.csv","timestamp":"true"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}Z$/', $result['data'][0][0]);
        $this->assertSame(11, $result['data'][0][1]);
    }

    /**
     * Confirms aggregate=false keeps rows separate while still applying drilldown column removal.
     */
    public function testReadAppliesDrilldownWithoutAggregationWhenAggregateFlagIsFalse(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Country', 'Region', 'Value'],
                'dimensions' => ['Country', 'Region'],
                'data' => [['Germany', 'EU', 1], ['Germany', 'EU', 1]],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false,"drilldown":{"1":false}}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertCount(2, $result['data']);
        $this->assertCount(2, $result['data'][0]);
        $this->assertSame(['Country', 'Value'], $result['header']);
        $this->assertSame(['Germany', 1], $result['data'][0]);
        $this->assertSame(['Germany', 1], $result['data'][1]);
    }

    /**
     * Confirms stale drilldown indices are sanitized out of returned filter options.
     */
    public function testReadSanitizesStaleDrilldownAndUsesDefaultAggregation(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Country', 'Value'],
                'dimensions' => ['Country'],
                'data' => [['Germany', 1], ['Germany', 2], ['France', 4]],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv"}',
            'user_id' => 'u1',
            'filteroptions' => '{"drilldown":{"1":false}}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertSame([['Germany', 3], ['France', 4]], $result['data']);
        $this->assertSame('{}', $result['filteroptions']);
    }

    public static function aggregationOptions(): iterable {
        yield 'explicit aggregation' => ['{"aggregate":true}', true, null];
        yield 'absent aggregate option' => ['{}', true, null];
        yield 'absent filteroptions field' => [null, true, null];
        yield 'empty filteroptions' => ['', true, null];
        yield 'array normalized to object' => ['[]', true, '{}'];
        yield 'explicit opt-out' => ['{"aggregate":false}', false, null];
    }

    /** @dataProvider aggregationOptions */
    public function testReadAggregatesDuplicatesUnlessDisabled(?string $options, bool $aggregate, ?string $sanitized): void {
        $rows = [['Germany', 'EU', 1], ['Germany', 'EU', 2]];
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())->method('readData')->willReturn([
            'header' => ['Country', 'Region', 'Value'],
            'dimensions' => ['Country', 'Region'],
            'data' => $rows,
            'error' => 0,
        ]);
        $metadata = ['link' => '{"link":"/data.csv"}', 'user_id' => 'u1'];
        if ($options !== null) {
            $metadata['filteroptions'] = $options;
        }

        $result = $this->createController($localCsv)->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertSame($aggregate ? [['Germany', 'EU', 3]] : $rows, $result['data']);
        $this->assertSame($sanitized, $result['filteroptions'] ?? null);
    }

    /**
     * Confirms NOTLIKE excludes rows matched by wildcard filters.
     */
    public function testReadFiltersRowsUsingNotLikeWildcardOperator(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Country', 'Region', 'Value'],
                'dimensions' => ['Country', 'Region'],
                'data' => [
                    ['Germany', 'EU', 1],
                    ['France', 'EU', 2],
                    ['Germany', 'APAC', 3],
                ],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false,"filter":{"0":{"option":"NOTLIKE","value":"Ger*"}}}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertCount(1, $result['data']);
        $this->assertSame(['France', 'EU', 2], $result['data'][0]);
    }

    /**
     * Confirms LIKE keeps supporting wildcard filters for external datasources.
     */
    public function testReadFiltersRowsUsingLikeWildcardOperator(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Country', 'Region', 'Value'],
                'dimensions' => ['Country', 'Region'],
                'data' => [
                    ['Germany', 'EU', 1],
                    ['France', 'EU', 2],
                    ['Germany', 'APAC', 3],
                ],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false,"filter":{"1":{"option":"LIKE","value":"E?"}}}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertCount(2, $result['data']);
        $this->assertSame(['Germany', 'EU', 1], $result['data'][0]);
        $this->assertSame(['France', 'EU', 2], $result['data'][1]);
    }

    public function testNotInExcludesExactValuesWithOtherFilters(): void {
        $rows = [
            ['Germany', 'Europe', 1],
            ['France', 'Europe', 2],
            ['Spain', 'Europe', 3],
            ['Germany East', 'Europe', 4],
            ['Spain', 'Other', 5],
            ['Name, with comma', 'Europe', 6],
        ];
        foreach ([false, true] as $withPositive) {
            $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
            $localCsv->method('readData')->willReturn([
                'header' => ['Country', 'Region', 'Value'],
                'dimensions' => ['Country', 'Region'],
                'data' => $rows, 'error' => 0,
            ]);
            $filters = [
                ['dimension' => '0', 'option' => 'NOTIN', 'value' => " Germany ; France, 'Name, with comma'"],
                ['dimension' => '1', 'option' => 'EQ', 'value' => 'Europe'],
            ];
            if ($withPositive) {
                $filters[] = ['dimension' => '0', 'option' => 'IN', 'value' => 'Germany,France,Spain'];
            }
            $result = $this->createController($localCsv)->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, [
                'link' => '{"link":"/data.csv"}', 'user_id' => 'u1',
                'filteroptions' => json_encode(['aggregate' => false, 'filter' => $filters]),
            ], false);
            $this->assertSame($withPositive ? [$rows[2]] : [$rows[2], $rows[3]], $result['data']);
        }
    }

    /**
     * Confirms multiple filters for one dimension are combined with OR while other dimensions use AND.
     */
    public function testReadCombinesMultipleFiltersForSameDimension(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Country', 'Region', 'Value'],
                'dimensions' => ['Country', 'Region'],
                'data' => [
                    ['Germany', 'EU', 1],
                    ['France', 'EU', 2],
                    ['Germany', 'APAC', 3],
                ],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false,"filter":[{"dimension":"0","option":"EQ","value":"Germany"},{"dimension":"0","option":"EQ","value":"France"},{"dimension":"1","option":"EQ","value":"EU"}]}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertCount(2, $result['data']);
        $this->assertSame(['Germany', 'EU', 1], $result['data'][0]);
        $this->assertSame(['France', 'EU', 2], $result['data'][1]);
    }

    /**
     * Confirms NOTLIKE filters on a dimension exclude rows while positive filters remain OR alternatives.
     */
    public function testReadCombinesSameDimensionPositiveFiltersWithNotLikeExclusions(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Tag', 'Downloads'],
                'dimensions' => ['Tag'],
                'data' => [
                    ['v9.3.2-rc.1', 17370],
                    ['v9.3.1', 23255],
                    ['v9.3.1-tp.1-dev-buildcache', 6],
                    ['nightly', 115],
                    ['latest', 17370],
                ],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv"}',
            'user_id' => 'u1',
            'filteroptions' => '{"aggregate":false,"filter":[{"dimension":"0","option":"LIKE","value":"v*"},{"dimension":"0","option":"NOTLIKE","value":"*buildcache*"},{"dimension":"0","option":"NOTLIKE","value":"latest*"},{"dimension":"0","option":"NOTLIKE","value":"nightly*"}]}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertCount(2, $result['data']);
        $this->assertSame(['v9.3.2-rc.1', 17370], $result['data'][0]);
        $this->assertSame(['v9.3.1', 23255], $result['data'][1]);
    }

    /**
     * Confirms hidden drilldown columns are removed before default aggregation is applied.
     */
    public function testReadAggregatesAfterRemovingHiddenDrilldownColumnsWhenAggregateOptionIsOmitted(): void {
        $localCsv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $localCsv->expects($this->once())
            ->method('readData')
            ->willReturn([
                'header' => ['Country', 'Region', 'Value'],
                'dimensions' => ['Country', 'Region'],
                'data' => [
                    ['Germany', 'EU', 1],
                    ['Germany', 'EMEA', 2],
                ],
                'error' => 0,
            ]);

        $controller = $this->createController($localCsv);
        $metadata = [
            'link' => '{"link":"/data.csv"}',
            'user_id' => 'u1',
            'filteroptions' => '{"drilldown":{"1":false}}',
        ];

        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata, false);

        $this->assertSame(['Country', 'Value'], $result['header']);
        $this->assertCount(1, $result['data']);
        $this->assertSame(['Germany', 3], $result['data'][0]);
    }

    /**
     * Confirms null values do not overwrite an already accumulated numeric aggregate.
     */
    public function testAggregateDataKeepsNumericSumWhenLaterRowsHaveNullValue(): void {
        $controller = $this->createController();
        $data = [
            'header' => ['Country', 'Date', 'Value'],
            'data' => [
                ['Germany', '2026-01-01', 1],
                ['Germany', '2026-01-02', null],
            ],
        ];
        $filter = json_encode(['drilldown' => ['1' => false]]);

        $reflection = new \ReflectionClass(DatasourceController::class);
        $method = $reflection->getMethod('aggregateData');
        $result = $method->invoke($controller, $data, $filter);

        $this->assertCount(1, $result['data']);
        $this->assertSame(['Germany', 1], $result['data'][0]);
    }

    /**
     * Confirms stale drilldown indices targeting the value column are ignored safely.
     */
    public function testAggregateDataIgnoresStaleDrilldownIndexPointingToValueColumn(): void {
        $controller = $this->createController();
        $data = [
            'header' => ['Country', 'Value'],
            'data' => [
                ['Germany', 1],
                ['France', 2],
            ],
        ];
        $filter = json_encode(['drilldown' => ['1' => false]]);

        $reflection = new \ReflectionClass(DatasourceController::class);
        $method = $reflection->getMethod('aggregateData');
        $result = $method->invoke($controller, $data, $filter);

        $this->assertSame(['Country', 'Value'], $result['header']);
        $this->assertCount(2, $result['data']);
        $this->assertSame(['Germany', 1], $result['data'][0]);
        $this->assertSame(['France', 2], $result['data'][1]);
    }

    public function testPanoramaFilterRunsBeforeExternalAggregation(): void {
        $csv = $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class);
        $csv->method('readData')->willReturn([
            'error' => 0, 'header' => ['Date', 'Country', 'Value'], 'dimensions' => ['Date', 'Country'],
            'data' => [['2025', 'DE', 100], ['2026', 'DE', 3], ['2026', 'DE', 4]],
        ]);
        $metadata = ['id' => 7, 'user_id' => 'u1', 'link' => '{"link":"test.csv"}',
            'filteroptions' => json_encode(['drilldown' => [0 => false]])];
        $metadata = \OCA\Analytics\Service\PanoramaFilterService::apply($metadata, [
            ['id' => 'date', 'enabled' => true, 'operator' => 'EQ',
                'mappings' => [['reportId' => 7, 'dimension' => '0', 'dimensionLabel' => 'Date']]],
        ], ['date' => '2026']);
        $controller = $this->createController($csv);
        $result = $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata);
        $this->assertSame(['Country', 'Value'], $result['header']);
        $this->assertEquals([['DE', 7]], array_values($result['data']));
        $metadata['panoramaMappings'][0]['dimensionLabel'] = 'Renamed date';
        $this->expectException(\InvalidArgumentException::class);
        $controller->read(DatasourceController::DATASET_TYPE_LOCAL_CSV, $metadata);
    }

    private function createController(
        ?\OCA\Analytics\Datasource\LocalCsv $localCsv = null,
        ?\OCA\Analytics\Datasource\Github $github = null,
        ?\OCP\EventDispatcher\IEventDispatcher $dispatcher = null,
        ?\OCA\Analytics\Service\VariableService $variableService = null,
        ?\OCA\Analytics\Datasource\LocalSpreadsheet $spreadsheet = null,
        ?\OCP\IUserSession $userSession = null,
        ?\OCA\Analytics\Datasource\LocalJson $localJson = null
    ): DatasourceController {
        $appConfig = $this->createMock(\OCP\IAppConfig::class);
        $appConfig->method('getValueString')->willReturn('');
		if ($variableService === null) {
			$variableService = $this->createMock(\OCA\Analytics\Service\VariableService::class);
			$variableService->method('replaceDatasourceText')->willReturnArgument(0);
		}

        return new DatasourceController(
            'analytics',
            $this->createMock(\OCP\IRequest::class),
            $this->createMock(\Psr\Log\LoggerInterface::class),
            $github ?? $this->createMock(\OCA\Analytics\Datasource\Github::class),
            $localCsv ?? $this->createMock(\OCA\Analytics\Datasource\LocalCsv::class),
            $this->createMock(\OCA\Analytics\Datasource\Regex::class),
            $this->createMock(\OCA\Analytics\Datasource\ExternalJson::class),
            $localJson ?? $this->createMock(\OCA\Analytics\Datasource\LocalJson::class),
            $this->createMock(\OCA\Analytics\Datasource\ExternalCsv::class),
            $spreadsheet ?? $this->createMock(\OCA\Analytics\Datasource\LocalSpreadsheet::class),
            new FakeL10N(),
            $dispatcher ?? $this->createMock(\OCP\EventDispatcher\IEventDispatcher::class),
            $appConfig,
            $variableService,
            $userSession ?? $this->createMock(\OCP\IUserSession::class)
        );
    }
}

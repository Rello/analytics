<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
namespace OCA\Analytics\Tests\Controller;

use OCA\Analytics\Controller\ApiController;
use OCA\Analytics\Controller\ApiDataController;
use OCA\Analytics\Controller\DatasetController;
use OCA\Analytics\Controller\OutputController;
use OCA\Analytics\Exception\FlexibleStorageException;
use OCA\Analytics\Service\ApiConfigurationService;
use OCA\Analytics\Service\ReportService;
use OCA\Analytics\Service\ShareService;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCS\OCSNotFoundException;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;

class ApiControllerTest extends TestCase {
	private function controller(
		?ReportService $reports = null,
		?ShareService $shares = null,
		?OutputController $output = null,
		?ApiDataController $apiData = null,
		?ApiConfigurationService $configuration = null,
		array $params = [],
	): ApiController {
		$request = $this->getMockBuilder(IRequest::class)->addMethods(['getParams'])->getMock();
		$request->method('getParams')->willReturn($params);
		return new ApiController(
			'analytics',
			$request,
			$reports ?? $this->createMock(ReportService::class),
			$shares ?? $this->createMock(ShareService::class),
			$output ?? $this->createMock(OutputController::class),
			$apiData ?? $this->createMock(ApiDataController::class),
			$configuration ?? $this->createMock(ApiConfigurationService::class),
			$this->createMock(DatasetController::class),
		);
	}

	public function testRoutesMatchOpenApi(): void {
		$spec = json_decode(file_get_contents(__DIR__ . '/../../openapi.json'), true, 512, JSON_THROW_ON_ERROR);
		$expected = [];
		foreach ($spec['paths'] as $path => $operations) {
			foreach (array_keys($operations) as $verb) {
				$expected[] = strtoupper($verb) . ' ' . $path;
			}
		}

		$actual = [];
		foreach ((new \ReflectionClass(ApiController::class))->getMethods() as $method) {
			foreach ($method->getAttributes(ApiRoute::class) as $route) {
				['verb' => $verb, 'url' => $url] = $route->getArguments();
				$actual[] = $verb . ' /ocs/v2.php/apps/analytics' . $url;
			}
		}
		$this->assertEqualsCanonicalizing($expected, $actual);
	}

	public function testRoutesPreserveAuthenticationAndRequestProtection(): void {
		$legacyExemptions = [
			'POST /createFromDataFile',
			'POST /api/v1/datasets/{datasetId}/data/add',
			'POST /api/v1/datasets/{datasetId}/data/delete',
		];
		foreach ((new \ReflectionClass(ApiController::class))->getMethods() as $method) {
			foreach ($method->getAttributes(ApiRoute::class) as $route) {
				['verb' => $verb, 'url' => $url] = $route->getArguments();
				$endpoint = $verb . ' ' . $url;
				$this->assertNotEmpty($method->getAttributes(NoAdminRequired::class), $endpoint);
				$this->assertEmpty($method->getAttributes(PublicPage::class), $endpoint);
				$exempt = $verb === 'GET' || in_array($endpoint, $legacyExemptions, true);
				$this->assertSame($exempt, $method->getAttributes(NoCSRFRequired::class) !== [], $endpoint);
			}
		}
	}

	public function testListIncludesSharedReportsAndOmitsFolders(): void {
		$reports = $this->createMock(ReportService::class);
		$reports->method('index')->willReturn([
			['id' => 1, 'name' => 'Owned', 'type' => 2, 'parent' => 0, 'dataset' => 2, 'version' => 23495, 'favorite' => 0, 'item_type' => 'report'], ['id' => 2, 'type' => 0],
			['id' => 3, 'name' => 'Shared', 'dataset' => 7, 'type' => 2, 'isShare' => 1, 'futureInternalField' => true],
		]);
		$result = $this->controller($reports)->index()->getData();
		$this->assertSame([['id' => 1, 'name' => 'Owned', 'type' => 2, 'parent' => 0, 'dataset' => 2], ['id' => 3, 'name' => 'Shared', 'dataset' => 7, 'type' => 2]], $result);
		$this->assertSame([0, 1], array_keys($result));
	}

	public function testSharedMetadataDoesNotExposeConnectionOrShareSecrets(): void {
		$reports = $this->createMock(ReportService::class);
		$reports->method('read')->with(3)->willReturn([]);
		$shares = $this->createMock(ShareService::class);
		$shares->method('getSharedReport')->with(3)->willReturn([
			'id' => 3, 'type' => 2, 'name' => 'Shared', 'filteroptions' => '{"filter":[]}',
			'link' => 'credentials', 'password' => 'hash', 'token' => 'secret', 'user_id' => 'owner',
		]);
		$result = $this->controller($reports, $shares)->read(3)->getData();
		$this->assertSame(['id', 'type', 'name', 'filteroptions'], array_keys($result));
	}

	public function testDataUsesViewerPipelineWithSavedSharedFilters(): void {
		$metadata = ['id' => 3, 'type' => 2, 'filteroptions' => '{"filter":{"dimension1":"saved"}}'];
		$reports = $this->createMock(ReportService::class);
		$reports->method('read')->willReturn([]);
		$shares = $this->createMock(ShareService::class);
		$shares->method('getSharedReport')->with(3)->willReturn($metadata);
		$output = $this->createMock(OutputController::class);
		$output->expects($this->once())->method('getData')->with($metadata)->willReturn([
			'header' => ['Label', 'Value'], 'data' => [['saved', 42]],
			'filterApplied' => $metadata['filteroptions'], 'options' => $metadata + ['token' => 'secret'],
			'cache' => ['key' => 'internal'],
		]);
		$result = $this->controller($reports, $shares, $output)->data(3)->getData();
		$this->assertSame([['saved', 42]], $result['data']);
		$this->assertSame($metadata['filteroptions'], $result['filterApplied']);
		$this->assertArrayNotHasKey('cache', $result);
		$this->assertArrayNotHasKey('token', $result['options']);
	}

	public function testInaccessibleReportNeverExecutesDatasource(): void {
		$reports = $this->createMock(ReportService::class);
		$reports->method('read')->willReturn([]);
		$shares = $this->createMock(ShareService::class);
		$shares->method('getSharedReport')->willReturn([]);
		$output = $this->createMock(OutputController::class);
		$output->expects($this->never())->method('getData');
		$this->expectException(OCSNotFoundException::class);
		$this->controller($reports, $shares, $output)->data(99);
	}

	public function testOwnedMetadataDoesNotRequireShare(): void {
		$reports = $this->createMock(ReportService::class);
		$reports->method('read')->with(1)->willReturn(['id' => 1, 'type' => 2]);
		$shares = $this->createMock(ShareService::class);
		$shares->expects($this->never())->method('getSharedReport');
		$this->assertSame(1, $this->controller($reports, $shares)->read(1)->getData()['id']);
	}

	public function testDatasetListingUsesExistingExternalApi(): void {
		$apiData = $this->createMock(ApiDataController::class);
		$expected = [['id' => 4, 'name' => 'Owned dataset', 'dimension1' => 'Object', 'dimension2' => 'Date', 'value' => 'Value', 'parent' => null, 'type' => 2]];
		$datasets = [$expected[0] + [
			'type' => 2, 'parent' => null, 'storage_mode' => 'legacy', 'schema_version' => 0,
			'schedules' => 1, 'item_type' => 'dataset', 'storageMode' => 'legacy', 'schemaVersion' => 0,
			'futureInternalField' => 'must not leak',
		]];
		$apiData->expects($this->once())->method('datasetIndexV3')->willReturn($datasets);
		$controller = $this->controller(apiData: $apiData);
		$this->assertSame($expected, $controller->datasets()->getData());
	}

	public function testListsPreserveExistingGroupDefaults(): void {
		$nodes = [
			['id' => 10, 'name' => 'Demo Report', 'type' => 0, 'parent' => 0],
			['id' => 11, 'name' => 'Nested', 'type' => 0, 'parent' => 10],
			['id' => 12, 'name' => 'Leaf', 'type' => 2, 'parent' => 11],
			['id' => 13, 'name' => 'Demo Report', 'type' => 0, 'parent' => 99],
		];
		$reports = $this->createMock(ReportService::class);
		$reports->method('index')->willReturn(array_map(fn($n) => $n + ['token' => 'secret'], $nodes));
		$apiData = $this->createMock(ApiDataController::class);
		$apiData->method('datasetIndexV3')->willReturn(array_map(fn($n) => $n + ['user_id' => 'owner'], $nodes));
		$c = $this->controller($reports, apiData: $apiData);
		$this->assertSame($nodes, $c->index(true)->getData());
		$this->assertSame($nodes, $c->datasets(true)->getData());
		$this->assertSame([$nodes[2]], $c->index()->getData());
		$this->assertSame($nodes, $c->datasets()->getData());
		$this->assertSame([$nodes[2]], $c->datasets(false)->getData());
	}

	/** @dataProvider writeOperations */
	public function testWritesPreserveExistingSuccessAndErrorResponses(string $method, string $delegate, array $payload): void {
		$apiData = $this->createMock(ApiDataController::class);
		$response = new DataResponse($payload);
		$apiData->expects($this->once())->method($delegate)->with(42)->willReturn($response);
		$controller = $this->controller(apiData: $apiData);
		$this->assertSame($response, $controller->$method(42));
	}

	public function writeOperations(): array {
		return [
			['addData', 'addDataV4', ['success' => true, 'message' => 'Data update successful']],
			['deleteData', 'deleteDataV4', ['success' => true, 'delete' => 2]],
			['addData', 'addDataV4', ['success' => false, 'error' => ['code' => 9003, 'message' => 'Unknown or unauthorized report or dataset']]],
			['deleteData', 'deleteDataV4', ['success' => false, 'error' => ['code' => 9002, 'message' => 'filter required']]],
		];
	}

	public function testUrlIdentityWinsAndNativeObjectsArePassedUnmodified(): void {
		$api = $this->createMock(ApiConfigurationService::class);
		$options = ['elements' => ['line' => ['tension' => 0.37]]];
		$api->expects($this->once())->method('saveReport')->with(['chartoptions' => $options], 7)->willReturn(['id' => 7]);
		$this->assertSame(['id' => 7], $this->controller(configuration: $api, params: ['reportId' => 999, 'format' => 'json', '_route' => 'ignored', 'chartoptions' => $options])->updateReport(7)->getData());
	}

	public function testCreationReturns201WithResult(): void {
		$api = $this->createMock(ApiConfigurationService::class);
		$api->method('savePanorama')->willReturn(['id' => 5]);
		$this->assertSame(201, $this->controller(configuration: $api)->createPanorama()->getStatus());
	}

	public function testValidationFailureIsNotTransportSuccess(): void {
		$api = $this->createMock(ApiConfigurationService::class);
		$api->method('saveDataset')->willThrowException(new \InvalidArgumentException('Invalid columns'));
		$r = $this->controller(configuration: $api)->createDataset();
		$this->assertSame(400, $r->getStatus());
		$this->assertSame('INVALID_CONFIGURATION', $r->getData()['error']['code']);
	}

	public function testFlexibleConflictPreservesExistingStatusAndCode(): void {
		$api = $this->createMock(ApiConfigurationService::class);
		$api->method('saveDataset')->willThrowException(new FlexibleStorageException('stale_schema', 'Schema changed', [], 409));
		$r = $this->controller(configuration: $api)->updateDataset(7);
		$this->assertSame(409, $r->getStatus());
		$this->assertSame('stale_schema', $r->getData()['error']['code']);
	}
}

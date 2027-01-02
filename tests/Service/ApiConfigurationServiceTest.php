<?php
/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
namespace OCA\Analytics\Tests\Service;

use OCA\Analytics\Service\{ApiConfigurationService, ReportService, DatasetService, DataloadService, PanoramaService};
use OCA\Analytics\Controller\DatasourceController;
use OCA\Analytics\Exception\FlexibleStorageException;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;

class ApiConfigurationServiceTest extends TestCase {
	private $reports;
	private $datasets;
	private $loads;
	private $panoramas;
	private $sources;
	private $db;
	private ApiConfigurationService $api;
	private array $report;

	protected function setUp(): void {
		$this->reports = $this->createMock(ReportService::class);
		$this->datasets = $this->createMock(DatasetService::class);
		$this->loads = $this->createMock(DataloadService::class);
		$this->panoramas = $this->createMock(PanoramaService::class);
		$this->sources = $this->createMock(DatasourceController::class);
		$this->sources->expects($this->never())->method('index');
		$this->db = $this->getMockBuilder(IDBConnection::class)->addMethods(['beginTransaction', 'commit', 'rollBack'])->getMock();
		$urls = $this->createMock(\OCP\IURLGenerator::class);
		$urls->method('linkToRoute')->willReturnMap([
			['analytics.page.report', ['id' => 1], '/cloud/index.php/apps/analytics/r/1'],
			['analytics.page.panorama', ['id' => 4], '/cloud/index.php/apps/analytics/pa/4'],
		]);
		$this->api = new ApiConfigurationService($this->reports, $this->datasets, $this->loads, $this->panoramas, $this->sources, $this->db, $urls);
		$this->report = ['id' => 1, 'name' => 'Native', 'type' => 6, 'dataset' => 0, 'parent' => 0, 'subheader' => '', 'visualization' => 'ct', 'chart' => 'column', 'refresh' => 0, 'dimension1' => '', 'dimension2' => '', 'value' => '',
			'link' => '{"url":"https://example.test/?token=SECRET","auth":"SECRET","customHeaders":"SECRET","path":"sales","unknown":"PRIVATE"}',
			'chartoptions' => '{"animation":{"duration":0}}', 'dataoptions' => '[{"borderWidth":7}]', 'filteroptions' => '{"aggregate":false}', 'tableoptions' => '{"order":[]}'];
	}

	public function testOwnerReadsCompleteNativeConfiguration(): void {
		$this->reports->method('read')->with(1, false)->willReturn($this->report + ['user_id' => 'alice']);
		$r = $this->api->report(1);
		$this->assertSame('/cloud/index.php/apps/analytics/r/1', $r['url']);
		$this->assertSame(0, $r['chartoptions']->animation->duration);
		$this->assertSame(json_decode($this->report['link'], true), (array)$r['link']);
		$this->assertArrayNotHasKey('user_id', $r);
	}

	public function testRenameOnlyUsesNativeRename(): void {
		$this->report['chart'] = 'areaSt100';
		$this->report['visualization'] = 'legacy';
		$this->reports->method('read')->willReturn($this->report);
		$this->reports->expects($this->once())->method('rename')->with(1, 'Edited')->willReturn(true);
		$this->reports->expects($this->never())->method('update');
		$this->reports->expects($this->never())->method('updateOptions');
		$this->reports->expects($this->never())->method('updateRefresh');
		$this->api->saveReport(['name' => 'Edited'], 1);
	}

	public function testRefreshOnlyUsesNativeRefresh(): void {
		$this->reports->method('read')->willReturn($this->report);
		$this->reports->expects($this->never())->method('update');
		$this->reports->expects($this->never())->method('updateOptions');
		$this->reports->expects($this->once())->method('updateRefresh')->with(1, 0)->willReturn(true);
		$this->api->saveReport(['refresh' => 0], 1);
	}

	public function testNullClearsOptionAndSourceWhileUnrelatedFieldsRemain(): void {
		$this->reports->method('read')->willReturn($this->report);
		$this->reports->expects($this->once())->method('update')->with(1, 'Native', '', 0, '{}', 'ct', 'column', null, $this->report['dataoptions'], '', '', '')->willReturn(true);
		$this->reports->expects($this->never())->method('updateOptions');
		$this->reports->expects($this->never())->method('updateRefresh');
		$this->api->saveReport(['chartoptions' => null, 'link' => null], 1);
	}

	/** @dataProvider invalidReports */
	public function testInvalidReportFailsBeforeAnyWrite(array $input, ?int $id = 1): void {
		$this->reports->method('read')->willReturn($this->report);
		$this->reports->expects($this->never())->method('create');
		$this->reports->expects($this->never())->method('update');
		$this->reports->expects($this->never())->method('updateOptions');
		$this->db->expects($this->never())->method('beginTransaction');
		$this->expectException(\InvalidArgumentException::class);
		$this->api->saveReport($input, $id);
	}

	public static function invalidReports(): array {
		return [
			[['name' => []]], [['chartoptions' => 'function(){}']], [['type' => 0]], [['dataset' => 77]],
			[['chart' => []]], [['refresh' => -1]], [['link' => ['auth' => ['nested']]]], [['unknown' => true]],
			'create with invalid mode' => [['name' => 'Test', 'visualization' => 'invalid'], null],
			'mode only' => [['visualization' => 'invalid']],
			'mode with details' => [['visualization' => 'invalid', 'subheader' => 'Changed']],
			'empty mode' => [['visualization' => '']],
			'null mode' => [['visualization' => null]],
		];
	}

	public function testChartAndOptionsUseNativeOptionsUpdate(): void {
		$this->reports->method('read')->willReturn($this->report);
		$this->reports->expects($this->never())->method('update');
		$this->reports->expects($this->never())->method('updateRefresh');
		$this->reports->expects($this->once())->method('updateOptions')
			->with(1, $this->report['chartoptions'], $this->report['dataoptions'], null, $this->report['tableoptions'], 'areaSt100', null)
			->willReturn(true);
		$this->api->saveReport(['chart' => 'areaSt100', 'filteroptions' => null], 1);
	}

	public function testSharedReportCannotBeReadForEditing(): void {
		$this->reports->method('read')->willReturn([]);
		$this->expectException(FlexibleStorageException::class);
		$this->api->report(99);
	}

	public function testUnownedDatasetCannotBeReferencedByStoredReport(): void {
		$this->reports->expects($this->once())->method('create')->willReturn(0);
		$this->expectException(\InvalidArgumentException::class);
		$this->api->saveReport(['name' => 'Denied', 'dataset' => 2]);
	}

	public function testFailedCreateConfigurationRollsBackItsOwnCall(): void {
		$this->reports->expects($this->once())->method('create')
			->with('Test', '', 0, 6, 0, '{}', 'ct', 'column', 'Object', 'Date', 'Value', null,
				['chartoptions' => null, 'dataoptions' => null, 'filteroptions' => null, 'tableoptions' => '{}'])
			->willReturn(12);
		$this->reports->expects($this->never())->method('updateOptions');
		$this->reports->expects($this->once())->method('updateRefresh')->with(12, 60)->willReturn(false);
		$this->db->expects($this->once())->method('rollBack');
		$this->db->expects($this->never())->method('commit');
		$this->expectException(\InvalidArgumentException::class);
		$this->api->saveReport(['name' => 'Test', 'type' => 6, 'tableoptions' => [], 'refresh' => 60]);
	}

	public function testDataloadRoundTripPreservesSecretAndMapping(): void {
		$this->datasets->method('readOwn')->willReturn(['id' => 7, 'type' => 2]);
		$this->loads->method('readOwnConfiguration')->willReturn(['id' => '8', 'dataset' => '7', 'datasource' => '6', 'name' => 'Load', 'schedule' => 'h', 'option' => '{"path":"sales","auth":"SECRET"}', 'storage_mapping' => '{"columns":[]}']);
		$this->loads->expects($this->once())->method('update')->with(8, 'Changed', '{"path":"sales","auth":"SECRET"}', 'h', '{"columns":[]}')->willReturn(true);
		$result = $this->api->saveLoad(['name' => 'Changed'], 8);
		$this->assertSame(['path' => 'sales', 'auth' => 'SECRET'], (array)$result['option']);
	}

	public function testInvalidScheduleCannotOverwriteAWorkingLoad(): void {
		$this->datasets->method('readOwn')->willReturn(['id' => 7, 'type' => 2]);
		$this->loads->method('readOwnConfiguration')->willReturn([
			'id' => 8, 'dataset' => 7, 'datasource' => 1, 'name' => 'Load', 'schedule' => 'd', 'option' => '{}',
		]);
		$this->loads->expects($this->never())->method('update');
		$this->expectException(\InvalidArgumentException::class);
		$this->api->saveLoad(['schedule' => 'w'], 8);
	}

	public function testReportSourceReplacementNeverInheritsSavedSettings(): void {
		$this->reports->method('read')->willReturn($this->report);
		$new = ['url' => 'https://other.example/s/capability', 'path' => 'orders'];
		$this->reports->expects($this->once())->method('update')
			->with(1, 'Native', '', 0, json_encode($new))->willReturn(true);
		$this->api->saveReport(['link' => $new], 1);
	}

	public function testOwnerReadsAndReplacesCompleteLoadSource(): void {
		$load = ['id' => 8, 'dataset' => 7, 'datasource' => 6, 'name' => 'Load', 'schedule' => 'h',
			'option' => '{"url":"https://example.test/s/private","auth":"old","body":"private","customHeaders":"private"}'];
		$this->datasets->method('readOwn')->willReturn(['id' => 7, 'type' => 2]);
		$this->loads->method('readOwnConfiguration')->willReturn($load);
		$this->loads->method('read')->willReturn([$load]);
		$saved = json_decode($load['option'], true);
		$this->assertSame($saved, (array)$this->api->loads(7)[0]['option']);
		$this->assertSame($saved, (array)$this->api->load(8)['option']);

		$new = ['url' => 'https://example.test/s/other', 'auth' => 'new'];
		$this->loads->expects($this->once())->method('update')
			->with(8, 'Load', json_encode($new), 'h', null)->willReturn(true);
		$this->api->saveLoad(['option' => $new], 8);
	}

	public function testProviderBooleanSettingsUseNativeTrueFalseStrings(): void {
		$this->reports->method('read')->willReturn($this->report);
		$this->reports->expects($this->once())->method('update')->willReturnCallback(function ($id, $name, $sub, $parent, $source) {
			$this->assertSame('true', json_decode($source, true)['timestamp']);
			return true;
		});
		$this->api->saveReport(['link' => ['timestamp' => true]], 1);
	}

	public function testLegacyDatasetUpdatePreservesAiIndexAndLabels(): void {
		$this->datasets->method('readOwn')->willReturn(['id' => 7, 'type' => 2, 'name' => 'Before', 'dimension1' => 'A', 'dimension2' => 'B', 'value' => 'C', 'ai_index' => 1]);
		$this->datasets->expects($this->once())->method('update')->with(7, 'After', '', 'A', 'B', 'C', 1)->willReturn(true);
		$this->api->saveDataset(['name' => 'After'], 7);
	}

	public function testLegacyCreateSavesSubtitleInsideItsOwnTransaction(): void {
		$this->datasets->method('create')->with('New', 'Object', 'Date', 'Value')->willReturn(7);
		$this->datasets->method('readOwn')->willReturn(['id' => 7, 'name' => 'New', 'type' => 2]);
		$this->datasets->expects($this->once())->method('update')->with(7, 'New', 'Subtitle', 'Object', 'Date', 'Value', 0)->willReturn(true);
		$this->db->expects($this->once())->method('beginTransaction');
		$this->db->expects($this->once())->method('commit');
		$this->assertSame(7, $this->api->saveDataset(['name' => 'New', 'subheader' => 'Subtitle'])['id']);
	}

	public function testFlexibleSchemaRetainsExistingVersionContract(): void {
		$this->datasets->method('readOwn')->willReturn(['id' => 7, 'name' => 'Flexible', 'storageMode' => 'flexible_shared', 'schemaVersion' => 3, 'columns' => [['id' => 1]]]);
		$this->datasets->expects($this->once())->method('updateFlexibleSchema')->with(7, 3, [['id' => 1]], 'New')->willReturn([]);
		$this->api->saveDataset(['name' => 'New', 'expectedSchemaVersion' => 3], 7);
	}

	public function testPanoramaValidationIsDelegatedToExistingService(): void {
		$this->panoramas->method('create')->willReturn(4);
		$pages = [['name' => 'Page', 'layoutId' => 6, 'reports' => [['type' => 0, 'value' => 42]]]];
		$this->panoramas->expects($this->once())->method('update')->with(4, 'Native', 1, 0, $pages, [])->willReturn(false);
		$this->db->expects($this->once())->method('rollBack');
		$this->expectException(\InvalidArgumentException::class);
		$this->api->savePanorama(['name' => 'Native', 'pages' => $pages]);
	}

	public function testRegisteredSourceSettingsPassUnchangedToNativeCreate(): void {
		$link = ['auth' => 'PRIVATE', 'columns' => '2'];
		$this->reports->expects($this->once())->method('create')->with('Native', '', 0, 9942, 0, json_encode($link), 'ct', 'column', 'Object', 'Date', 'Revenue')->willReturn(1);
		$this->reports->expects($this->never())->method('update');
		$this->reports->expects($this->never())->method('updateOptions');
		$this->reports->expects($this->never())->method('updateRefresh');
		$this->reports->method('read')->willReturn(array_replace($this->report, ['type' => 9942, 'link' => json_encode($link)]));
		$result = $this->api->saveReport(['name' => 'Native', 'type' => 9942, 'value' => 'Revenue', 'link' => $link]);
		$this->assertSame($link, (array)$result['link']);
	}

	public function testReportCreationKeepsExistingImplicitDatasetBehaviour(): void {
		$this->datasets->expects($this->never())->method('readOwn');
		$this->reports->expects($this->once())->method('create')->with('Native', '', 0, 2, 0, '{}', 'ct', 'column', 'Object', 'Date', 'Value')->willReturn(1);
		$this->reports->method('read')->willReturn(array_replace($this->report, ['type' => 2, 'dataset' => 7]));
		$this->assertSame(7, $this->api->saveReport(['name' => 'Native'])['dataset']);
	}

	public function testPanoramaDoesNotAddTilePermissionsOrRewriteNativePages(): void {
		$pages = [['name' => 'Native', 'page' => 17, 'layoutId' => 6, 'reports' => [['type' => 0, 'value' => 42, 'options' => ['future' => true]]]]];
		$this->reports->expects($this->never())->method('read');
		$this->panoramas->method('create')->willReturn(4);
		$this->panoramas->expects($this->once())->method('update')->with(4, 'Native', 1, 0, $pages, [])->willReturn(true);
		$this->panoramas->method('read')->willReturn(['id' => 4, 'type' => 1, 'name' => 'Native', 'pages' => json_encode($pages)]);
		$result = $this->api->savePanorama(['name' => 'Native', 'pages' => $pages]);
		$this->assertSame($pages, $result['pages']);
		$this->assertSame('/cloud/index.php/apps/analytics/pa/4', $result['url']);
	}

	public function testReadOnlyPanoramaCannotBeUpdated(): void {
		$this->panoramas->method('read')->willReturn(['id' => 4, 'type' => 1, 'permissions' => \OCP\Constants::PERMISSION_READ]);
		$this->panoramas->expects($this->never())->method('update');
		$this->expectException(FlexibleStorageException::class);
		$this->api->savePanorama(['name' => 'Denied'], 4);
	}

	public function testPanoramaPartialUpdatePreservesPagesAndFilters(): void {
		$this->panoramas->method('read')->willReturn(['id' => 4, 'type' => 1, 'name' => 'Before', 'permissions' => \OCP\Constants::PERMISSION_UPDATE, 'parent' => '0', 'pages' => '[{"name":"Page","page":0,"layoutId":6,"reports":[{"type":1,"value":"Hello"}]}]', 'filters' => '[]']);
		$this->panoramas->expects($this->once())->method('update')->with(4, 'After', 1, 0, [['name' => 'Page', 'page' => 0, 'layoutId' => 6, 'reports' => [['type' => 1, 'value' => 'Hello']]]], null)->willReturn(true);
		$this->api->savePanorama(['name' => 'After'], 4);
	}

	private function filteredPanorama(): array {
		return [
			'id' => 4, 'type' => 1, 'name' => 'Sales', 'permissions' => \OCP\Constants::PERMISSION_UPDATE,
			'pages' => [
				['layoutId' => 6, 'reports' => [['type' => 0, 'value' => 42]]],
				['layoutId' => 6, 'reports' => [['type' => 0, 'value' => 43]]],
			],
			'filters' => [[
				'id' => 'region', 'label' => 'Region', 'enabled' => true, 'operator' => 'EQ',
				'mappings' => [['reportId' => 42, 'dimension' => 'dimension1', 'dimensionLabel' => 'Region']],
			]],
		];
	}

	public function testPanoramaRejectsRemovingMappedReportBeforeWriting(): void {
		$saved = $this->filteredPanorama();
		$this->panoramas->method('read')->with(4)->willReturn($saved);
		$this->db->expects($this->never())->method('beginTransaction');
		$this->panoramas->expects($this->never())->method('update');
		$this->expectException(\InvalidArgumentException::class);
		$this->expectExceptionMessage('Invalid panorama dimension mapping');
		$this->api->savePanorama(['pages' => [$saved['pages'][1]]], 4);
	}

	public function testPanoramaReorderingKeepsSavedFilterMappings(): void {
		$saved = $this->filteredPanorama();
		$pages = array_reverse($saved['pages']);
		$this->panoramas->method('read')->with(4)->willReturn($saved);
		$this->panoramas->expects($this->once())->method('update')
			->with(4, 'Sales', 1, 0, $pages, $this->isNull())->willReturn(true);
		$this->api->savePanorama(['pages' => $pages], 4);
	}

	/** @dataProvider clearedPanoramaFilters */
	public function testPanoramaAllowsRemovingMappedReportWhenClearingFilters(?array $filters): void {
		$saved = $this->filteredPanorama();
		$pages = [$saved['pages'][1]];
		$this->panoramas->method('read')->with(4)->willReturn($saved);
		$this->panoramas->expects($this->once())->method('update')
			->with(4, 'Sales', 1, 0, $pages, $this->identicalTo([]))->willReturn(true);
		$this->api->savePanorama(['pages' => $pages, 'filters' => $filters], 4);
	}

	public static function clearedPanoramaFilters(): array {
		return ['empty array' => [[]], 'explicit null' => [null]];
	}
}

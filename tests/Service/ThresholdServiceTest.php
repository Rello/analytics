<?php
namespace OCA\Analytics\Tests\Service;

use OCA\Analytics\Service\ThresholdService;
use OCA\Analytics\Db\ThresholdMapper;
use OCA\Analytics\Db\ReportMapper;
use OCA\Analytics\Notification\NotificationManager;
use OCA\Analytics\Tests\Stubs\FakeL10N;
use OCA\Analytics\Service\VariableService;
use OCA\Analytics\Storage\DatasetStorageResolver;
use OCA\Analytics\Db\FlexibleStorageMapper;
use OCA\Analytics\Exception\FlexibleStorageException;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IDateTimeFormatter;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class ThresholdServiceTest extends TestCase {
	private function createService(ThresholdMapper $thresholds, ReportMapper $reports, NotificationManager $notifications, ?FlexibleStorageMapper $storage = null): ThresholdService {
		$clock = $this->createMock(ITimeFactory::class);
		$clock->method('now')->willReturn(new \DateTimeImmutable('2026-03-11 13:47:23'));
		$variables = new VariableService(
			new NullLogger(),
			$this->createMock(\OCA\Analytics\Db\DatasetMapper::class),
			$this->createMock(IDateTimeFormatter::class),
			$clock, $this->createMock(\OCA\Analytics\Db\FlexibleStorageMapper::class)
		);

		return new ThresholdService(
			new NullLogger(),
			$thresholds,
			$notifications,
			$reports,
			$variables,
			new FakeL10N(),
			$this->createMock(DatasetStorageResolver::class),
			$storage ?? $this->createMock(FlexibleStorageMapper::class)
		);
	}

	/** @dataProvider validationData */
	public function testValidate(string $option, string $target, $input, ?string $expectedTarget, string $owner = 'u1'): void {
		$thresholds = $this->createMock(ThresholdMapper::class);
		$thresholds->expects($this->once())->method('getSevOneThresholdsByReport')->with(42)->willReturn([
			['id' => 17, 'dimension' => 0, 'option' => $option, 'target' => $target, 'user_id' => $owner],
		]);
		$reports = $this->createMock(ReportMapper::class);
		$reports->method('read')->with(42)->willReturn([
			'id' => 42, 'name' => 'Report A', 'user_id' => 'u1', 'dimension1' => 'Reading', 'dimension2' => 'Region', 'value' => 'Total',
		]);
		$notifications = $this->createMock(NotificationManager::class);
		if ($expectedTarget === null) {
			$notifications->expects($this->never())->method('triggerNotification');
		} else {
			$notifications->expects($this->once())->method('triggerNotification')->with(
				NotificationManager::SUBJECT_THRESHOLD, 42, 17,
				['report' => 'Report A', 'subject' => 'Reading', 'rule' => $option, 'value' => $expectedTarget],
				'u1'
			);
		}

		$result = $this->createService($thresholds, $reports, $notifications)->validate(42, $input, 'West', 25);
		$this->assertSame($expectedTarget === null ? null : 'Threshold value met', $result);
	}

	public static function validationData(): array {
		return [
			'numeric greater than' => ['GT', '10', 15, '10'],
			'date equal to today' => ['EQ', '%today%', '2026-03-11', '2026-03-11'],
			'date before today' => ['EQ', '%today%', '2026-03-10', null],
			'strictly later excludes today' => ['GT', '%today%', '2026-03-11', null],
			'strictly later includes tomorrow' => ['GT', '%today%', '2026-03-12', '2026-03-11'],
			'foreign threshold ignored' => ['EQ', '%today%', '2026-03-11', null, 'u2'],
			'string match' => ['GT', 'ABB', 'ABC', 'ABB'],
			'string mismatch' => ['GT', 'ABD', 'ABC', null],
			'numeric less than mismatch' => ['LT', '10', '20', null],
			'small fraction' => ['LT', '0.01', '0.00033', '0.01'],
			'negative fraction' => ['GT', '-0.01', '-0.00033', '-0.01'],
			'padded decimal' => ['EQ', '12.5', '12.5000000000', '12.5'],
			'large decimal' => ['GT', '99999999999999999999.1', '99999999999999999999.1000000001', '99999999999999999999.1'],
			'decimal match' => ['GT', '10', '10.11', '10'],
			'decimal mismatch' => ['LT', '10', '10.11', null],
			'thousands comma' => ['GT', '5000', '6,063', '5000'],
		];
	}

	/** @dataProvider measureComparisons */
	public function testMeasureThresholdsUseExactDecimalTargets(string $value, string $target, bool $matches): void {
		$thresholds = $this->createMock(ThresholdMapper::class);
		$thresholds->method('getSevOneThresholdsByReport')->willReturn([
			['id' => 17, 'dimension' => 2, 'option' => 'GT', 'target' => $target, 'user_id' => 'u1', 'source_column_ref' => 'c_5'],
		]);
		$reports = $this->createMock(ReportMapper::class);
		$report = ['id' => 42, 'name' => 'Sales', 'user_id' => 'u1', 'value' => 'Revenue'];
		$reports->method('read')->willReturn($report);
		$reports->method('reportsForDataset')->willReturn([$report]);
		$storage = $this->createMock(FlexibleStorageMapper::class);
		$storage->method('getColumns')->willReturn([['ref' => 'c_5', 'name' => 'Revenue', 'type' => 'decimal']]);
		$notifications = $this->createMock(NotificationManager::class);
		$notifications->expects($this->exactly($matches ? 2 : 0))->method('triggerNotification');
		$service = $this->createService($thresholds, $reports, $notifications, $storage);
		$service->validate(42, 'A', 'West', $value);
		$service->validateFlexible(7, ['c_5' => $value], true);
	}

	public static function measureComparisons(): array {
		return [
			['9.00', '10,5', false],
			['10.5000000001', '10,5', true],
			['99999999999999999999.1000000001', '99999999999999999999.1', true],
			['-99999999999999999999.1000000001', '-99999999999999999999,1', false],
			['0.00', '-0,0', false],
		];
	}

	public function testFlexibleDateThresholdMatchesOnlyTodayForTheReportOwner(): void {
		$reports = $this->createMock(ReportMapper::class);
		$reports->method('reportsForDataset')->with(7)->willReturn([['id' => 42, 'name' => 'Report A', 'user_id' => 'u1']]);
		$storage = $this->createMock(FlexibleStorageMapper::class);
		$storage->method('getColumns')->with(7)->willReturn([['ref' => 'c_5', 'name' => 'Reading date']]);
		$thresholds = $this->createMock(ThresholdMapper::class);
		$thresholds->method('getSevOneThresholdsByReport')->with(42)->willReturn([
			['id' => 17, 'source_column_ref' => 'c_5', 'option' => 'EQ', 'target' => '%today%', 'user_id' => 'u1'],
			['id' => 18, 'source_column_ref' => 'c_5', 'option' => 'EQ', 'target' => '%today%', 'user_id' => 'u2'],
		]);
		$notifications = $this->createMock(NotificationManager::class);
		$notifications->expects($this->once())->method('triggerNotification')->with(
			NotificationManager::SUBJECT_THRESHOLD, 42, 17,
			['report' => 'Report A', 'subject' => 'Reading date', 'rule' => 'EQ', 'value' => '2026-03-11'],
			'u1'
		);

		$this->createService($thresholds, $reports, $notifications, $storage)->validateFlexibleRecords(7, [
			['values' => ['c_5' => '2026-03-10'], 'insert' => true],
			['values' => ['c_5' => '2026-03-11'], 'insert' => false],
		]);
	}

	public function testCreateRejectsUnownedReport(): void {
		$thresholdMapper = $this->createMock(ThresholdMapper::class);
		$thresholdMapper->expects($this->never())->method('create');

		$reportMapper = $this->createMock(ReportMapper::class);
		$reportMapper->expects($this->once())
			->method('readOwn')
			->with(55)
			->willReturn(false);
		$reportMapper->expects($this->never())->method('increaseVersionByReport');

		$service = new ThresholdService(
			new NullLogger(),
			$thresholdMapper,
			$this->createMock(NotificationManager::class),
			$reportMapper,
			$this->createMock(VariableService::class),
			new FakeL10N(),
			$this->createMock(DatasetStorageResolver::class),
			$this->createMock(FlexibleStorageMapper::class)
		);

		$this->assertSame(0, $service->create(55, 0, 'EQ', 'x', 1, 'row'));
	}

	public function testCreateRequiresStableSourceReferenceForFlexibleReport(): void {
		$thresholdMapper = $this->createMock(ThresholdMapper::class);
		$thresholdMapper->expects($this->never())->method('create');
		$reportMapper = $this->createMock(ReportMapper::class);
		$reportMapper->method('readOwn')->with(55)->willReturn(['id' => 55, 'dataset' => 7]);
		$reportMapper->expects($this->never())->method('increaseVersionByReport');
		$resolver = $this->createMock(DatasetStorageResolver::class);
		$resolver->method('resolve')->with(7, true)->willReturn([
			'mode' => DatasetStorageResolver::FLEXIBLE_SHARED,
			'dataset' => ['id' => 7],
		]);
		$service = new ThresholdService(
			new NullLogger(),
			$thresholdMapper,
			$this->createMock(NotificationManager::class),
			$reportMapper,
			$this->createMock(VariableService::class),
			new FakeL10N(),
			$resolver,
			$this->createMock(FlexibleStorageMapper::class)
		);

		$this->expectException(FlexibleStorageException::class);
		$service->create(55, 0, 'EQ', 'x', 1, 'row');
	}
}

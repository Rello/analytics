<?php
namespace OCA\Analytics\Tests\Service;

use OCA\Analytics\Service\VariableService;
use OCA\Analytics\Db\DatasetMapper;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IDateTimeFormatter;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class VariableServiceTest extends TestCase
{
    private const NOW = '2026-05-28 13:47:23';
    private \DateTimeImmutable $now;
    private VariableService $service;

    protected function setUp(): void
    {
        $datasetMapper = $this->createMock(DatasetMapper::class);
        $datasetMapper->method('getLastUpdate')->willReturn(strtotime('2022-01-01 12:00:00'));
        $datasetMapper->method('getOwner')->willReturn('owner');

        $dateFormatter = $this->createMock(IDateTimeFormatter::class);
        $dateFormatter->method('formatDate')->willReturnCallback(function (int $ts) {
            return date('Y-m-d', $ts);
        });
        $dateFormatter->method('formatTime')->willReturnCallback(function (int $ts) {
            return date('H:i', $ts);
        });

        $clock = $this->createMock(ITimeFactory::class);
        $this->now = new \DateTimeImmutable(self::NOW);
        $clock->method('now')->willReturnCallback(fn () => $this->now);
        $this->service = new VariableService(
            new NullLogger(),
            $datasetMapper,
            $dateFormatter,
            $clock, $this->createMock(\OCA\Analytics\Db\FlexibleStorageMapper::class)
        );
    }

    public function testRelativeFiltersUseColumnTypesAndKeepExplicitFormats(): void
    {
        $metadata = [
            'columns' => [['ref' => 'c_1', 'type' => 'date'], ['ref' => 'c_2', 'type' => 'datetime']],
            'filteroptions' => json_encode(['filter' => [
                'c_1' => ['option' => 'LT', 'value' => '%today%'],
                ['dimension' => 'c_2', 'option' => 'GT', 'value' => '%last month%'],
                ['dimension' => 'c_2', 'option' => 'GT', 'value' => '%current quarter%'],
                ['dimension' => 'c_1', 'option' => 'GT', 'value' => '%last quarter%'],
                ['dimension' => 'c_1', 'option' => 'GT', 'value' => '%today%(Ymd)'],
                ['dimension' => 'c_1', 'option' => 'BETWEEN', 'value' => ['2026-03-01', '2026-03-15']],
            ]]),
        ];
        $result = $this->service->replaceFilterVariables($metadata);
        $filters = json_decode($result['filteroptions'], true)['filter'];
        $this->assertSame(['option' => 'LT', 'value' => '2026-05-28'], $filters['c_1']);
        $this->assertSame(date(DATE_ATOM, strtotime('2026-04-01')), $filters[0]['value']);
        $this->assertSame('BETWEEN', $filters[1]['option']);
        $this->assertSame([date(DATE_ATOM, strtotime('2026-04-01')), date(DATE_ATOM, strtotime('2026-06-30 23:59:59'))], $filters[1]['value']);
        $this->assertSame(['2026-01-01', '2026-03-31'], $filters[2]['value']);
        $this->assertSame('20260528', $filters[3]['value']);
        $this->assertSame(['2026-03-01', '2026-03-15'], $filters[4]['value']);
    }

    public function testOnlyDatasetBackedTitlesResolveDatasetVariables(): void
    {
        $live = ['dataset' => 0, 'name' => '%owner% %lastUpdateDate%'];
        $this->assertSame($live, $this->service->replaceTextVariables($live));
        $item = ['id' => 3, 'item_type' => 'dataset', 'name' => '%owner% %lastUpdateDate%'];
        $this->assertSame('owner 2022-01-01', $this->service->replaceTextVariables($item)['name']);
    }

    public function testOversizedQuarterOffsetsAreRejected(): void
    {
        foreach (['next', 'last', 'yester'] as $direction) {
            $variable = '%' . $direction . '999999999999999999999999999999quarters%';

            $report = ['filteroptions' => json_encode(['filter' => [['option' => 'GT', 'value' => $variable]]])];
            $this->assertSame($report, $this->service->replaceFilterVariables($report));
        }
    }

    public function testReplaceThresholdsVariables()
    {
        $thresholds = [
            ['value' => '%today%'],
            ['target' => '%next 2 days%'],
            ['target' => '%current quarter%'],
            ['value' => 'literal'],
            ['target' => '10'],
        ];
        $this->assertSame([
            ['value' => '2026-05-28'],
            ['target' => '2026-05-30'],
            ['target' => '2026-04-01'],
            ['value' => 'literal'],
            ['target' => '10'],
        ], $this->service->replaceThresholdsVariables($thresholds));
    }

    public function testReplaceTextVariables()
    {
        $now = strtotime(self::NOW);
        $metadata = [
            'dataset' => 1,
            'name' => 'Name %currentDate% %currentTime% %now% %lastUpdateDate% %lastUpdateTime% %owner%',
            'subheader' => 'Header %currentDate%',
        ];

        $expected = [
            'dataset' => 1,
            'name' => 'Name 2026-05-28 13:47 ' . $now . ' 2022-01-01 12:00 owner',
            'subheader' => 'Header 2026-05-28',
        ];

        $result = $this->service->replaceTextVariables($metadata);
        $this->assertSame($expected['name'], $result['name']);
        $this->assertSame($expected['subheader'], $result['subheader']);
    }

    public function testReplaceTextVariablesSingle()
    {
        $field = 'Value %currentDate% %currentTime% %now%';
        $this->assertSame('Value 2026-05-28 13:47 ' . strtotime(self::NOW), $this->service->replaceTextVariablesSingle($field));
    }

    public function testReplaceDatasourceColumns()
    {
        $this->assertSame('2026-05-28 00:00:00', $this->service->replaceDatasourceColumns('%today%'));
        $this->assertSame('2026-05-27 00:00:00', $this->service->replaceDatasourceColumns('%yesterday%'));
        $this->assertSame('2026-05-18 00:00:00', $this->service->replaceDatasourceColumns('%last week%'));
        $this->assertSame('%currentDate%', $this->service->replaceDatasourceColumns('%currentDate%'));
        $this->assertSame('%current quarter%', $this->service->replaceDatasourceColumns('%current quarter%'));
    }

    public function testReplaceDatasourceTextPreservesPathAndFormatting(): void
    {
        $result = $this->service->replaceDatasourceText('/reports/export_%today%(Y-m-d).csv');

        $this->assertSame('/reports/export_2026-05-28.csv', $result);
    }

    public function testReplaceDatasourceTextLeavesUnknownVariablesUntouched(): void
    {
        $this->assertSame('/reports/%unknown%.csv', $this->service->replaceDatasourceText('/reports/%unknown%.csv'));
    }

    /** @dataProvider replaceFilterVariablesProvider */
    public function testReplaceFilterVariables(string $variable, string $inputOption, string $expectedOption, string|array $expectedValue, string $now = self::NOW): void
    {
        $this->now = new \DateTimeImmutable($now);
        $filter = ['option' => $inputOption, 'value' => $variable];
        $report = ['filteroptions' => json_encode(['filter' => [$filter]], JSON_THROW_ON_ERROR)];
        $result = $this->service->replaceFilterVariables($report);
        $this->assertSame(
            ['filter' => [['option' => $expectedOption, 'value' => $expectedValue]]],
            json_decode($result['filteroptions'], true, 512, JSON_THROW_ON_ERROR)
        );
    }

    public static function replaceFilterVariablesProvider(): array
    {
        return [
            'today' => ['%today%', 'EQ', 'GT', '2026-05-28 00:00:00'],
            'yesterday' => ['%yesterday%', 'EQ', 'GT', '2026-05-27 00:00:00'],
            'last 20 days preserves explicit less-than' => ['%last 20 days% ', 'LT', 'LT', '2026-05-08 00:00:00'],
            'today with Unix format' => ['%today%(X)', 'NEQ', 'GT', (string)strtotime('2026-05-28 00:00:00')],
            'current week starts on Monday' => ['%current week%', 'EQ', 'GT', '2026-05-25 00:00:00'],
            'last week' => ['%last week%', 'EQ', 'GT', '2026-05-18 00:00:00'],
            'last two weeks count back from Monday' => ['%last2weeks%', 'LT', 'LT', '2026-05-11 00:00:00'],
            'next week with custom format' => ['%next week%(Y-m-d)', 'EQ', 'GT', '2026-06-01'],
            'next month' => ['%next month%(Y-m-d)', 'EQ', 'GT', '2026-06-01'],
            'next three months' => ['%next3months%(Y-m-d)', 'EQ', 'GT', '2026-08-01'],
            'current month starts at midnight' => ['%current month%', 'EQ', 'GT', '2026-05-01 00:00:00'],
            'previous month from March 31' => ['%last month%', 'LT', 'LT', '2026-02-01 00:00:00', '2026-03-31 13:47:23'],
            'next month from January 31 in a leap year' => ['%next month%', 'EQ', 'GT', '2024-02-01 00:00:00', '2024-01-31 13:47:23'],
            'two months across New Year' => ['%last2months%', 'EQ', 'GT', '2025-11-01 00:00:00', '2026-01-31 13:47:23'],
            'tomorrow on leap day' => ['%next day%', 'EQ', 'GT', '2024-02-29 00:00:00', '2024-02-28 13:47:23'],
            'week beginning in the previous year' => ['%current week%', 'EQ', 'GT', '2025-12-29 00:00:00', '2026-01-01 13:47:23'],
            'current year' => ['%current year%(Y-m-d)', 'EQ', 'GT', '2026-01-01'],
            'next two years' => ['%next2years%(Y-m-d)', 'EQ', 'GT', '2028-01-01'],
            'first quarter' => ['%first quarter%', 'EQ', 'BETWEEN', ['2026-01-01 00:00:00', '2026-03-31 23:59:59']],
            'second quarter' => ['%second quarter%', 'EQ', 'BETWEEN', ['2026-04-01 00:00:00', '2026-06-30 23:59:59']],
            'third quarter' => ['%third quarter%', 'EQ', 'BETWEEN', ['2026-07-01 00:00:00', '2026-09-30 23:59:59']],
            'fourth quarter' => ['%fourth quarter%', 'EQ', 'BETWEEN', ['2026-10-01 00:00:00', '2026-12-31 23:59:59']],
            'current quarter overrides less-than' => ['%current quarter%', 'LT', 'BETWEEN', ['2026-04-01 00:00:00', '2026-06-30 23:59:59']],
            'last quarter' => ['%last quarter%', 'EQ', 'BETWEEN', ['2026-01-01 00:00:00', '2026-03-31 23:59:59']],
            'last two quarters' => ['%last2quarters%', 'EQ', 'BETWEEN', ['2025-10-01 00:00:00', '2025-12-31 23:59:59']],
            'next quarter' => ['%next quarter%', 'EQ', 'BETWEEN', ['2026-07-01 00:00:00', '2026-09-30 23:59:59']],
            'next two quarters' => ['%next2quarters%', 'EQ', 'BETWEEN', ['2026-10-01 00:00:00', '2026-12-31 23:59:59']],
            'next quarters cross years' => ['%next401quarters%', 'EQ', 'BETWEEN', ['2126-07-01 00:00:00', '2126-09-30 23:59:59']],
            'previous quarters cross years' => ['%last401quarters%', 'EQ', 'BETWEEN', ['1926-01-01 00:00:00', '1926-03-31 23:59:59']],
        ];
    }
}

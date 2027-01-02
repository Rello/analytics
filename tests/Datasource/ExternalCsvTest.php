<?php
namespace OCA\Analytics\Tests\Datasource;

use OCA\Analytics\Datasource\ExternalCsv;
use OCA\Analytics\Tests\Stubs\FakeL10N;
use OCA\Analytics\Service\VariableService;
use OCA\Analytics\Security\ExternalHttpClient;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class ExternalCsvTest extends TestCase
{
    private ExternalCsv $csv;
    private ExternalHttpClient $httpClient;

    protected function setUp(): void
    {
        $variableService = $this->createMock(VariableService::class);
        $this->httpClient = $this->createMock(ExternalHttpClient::class);
        $this->csv = new ExternalCsv('uid', new FakeL10N(), new NullLogger(), $variableService, $this->httpClient);
    }

    /** @dataProvider numberFormats */
    public function testQuotedNumbersKeepOriginalResponse(array $options, array $expected): void
    {
        $body = "Code,Revenue,Cost\n00123,\"1.234,50\",\"1,234.50\"";
        $this->httpClient->method('request')->willReturn(['status' => 200, 'error' => null, 'body' => $body]);

        $result = $this->csv->readData(['link' => 'https://example.org/data.csv'] + $options);

        $this->assertSame(['Code', 'Revenue', 'Cost'], $result['header']);
        $this->assertSame([$expected], $result['data']);
        $this->assertSame($body, $result['rawdata']);
    }

    public static function numberFormats(): array
    {
        $original = ['00123', '1.234,50', '1,234.50'];
        return [
            'legacy report' => [[], $original],
            'explicit default' => [['numberFormat' => 'default'], $original],
            'decimal comma' => [['numberFormat' => 'comma'], ['00123', '1234.50', '1,234.50']],
            'decimal point' => [['numberFormat' => 'dot'], ['00123', '1.234,50', '1234.50']],
        ];
    }

    public function testSelectedColumnsUseDecimalPointWithoutConvertingCodesOrMalformedValues(): void
    {
        $body = "Skip;Amount;Code;Invalid;Note\nA;-1,234,567.8901234567;01,234;12,34.50;1,234.50 USD";
        $this->httpClient->method('request')->willReturn(['status' => 200, 'error' => null, 'body' => $body]);

        $result = $this->csv->readData([
            'link' => 'https://example.org/data.csv',
            'columns' => '3,4,5,2',
            'numberFormat' => 'dot',
        ]);

        $this->assertSame(['Code', 'Invalid', 'Note', 'Amount'], $result['header']);
        $this->assertSame([['01,234', '12,34.50', '1,234.50 USD', '-1234567.8901234567']], $result['data']);
        $this->assertSame($body, $result['rawdata']);
    }

    /**
     * @dataProvider delimiterProvider
     */
    public function testDetectDelimiter(string $row, string $expected): void
    {
        $this->httpClient->method('request')->willReturn(['status' => 200, 'error' => null, 'body' => $row]);
        $result = $this->csv->readData(['link' => 'https://example.org/data.csv']);
        $this->assertSame(explode($expected, $row), $result['header']);
    }

    public function delimiterProvider(): array
    {
        return [
            ['a,b,c', ','],
            ['a;b;c', ';'],
            ['a|b|c', '|'],
            ["a\tb\tc", "\t"],
        ];
    }
}

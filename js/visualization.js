/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2019-2024 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/** global: OCA */
/** global: OCP */
/** global: OC */
/** global: table */
/** global: Chart */
/** global: cloner */
/** global: Headers */

'use strict';

// Workaround because NC still delivers moment but triggers a deprecated warning every time it is used
var myMoment = moment;

// Shared by all entry points, including standalone widgets and public charts.
OCA.Analytics.chartTypeMapping = {
    datetime: 'line', column: 'bar', columnSt: 'bar', columnSt100: 'bar',
    area: 'line', line: 'line', doughnut: 'doughnut', funnel: 'funnel',
};

/**
 * @namespace OCA.Analytics.Visualization
 */
OCA.Analytics.Visualization = {
    defaultColorPalette: ["#1A366C", "#EA6A47", "#a3acb9", "#6AB187", "#39a7db", "#c85200", "#57606c", "#a3cce9", "#ffbc79", "#c8d0d9"],
    htmlEscapeMap: {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#x27;',
        '`': '&#x60;',
    },
    htmlUnescapeMap: {
        '&amp;': '&',
        '&lt;': '<',
        '&gt;': '>',
        '&quot;': '"',
        '&#039;': "'",
        '&#x27;': "'",
        '&#x60;': '`',
    },

    escapeHtml: function (value) {
        return value === null || value === undefined
            ? ''
            : String(value).replace(
                /[&<>"'`]/g,
                character => OCA.Analytics.Visualization.htmlEscapeMap[character]
            );
    },

    unescapeHtml: function (value) {
        return value === null || value === undefined
            ? ''
            : String(value).replace(
                /&(amp|lt|gt|quot|#039|#x27|#x60);/g,
                entity => OCA.Analytics.Visualization.htmlUnescapeMap[entity]
            );
    },

    timeAggregationFormats: {
        day: 'YYYY-MM-DD',
        week: 'YYYY-MM-DD',
        month: 'YYYY-MM',
        quarter: 'YYYY-[Q]Q',
        year: 'YYYY',
    },

    _hexToRgbCache: {},

    getNearestXItems: function (chart, event, options, useFinalPosition) {
        const nearest = Chart.Interaction.modes.nearest(chart, event, {
            axis: 'x',
            intersect: options.intersect,
            includeInvisible: options.includeInvisible,
        }, useFinalPosition);
        if (nearest.length < 2) return nearest;

        // At a midpoint Chart.js returns both dates. Sparse series can have
        // different array indexes for the same date, so match their parsed x.
        const getX = item => chart.getDatasetMeta(item.datasetIndex).controller.getParsed(item.index).x;
        const selectedX = getX(nearest[0]);
        return nearest.filter(item => getX(item) === selectedX);
    },

    getSharedTooltipOptions: function () {
        return {
            mode: 'x',
            intersect: false,
            filter: function (context, index, tooltipItems) {
                return tooltipItems.findIndex((tooltipItem) => tooltipItem.datasetIndex === context.datasetIndex) === index;
            },
            callbacks: {
                label: OCA.Analytics.Visualization.formatSharedTooltipLabel,
            },
        };
    },

    formatSharedTooltipLabel: function (context) {
        const datasetLabel = context.dataset.label || context.label || '';
        const value = context.parsed?.y ?? context.parsed;
        const numericValue = parseFloat(value);
        if (!isNaN(numericValue)) {
            return datasetLabel + ': ' + numericValue.toLocaleString();
        }
        return datasetLabel;
    },

    getHexToRgb: function (hex) {
        if (typeof hex !== 'string') {
            return [0, 0, 0];
        }

        let normalizedHex = hex.trim().toLowerCase();

        if (normalizedHex === '') {
            return [0, 0, 0];
        }

        if (!normalizedHex.startsWith('#')) {
            normalizedHex = '#' + normalizedHex;
        }

        let expandedHex = normalizedHex.replace(/^#?([a-f\d])([a-f\d])([a-f\d])$/i, (m, r, g, b) => '#' + r + r + g + g + b + b);

        if (!/^#[a-f\d]{6}$/i.test(expandedHex)) {
            return [0, 0, 0];
        }

        const cacheKey = expandedHex;

        if (!this._hexToRgbCache[cacheKey]) {
            this._hexToRgbCache[cacheKey] = expandedHex.substring(1).match(/.{2}/g).map(x => parseInt(x, 16));
        }

        return this._hexToRgbCache[cacheKey];
    },

    thresholdColorAreaRed: 'LightCoral',
    thresholdColorAreaOrange: 'Moccasin',
    thresholdColorAreaGreen: 'LightGreen',

    thresholdColorNumberRed: 'Crimson',
    thresholdColorNumberOrange: 'Gold',
    thresholdColorNumberGreen: 'Green',

    // operators used for threshold comparisons in multiple functions
    thresholdOperators: {
        '=': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x === y),
        'EQ': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x === y),
        '!=': (a, b) => !OCA.Analytics.Visualization.thresholdOperators['EQ'](a, b),
        'NE': (a, b) => !OCA.Analytics.Visualization.thresholdOperators['EQ'](a, b),
        '<': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x < y),
        'LT': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x < y),
        '>': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x > y),
        'GT': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x > y),
        '<=': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x <= y),
        'LE': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x <= y),
        '>=': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x >= y),
        'GE': (a, b) => OCA.Analytics.Visualization.compareValues(a, b, (x, y) => x >= y),
        'LIKE': (a, b) => OCA.Analytics.Visualization.normalizeThresholdString(a).toLowerCase()
            .includes(OCA.Analytics.Visualization.normalizeThresholdString(b).toLowerCase()),
        'IN': (a, b) => String(b)
            .split(',')
            .map(v => OCA.Analytics.Visualization.normalizeThresholdString(v).toLowerCase())
            .includes(OCA.Analytics.Visualization.normalizeThresholdString(a).toLowerCase()),
    },

    matchesThreshold: function (threshold, value) {
        const operator = OCA.Analytics.Visualization.thresholdOperators[String(threshold.option).toUpperCase()];
        return operator?.(value, threshold.value) === true;
    },

    normalizeThresholdString: function (value) {
        if (value === null || value === undefined) {
            return '';
        }

        let normalizedValue = String(value).trim();
        const quotePairs = [['"', '"'], ['\'', '\'']];

        for (const [startQuote, endQuote] of quotePairs) {
            if (normalizedValue.length >= 2
                && normalizedValue.startsWith(startQuote)
                && normalizedValue.endsWith(endQuote)
            ) {
                normalizedValue = normalizedValue.slice(1, -1).trim();
                break;
            }
        }

        return normalizedValue;
    },

    normalizeThresholdNumber: function (str) {
        str = str.trim();
        const hasComma = str.includes(',');
        const hasDot = str.includes('.');

        if (hasComma && hasDot) {
            if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
                // comma as decimal separator
                str = str.replace(/\./g, '');
                str = str.replace(',', '.');
            } else {
                // dot as decimal separator
                str = str.replace(/,/g, '');
            }
        } else if (hasComma) {
            str = str.indexOf(',') !== str.lastIndexOf(',') ? str.replace(/,/g, '') : str.replace(',', '.');
        } else if (hasDot && str.indexOf('.') !== str.lastIndexOf('.')) {
            str = str.replace(/\./g, '');
        }

        return str.replace(/\s/g, '').replace(/^([+-]?)\./, (_, sign) => sign + '0.');
    },

    compareValues: function (a, b, fn) {
        const normalizedA = OCA.Analytics.Visualization.normalizeThresholdString(a);
        const normalizedB = OCA.Analytics.Visualization.normalizeThresholdString(b);
        // Keep decimal digits intact and bound the exponent used for padding.
        const decimal = /^([+-]?\d+)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/i;
        const left = decimal.exec(OCA.Analytics.Visualization.normalizeThresholdNumber(normalizedA));
        const right = decimal.exec(OCA.Analytics.Visualization.normalizeThresholdNumber(normalizedB));
        if (left && right) {
            const [, wholeA, fractionA = '', exponentA = 0] = left;
            const [, wholeB, fractionB = '', exponentB = 0] = right;
            const shift = (fractionB.length - exponentB) - (fractionA.length - exponentA);
            return fn(
                BigInt(wholeA + fractionA + '0'.repeat(Math.max(0, shift))),
                BigInt(wholeB + fractionB + '0'.repeat(Math.max(0, -shift)))
            );
        }
        return fn(normalizedA.toLowerCase(), normalizedB.toLowerCase());
    },

    dataTableInitialized: {},

    getCalculatedColumns: function (tableOptions) {
        if (!tableOptions || typeof tableOptions !== 'object') {
            return [];
        }

        const rawCalculatedColumns = typeof tableOptions.calculatedColumns === 'string'
            ? tableOptions.calculatedColumns.trim()
            : '';

        if (rawCalculatedColumns === '') {
            tableOptions._analyticsCalculatedColumnsRaw = '';
            tableOptions._analyticsCalculatedColumnsParsed = [];
            return [];
        }

        if (tableOptions._analyticsCalculatedColumnsRaw === rawCalculatedColumns
            && Array.isArray(tableOptions._analyticsCalculatedColumnsParsed)
        ) {
            return tableOptions._analyticsCalculatedColumnsParsed;
        }

        let parsedCalculatedColumns = [];
        try {
            const normalizedCalculatedColumns = rawCalculatedColumns.charAt(0) === '['
                ? rawCalculatedColumns
                : '[' + rawCalculatedColumns + ']';
            const parsedValue = JSON.parse(normalizedCalculatedColumns);
            parsedCalculatedColumns = Array.isArray(parsedValue)
                ? parsedValue
                    .map(calc => OCA.Analytics.Visualization.normalizeCalculatedColumn(calc))
                    .filter(calc => calc !== null)
                : [];
        } catch (e) {
            parsedCalculatedColumns = [];
        }

        tableOptions._analyticsCalculatedColumnsRaw = rawCalculatedColumns;
        tableOptions._analyticsCalculatedColumnsParsed = parsedCalculatedColumns;
        return parsedCalculatedColumns;
    },

    normalizeCalculatedColumn: function (calc) {
        if (!calc || typeof calc !== 'object') {
            return null;
        }

        const operation = typeof calc.operation === 'string' ? calc.operation : 'add';
        const columns = Array.isArray(calc.columns)
            ? calc.columns
                .map(index => parseInt(index, 10))
                .filter(index => !Number.isNaN(index) && index >= 0)
            : [];

        return {
            version: parseInt(calc.version, 10) === 2 ? 2 : 1,
            operation: operation,
            columns: columns,
            references: Array.isArray(calc.references)
                ? calc.references.filter(reference => typeof reference === 'string' && reference !== '')
                : [],
            title: typeof calc.title === 'string' ? calc.title : '',
            expression: typeof calc.expression === 'string' ? calc.expression.trim() : '',
        };
    },

    getTableColumnReference: function (kind, sourceIndex, header, value = null, stableReference = null) {
        const parts = stableReference
            ? [kind + '-ref', stableReference]
            : [kind, String(sourceIndex), encodeURIComponent(String(header ?? ''))];
        if (value !== null) {
            parts.push(encodeURIComponent(String(value)));
        }
        return parts.join(':');
    },

    parseCalculatedColumnNumber: function (value) {
        if (typeof value === 'number') {
            return Number.isFinite(value) ? value : 0;
        }

        if (value === null || value === undefined || value === '') {
            return 0;
        }

        let normalizedValue = String(value).trim();
        normalizedValue = OCA.Analytics.Visualization.unescapeHtml(normalizedValue);
        normalizedValue = normalizedValue.replace(/<[^>]*>/g, '').replace(/%$/, '').trim();

        const hasComma = normalizedValue.includes(',');
        const hasDot = normalizedValue.includes('.');
        if (hasComma && hasDot) {
            if (normalizedValue.lastIndexOf(',') > normalizedValue.lastIndexOf('.')) {
                normalizedValue = normalizedValue.replace(/\./g, '').replace(',', '.');
            } else {
                normalizedValue = normalizedValue.replace(/,/g, '');
            }
        } else if (hasComma) {
            const commaIndex = normalizedValue.lastIndexOf(',');
            const digitsAfterComma = normalizedValue.length - commaIndex - 1;
            normalizedValue = digitsAfterComma <= 2
                ? normalizedValue.replace(',', '.')
                : normalizedValue.replace(/,/g, '');
        } else if (hasDot) {
            const dotIndex = normalizedValue.lastIndexOf('.');
            const digitsAfterDot = normalizedValue.length - dotIndex - 1;
            if (digitsAfterDot > 2) {
                normalizedValue = normalizedValue.replace(/\./g, '');
            }
        }

        normalizedValue = normalizedValue.replace(/\s/g, '');
        const numericValue = parseFloat(normalizedValue);
        return Number.isFinite(numericValue) ? numericValue : 0;
    },

    tokenizeCalculatedColumnExpression: function (expression) {
        const source = String(expression || '');
        const tokens = [];
        let position = 0;

        while (position < source.length) {
            const remaining = source.slice(position);
            const character = source[position];

            if (/\s/.test(character)) {
                position++;
                continue;
            }

            const columnMatch = remaining.match(/^(?:column|col)(\d+)\b/i);
            if (columnMatch) {
                const columnNumber = parseInt(columnMatch[1], 10);
                if (Number.isNaN(columnNumber) || columnNumber < 1) {
                    throw new Error('Invalid column reference');
                }
                tokens.push({type: 'column', index: columnNumber - 1});
                position += columnMatch[0].length;
                continue;
            }

            const referenceMatch = remaining.match(/^ref(\d+)\b/i);
            if (referenceMatch) {
                const referenceNumber = parseInt(referenceMatch[1], 10);
                if (Number.isNaN(referenceNumber) || referenceNumber < 1) {
                    throw new Error('Invalid column reference');
                }
                tokens.push({type: 'column', index: referenceNumber - 1});
                position += referenceMatch[0].length;
                continue;
            }

            const bracketColumnMatch = remaining.match(/^\[(\d+)\]/);
            if (bracketColumnMatch) {
                const columnNumber = parseInt(bracketColumnMatch[1], 10);
                if (Number.isNaN(columnNumber) || columnNumber < 1) {
                    throw new Error('Invalid column reference');
                }
                tokens.push({type: 'column', index: columnNumber - 1});
                position += bracketColumnMatch[0].length;
                continue;
            }

            const numberMatch = remaining.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
            if (numberMatch) {
                tokens.push({type: 'number', value: parseFloat(numberMatch[0])});
                position += numberMatch[0].length;
                continue;
            }

            const functionMatch = remaining.match(/^round\b/i);
            if (functionMatch) {
                tokens.push({type: 'function', value: 'round'});
                position += functionMatch[0].length;
                continue;
            }

            if ('+-*/'.includes(character)) {
                tokens.push({type: 'operator', value: character});
                position++;
                continue;
            }

            if (character === '(') {
                tokens.push({type: 'leftParen'});
                position++;
                continue;
            }

            if (character === ')') {
                tokens.push({type: 'rightParen'});
                position++;
                continue;
            }

            if (character === ',') {
                tokens.push({type: 'comma'});
                position++;
                continue;
            }

            throw new Error('Invalid formula token');
        }

        return tokens;
    },

    parseCalculatedColumnExpression: function (expression) {
        const tokens = this.tokenizeCalculatedColumnExpression(expression);
        if (tokens.length === 0) {
            throw new Error('Empty formula');
        }

        const output = [];
        const operators = [];
        const precedence = {'u+': 3, 'u-': 3, '*': 2, '/': 2, '+': 1, '-': 1};
        const rightAssociative = {'u+': true, 'u-': true};
        let previousType = 'start';

        tokens.forEach(token => {
            if (token.type === 'number' || token.type === 'column') {
                if (previousType === 'value' || previousType === 'function') {
                    throw new Error('Missing operator');
                }
                output.push(token);
                previousType = 'value';
                return;
            }

            if (token.type === 'function') {
                if (previousType === 'value') {
                    throw new Error('Missing operator');
                }
                operators.push(token);
                previousType = 'function';
                return;
            }

            if (token.type === 'leftParen') {
                if (previousType === 'value') {
                    throw new Error('Missing operator');
                }
                operators.push({
                    ...token,
                    functionCall: previousType === 'function',
                    argumentCount: 1,
                });
                previousType = 'leftParen';
                return;
            }

            if (token.type === 'comma') {
                if (previousType !== 'value') {
                    throw new Error('Missing function argument');
                }
                while (operators.length && operators[operators.length - 1].type !== 'leftParen') {
                    output.push(operators.pop());
                }
                const leftParen = operators[operators.length - 1];
                if (!leftParen || !leftParen.functionCall) {
                    throw new Error('Comma outside function');
                }
                leftParen.argumentCount++;
                previousType = 'comma';
                return;
            }

            if (token.type === 'rightParen') {
                if (previousType === 'operator' || previousType === 'leftParen' || previousType === 'comma'
                    || previousType === 'function' || previousType === 'start') {
                    throw new Error('Invalid closing parenthesis');
                }
                while (operators.length && operators[operators.length - 1].type !== 'leftParen') {
                    output.push(operators.pop());
                }
                if (!operators.length) {
                    throw new Error('Unmatched closing parenthesis');
                }
                const leftParen = operators.pop();
                if (leftParen.functionCall) {
                    const functionToken = operators.pop();
                    if (!functionToken || functionToken.type !== 'function') {
                        throw new Error('Invalid function call');
                    }
                    if (functionToken.value === 'round' && ![1, 2].includes(leftParen.argumentCount)) {
                        throw new Error('Invalid ROUND argument count');
                    }
                    output.push({...functionToken, argumentCount: leftParen.argumentCount});
                }
                previousType = 'value';
                return;
            }

            if (token.type === 'operator') {
                const isUnary = (token.value === '+' || token.value === '-')
                    && (previousType === 'start' || previousType === 'operator' || previousType === 'leftParen'
                        || previousType === 'comma');
                if (!isUnary && previousType !== 'value') {
                    throw new Error('Missing left operand');
                }

                const operatorToken = {
                    type: 'operator',
                    value: isUnary ? 'u' + token.value : token.value,
                };

                while (operators.length && operators[operators.length - 1].type === 'operator') {
                    const topOperator = operators[operators.length - 1].value;
                    const shouldPop = rightAssociative[operatorToken.value]
                        ? precedence[operatorToken.value] < precedence[topOperator]
                        : precedence[operatorToken.value] <= precedence[topOperator];
                    if (!shouldPop) {
                        break;
                    }
                    output.push(operators.pop());
                }

                operators.push(operatorToken);
                previousType = 'operator';
            }
        });

        if (previousType === 'operator' || previousType === 'leftParen' || previousType === 'comma'
            || previousType === 'function' || previousType === 'start') {
            throw new Error('Incomplete formula');
        }

        while (operators.length) {
            const operator = operators.pop();
            if (operator.type === 'leftParen') {
                throw new Error('Unmatched opening parenthesis');
            }
            if (operator.type === 'function') {
                throw new Error('Function call needs parentheses');
            }
            output.push(operator);
        }

        return output;
    },

    getCalculatedColumnExpressionColumnIndexes: function (expression) {
        const indexes = [];
        this.tokenizeCalculatedColumnExpression(expression).forEach(token => {
            if (token.type === 'column' && !indexes.includes(token.index)) {
                indexes.push(token.index);
            }
        });
        return indexes;
    },

    getCalculatedColumnExpressionRpn: function (calc) {
        const expression = calc.expression || '';
        if (calc._analyticsFormulaExpression === expression && Array.isArray(calc._analyticsFormulaRpn)) {
            return calc._analyticsFormulaRpn;
        }

        calc._analyticsFormulaExpression = expression;
        calc._analyticsFormulaRpn = this.parseCalculatedColumnExpression(expression);
        return calc._analyticsFormulaRpn;
    },

    evaluateCalculatedColumnExpression: function (row, calc) {
        const stack = [];
        const rpn = this.getCalculatedColumnExpressionRpn(calc);

        rpn.forEach(token => {
            if (token.type === 'number') {
                stack.push(token.value);
                return;
            }

            if (token.type === 'column') {
                stack.push(this.parseCalculatedColumnNumber(row[token.index]));
                return;
            }

            if (token.type === 'function') {
                if (token.value !== 'round' || ![1, 2].includes(token.argumentCount)
                    || stack.length < token.argumentCount) {
                    throw new Error('Invalid formula function');
                }
                const decimals = token.argumentCount === 2 ? stack.pop() : 0;
                const value = stack.pop();
                const normalizedDecimals = Math.max(-15, Math.min(15, Math.trunc(decimals)));
                const factor = Math.pow(10, normalizedDecimals);
                stack.push(Math.round((value + Number.EPSILON) * factor) / factor);
                return;
            }

            if (token.type === 'operator' && (token.value === 'u+' || token.value === 'u-')) {
                if (stack.length < 1) {
                    throw new Error('Missing formula operand');
                }
                const value = stack.pop();
                stack.push(token.value === 'u-' ? -value : value);
                return;
            }

            if (token.type === 'operator') {
                if (stack.length < 2) {
                    throw new Error('Missing formula operand');
                }
                const right = stack.pop();
                const left = stack.pop();
                if (token.value === '+') {
                    stack.push(left + right);
                } else if (token.value === '-') {
                    stack.push(left - right);
                } else if (token.value === '*') {
                    stack.push(left * right);
                } else if (token.value === '/') {
                    stack.push(right === 0 ? 0 : left / right);
                }
            }
        });

        if (stack.length !== 1 || !Number.isFinite(stack[0])) {
            return 0;
        }
        return stack[0];
    },

    isCalculatedColumnRenderable: function (calc) {
        if (!calc || typeof calc !== 'object') {
            return false;
        }

        if (calc.operation === 'formula') {
            try {
                this.parseCalculatedColumnExpression(calc.expression);
                return true;
            } catch (e) {
                return false;
            }
        }

        if (calc.operation === 'percentage') {
            return calc.columns.length >= 2;
        }

        return ['add', 'substract', 'subtract', 'multiply', 'divide'].includes(calc.operation)
            && calc.columns.length > 0;
    },

    calculateCalculatedColumnValue: function (row, calc) {
        const columns = Array.isArray(calc.columns) ? calc.columns : [];
        const valueAt = index => this.parseCalculatedColumnNumber(row[index]);

        if (calc.operation === 'formula') {
            try {
                return this.evaluateCalculatedColumnExpression(row, calc);
            } catch (e) {
                return 0;
            }
        }

        if (calc.operation === 'percentage') {
            const denominator = valueAt(columns[1]);
            return denominator === 0 ? 0 : (valueAt(columns[0]) / denominator) * 100;
        }

        if (calc.operation === 'substract' || calc.operation === 'subtract') {
            const initialValue = valueAt(columns[0]);
            return columns.slice(1).reduce((acc, index) => acc - valueAt(index), initialValue);
        }

        if (calc.operation === 'multiply') {
            return columns.reduce((acc, index) => acc * valueAt(index), 1);
        }

        if (calc.operation === 'divide') {
            return columns.slice(1).reduce((acc, index) => {
                const divisor = valueAt(index);
                return divisor === 0 ? 0 : acc / divisor;
            }, valueAt(columns[0]));
        }

        return columns.reduce((acc, index) => acc + valueAt(index), 0);
    },

    getCalculatedColumnTableDefinition: function (calc, calcIndex) {
        return {
            title: OCA.Analytics.Visualization.escapeHtml(calc.title),
            className: 'dt-right',
            calculationId: calcIndex,
            analyticsReference: 'calculation:' + calcIndex,
            analyticsLabel: calc.title || t('analytics', 'Calculated column'),
            render: function (data, type, row, meta) {
                if (data === null || data === undefined || data === '') {
                    return '';
                }
                const value = OCA.Analytics.Visualization.parseCalculatedColumnNumber(data);
                const formattedValue = value.toLocaleString() + (calc.operation === 'percentage' ? ' %' : '');
                return OCA.Analytics.Visualization.escapeHtml(formattedValue);
            }
        };
    },

    parseTableCellLink: function (value) {
        if (value === null || value === undefined) {
            return null;
        }

        const text = OCA.Analytics.Visualization.unescapeHtml(value).trim();
        if (text === '') {
            return null;
        }

        const titledLink = text.match(/^(.+?)\s+\((https?:\/\/[^\s)]+)\)$/i);
        if (titledLink) {
            return {
                title: titledLink[1].trim(),
                url: titledLink[2],
            };
        }

        const plainLink = text.match(/^(https?:\/\/\S+)$/i);
        if (plainLink) {
            return {
                title: plainLink[1],
                url: plainLink[1],
            };
        }

        return null;
    },

    renderTableCellContent: function (data, type) {
        if (type !== 'display') {
            return data;
        }

        const link = OCA.Analytics.Visualization.parseTableCellLink(data);
        if (!link) {
            return data;
        }

        return '<a class="analytics-table-link" href="' + OCA.Analytics.Visualization.escapeHtml(link.url) + '" target="_blank" rel="noopener noreferrer">'
            + OCA.Analytics.Visualization.escapeHtml(link.title)
            + '</a>';
    },

    formatTableLocaleDateValue: function (value) {
        const text = String(value ?? '');
        const match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
        if (!match) {
            return text;
        }

        const [, year, month, day, hour, minute, second] = match;
        const date = new Date(
            Number(year),
            Number(month) - 1,
            Number(day),
            Number(hour || 0),
            Number(minute || 0),
            Number(second || 0)
        );
        if (date.getFullYear() !== Number(year)
            || date.getMonth() !== Number(month) - 1
            || date.getDate() !== Number(day)
            || date.getHours() !== Number(hour || 0)
            || date.getMinutes() !== Number(minute || 0)
            || date.getSeconds() !== Number(second || 0)
        ) {
            return text;
        }

        const options = {year: 'numeric', month: '2-digit', day: '2-digit'};
        if (hour !== undefined) {
            options.hour = '2-digit';
            options.minute = '2-digit';
            if (second !== undefined) {
                options.second = '2-digit';
            }
            return date.toLocaleString(undefined, options);
        }
        return date.toLocaleDateString(undefined, options);
    },

    applyTableCellRenderer: function (columns, localizeDates = false) {
        columns.forEach(column => {
            if (column.render) {
                return;
            }

            column.render = localizeDates
                ? (data, type) => OCA.Analytics.Visualization.renderTableCellContent(
                    type === 'display' ? OCA.Analytics.Visualization.formatTableLocaleDateValue(data) : data,
                    type
                )
                : OCA.Analytics.Visualization.renderTableCellContent;
        });
    },

    // *************
    // *** table ***
    // *************

    /**
     * Build and initialize a DataTable instance on the provided DOM element.
     *
     * @param {HTMLElement} domTarget - Target table element
     * @param {Object} jsondata - Data and configuration from the backend
     * @param {boolean} [ordering=true] - Enable column ordering
     * @param {string|number} uniqueId - Unique identifier of the table
     */
    buildDataTable: function (domTarget, jsondata, ordering = true, uniqueId, renderOptions = {}) {
        const preview = renderOptions.preview === true;
        const referencePreview = renderOptions.referencePreview === true;

        if (!uniqueId) {
            uniqueId = jsondata.options.id;
        } else {
            uniqueId = parseInt(uniqueId.replace(/[^0-9]+/g, ''), 10);
        }

        if (!preview && OCA.Analytics.tableObject?.[uniqueId]) {
            OCA.Analytics.tableObject[uniqueId].destroy();
            domTarget.innerHTML = '';
            OCA.Analytics.tableObject[uniqueId] = [];
        }

        if (!preview && !referencePreview) this.showElement('tableContainer');

        // get current table state
        let tableOptions = {...(jsondata.options.tableoptions || {})};
        tableOptions._analyticsColumnRefs = jsondata.columnRefs || [];
        if (jsondata.columnRefs?.length && tableOptions.layout) {
            tableOptions.layout = OCA.Analytics.Flexible.resolveLayout(jsondata, tableOptions.layout);
        }
        let defaultOrder = [];
        let defaultLength = 10;
        const previewLength = 7;
        let defaultColReorder = true;
        let data, columns;
        let language = {
            // TRANSLATORS: Noun: label for the table search field.
            search: t('analytics', 'Search'),
            // TRANSLATORS: _MENU_ is replaced with a page-size selector, e.g. 10. Preserve this token.
            lengthMenu: t('analytics', 'Show _MENU_ entries'),
            // TRANSLATORS: _START_, _END_, and _TOTAL_ are row numbers, e.g. 1, 10, and 200. Preserve these tokens.
            info: t('analytics', 'Showing _START_ to _END_ of _TOTAL_ entries'),
            infoEmpty: t('analytics', 'Showing 0 to 0 of 0 entries'),
            paginate: {
                first: '<<',
                previous: '<',
                next: '>',
                last: '>>'
            },
        };

        const timeAggregationDisplayConfig = this.getTimeAggregationTableDisplayConfig(
            jsondata.options?.filteroptions,
            jsondata.options?.chartoptions,
            jsondata
        );

        ({data, columns} = this.convertDataToDataTableFormat(
            jsondata.data,
            tableOptions,
            jsondata.header,
            timeAggregationDisplayConfig,
            jsondata.columnRefs || []
        ));
        ({data, columns} = this.dataTableCalculatedColumns(data, columns, tableOptions));
        this.applyTableColumnFormats(columns, tableOptions);

        const safeColReorder = this.getSafeColReorder(tableOptions, columns.length, defaultColReorder);

        // check table length => show/hide navigation
        let isDataLengthGreaterThanDefault = data.length > ((tableOptions && tableOptions.length) || defaultLength);
        // Keep the editor and Panorama tables free of navigation controls.
        if (OCA.Analytics.isPanorama || preview || referencePreview) {
            isDataLengthGreaterThanDefault = false;
        }
        const referenceHasMorePages = referencePreview && data.length > defaultLength;

        const footerRow = domTarget.createTFoot().insertRow(0);
        columns.forEach(() => footerRow.appendChild(document.createElement('td')));
        const instance = new DataTable(domTarget, {
            //dom: 'lrtip',
            ordering: ordering,
            layout: {
                topStart: isDataLengthGreaterThanDefault ? 'pageLength' : null,
                topEnd: isDataLengthGreaterThanDefault ? 'search' : null,
                bottomStart: isDataLengthGreaterThanDefault ? 'info' : null,
                bottomEnd: isDataLengthGreaterThanDefault || referenceHasMorePages ? 'paging' : null,
            },
            colReorder: preview || referencePreview ? {...(typeof safeColReorder === 'object' ? safeColReorder : {}), enable: false} : safeColReorder,
            order: tableOptions.order || defaultOrder,
            // Reference previews use ten-row pages with paging below the table;
            // the editor preview remains a fixed excerpt. Totals use all data.
            pageLength: preview ? previewLength : referencePreview ? defaultLength : tableOptions.length || defaultLength,
            pagingType: 'simple_numbers',
            //scrollX: true,
            autoWidth: false,
            data: data,
            columns: columns,
            language: language,
            rowCallback: function (row, data, index, displayIndex, dataIndex) {
                // Pivot rows combine multiple source records. Other rows retain their original data index.
                const sourceRow = tableOptions.layout?.columns?.length ? null : jsondata.data[dataIndex];
                OCA.Analytics.Visualization.dataTableRowCallback(row, data, index, jsondata.thresholds || [], tableOptions, sourceRow);
            },
            footerCallback: function () {
                OCA.Analytics.Visualization.dataTablefooterCallback(this.api(), tableOptions);
            }
        });

        domTarget.classList.toggle('analyticsTableDense', tableOptions.density === 'compact');
        domTarget.classList.toggle('stripe', tableOptions.striped !== false);
        domTarget.classList.add('hover');
        // A three-column legacy table can reorder its display columns without changing source rows.
        const layout = tableOptions.layout;
        const simpleLayout = !layout || Object.keys(layout).length === 0
            || (!layout.columns?.length && !layout.measures?.length
                && Array.isArray(layout.rows) && layout.rows.length === 3
                && layout.rows.every((index, position, rows) => Number.isInteger(index)
                    && index >= 0 && index < 3 && rows.indexOf(index) === position));
        const canPrefillMaintenance = !preview && !referencePreview && !OCA.Analytics.isPanorama
            && jsondata.header?.length === 3
            && (!jsondata.sourceColumns || jsondata.sourceColumns.map(column => column.ref).join(',') === 'dimension1,dimension2,value')
            && !jsondata.columnRefs?.length && simpleLayout
            && !jsondata.options?.filteroptions?.transformations
            && !jsondata.options?.filteroptions?.timeAggregation;
        if (canPrefillMaintenance) {
            domTarget.querySelector('tbody')?.addEventListener('click', event => {
                if (event.target.closest('a, button, input, select')) return;
                const rowElement = event.target.closest('tr');
                if (!rowElement || !domTarget.contains(rowElement)) return;
                const sourceRow = jsondata.data[instance.row(rowElement).index()];
                // Date-time strings may have been shifted to the viewer's timezone during rendering.
                if (sourceRow?.slice(0, 2).some(value => typeof value === 'string'
                    && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/.test(value))) return;
                OCA.Analytics.Sidebar.Data.prefillLegacyRecord(sourceRow);
            });
        }
        if (tableOptions.showHeader === false || (tableOptions.showHeader === undefined && tableOptions.compactDisplay)) {
            const thead = domTarget.querySelector('thead');
            if (thead) {
                thead.classList.add('hidden'); // Add 'hidden' class to <thead>
            }
        }

        if (!preview) OCA.Analytics.tableObject[uniqueId] = instance;
        if (!preview && !referencePreview && !OCA.Analytics.isPanorama) {
            // reset initialization flag for this table
            OCA.Analytics.Visualization.dataTableInitialized[uniqueId] = false;

            // Listener for when the pagination length is changed, table sorted, columns re-ordered
            OCA.Analytics.tableObject[uniqueId].on('length.dt', () => {
                OCA.Analytics.Visualization.handleDataTableChanged();
            });
            OCA.Analytics.tableObject[uniqueId].on('order.dt', () => {
                OCA.Analytics.Visualization.handleDataTableChanged();
            });
            OCA.Analytics.tableObject[uniqueId].on('column-reorder', () => {
                OCA.Analytics.Visualization.handleDataTableChanged();
            });

            // mark the table as initialized after DataTables setup finished
            OCA.Analytics.tableObject[uniqueId].on('init.dt', () => {
                OCA.Analytics.Visualization.dataTableInitialized[uniqueId] = true;
            });
        }
        return instance;
    },

    getTableColumnFormat: function (tableOptions, reference) {
        return Array.isArray(tableOptions?.columnFormats)
            ? tableOptions.columnFormats.find(format => format?.reference === reference)
            : undefined;
    },

    formatTableColumnValue: function (value, format, percentageCalculation = false) {
        if (value === null || value === undefined || value === '') return '';
        const text = String(value);
        if ((!format.format || format.format === 'auto') && /^0\d/.test(text)) return text;
        const numeric = typeof value === 'number' || /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text);
        if (format.format === 'text' || !numeric || !Number.isFinite(Number(value))) return text;
        const decimals = Number(format.decimals);
        const options = {};
        if (format.decimals !== '' && format.decimals !== undefined && Number.isInteger(decimals) && decimals >= 0 && decimals <= 10) {
            options.minimumFractionDigits = decimals;
            options.maximumFractionDigits = decimals;
        }
        if (format.format === 'currency') {
            options.style = 'currency';
            options.currency = /^[A-Z]{3}$/.test(format.currency || '') ? format.currency : 'EUR';
        } else if (format.format === 'percent') {
            options.style = 'percent';
        }
        const number = Number(value) / (format.format === 'percent' && percentageCalculation ? 100 : 1);
        return new Intl.NumberFormat(document.documentElement.lang || undefined, options).format(number)
            + (percentageCalculation && format.format !== 'percent' ? ' %' : '');
    },

    applyTableColumnFormats: function (columns, tableOptions) {
        columns.forEach(column => {
            const format = this.getTableColumnFormat(tableOptions, column.analyticsReference);
            if (!format) return;
            if (typeof format.title === 'string' && format.title.trim()) column.title = this.escapeHtml(format.title);
            const alignment = ['left', 'center', 'right'].includes(format.align) ? format.align : null;
            if (alignment) column.className = (column.className || '').replace(/\bdt-(?:left|center|right)\b/g, '') + ' dt-' + alignment;
            if (format.wrap === true) column.className = (column.className || '') + ' analyticsTableWrap';
            if (Number(format.width) >= 40 && Number(format.width) <= 1000) column.width = Number(format.width) + 'px';
            if (format.format === 'text') column.type = 'string';
            const calculation = (tableOptions._analyticsRenderedCalculatedColumns || [])[column.calculationId];
            column.analyticsFormat = format;
            column.render = (data, type) => {
                if (type === 'sort' || type === 'type') {
                    return format.format === 'text' ? String(data ?? '') : data;
                }
                const automaticDimension = (!format.format || format.format === 'auto')
                    && (column.analyticsSourceIndex === 0 || (column.analyticsSourceIndex === 1 && /^\d{4}$/.test(String(data)) && Number(data) > 1950 && Number(data) < 2050));
                let formatted = automaticDimension ? String(data ?? '')
                    : this.formatTableColumnValue(data, format, calculation?.operation === 'percentage');
                if (type !== 'display') return formatted;
                if (tableOptions.formatLocales === undefined && format.format !== 'text') {
                    formatted = this.formatTableLocaleDateValue(formatted);
                }
                const escaped = this.escapeHtml(formatted);
                return this.renderTableCellContent(escaped, type);
            };
        });
    },

    /**
     * Convert raw backend data into the structure expected by DataTables.
     *
     * @param {Array} originalData - Raw matrix style data rows
     * @param {Object} tableOptions - DataTable related options
     * @param {Array} header - Original header row
     * @param {Object|null} timeAggregationDisplayConfig - Optional table-only formatting config for aggregated time labels
     * @returns {{data: Array, columns: Array}}
     */
    convertDataToDataTableFormat: function (originalData, tableOptions, header, timeAggregationDisplayConfig = null, columnRefs = []) {
        const rawSource = index => !!this.getTableColumnFormat(tableOptions,
            this.getTableColumnReference('source', index, header[index], null, columnRefs[index]));
        const rawValue = value => typeof value === 'string' && !/^0\d/.test(value) && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
            && Number.isFinite(Number(value)) ? Number(value) : value;
        let layoutConfig = tableOptions.layout !== undefined ? tableOptions.layout : false;
        let uniqueHeaders = new Set();
        let transformedData = {};
        let columns = [];
        let data = '';

        if (layoutConfig && Object.keys(layoutConfig).length > 0) {
            const rows = Array.isArray(layoutConfig.rows) ? layoutConfig.rows : [];
            const pivotColumns = Array.isArray(layoutConfig.columns) ? layoutConfig.columns : [];
            const measures = Array.isArray(layoutConfig.measures) ? layoutConfig.measures : [];
            const isNonPivoted = pivotColumns.length === 0 && measures.length === 0;
            const isPivoted = rows.length > 0 && pivotColumns.length > 0 && measures.length > 0;
            if (!isNonPivoted && !isPivoted) {
                console.warn('Invalid table layout; falling back to the source column order.');
                layoutConfig = false;
            }
        }

        if (!layoutConfig || Object.keys(layoutConfig).length === 0) {
            // No special layout is defined: display all data in rows

            // create the columns. default alignment is left
            columns = header.map((header, index) => ({
                title: OCA.Analytics.Visualization.escapeHtml(header),
                className: '',
                analyticsReference: this.getTableColumnReference('source', index, header, null, columnRefs[index]),
                analyticsLabel: String(header),
                analyticsSourceIndex: index,
            }));
            if (timeAggregationDisplayConfig) {
                this.applyTimeAggregationDisplayRenderer(columns, timeAggregationDisplayConfig.dimension, timeAggregationDisplayConfig);
            }
            this.applyTableCellRenderer(columns, tableOptions.formatLocales === undefined);
            data = originalData.map(row =>
                row.map((value, index) => {
                    if (rawSource(index)) {
                        const format = this.getTableColumnFormat(tableOptions, columns[index].analyticsReference);
                        return format.format === 'text' ? value : rawValue(value);
                    }
                    if (timeAggregationDisplayConfig && index === timeAggregationDisplayConfig.dimension) {
                        return value;
                    }
                    if (!isNaN(parseFloat(value)) && index !== 0 && tableOptions.formatLocales === undefined) {
                        // Any number gets aligned to the right and formated with locales
                        if (parseInt(value) > 1950 && parseInt(value) < 2050 && index < 2) {
                            // ToDo
                            // do not format 4 digit year numbers in the first 2 columns. dirty hack until proper column formating is there
                        } else {
                            columns[index].className = 'dt-right';
                            return OCA.Analytics.Visualization.escapeHtml(parseFloat(value).toLocaleString());
                        }
                    } else if (index === row.length - 1 && !isNaN(parseFloat(value))) {
                        columns[index].className = 'dt-right';
                        return OCA.Analytics.Visualization.escapeHtml(parseFloat(value).toLocaleString());
                    }
                    return OCA.Analytics.Visualization.escapeHtml(value);
                })
            );
        } else if (layoutConfig.rows && !layoutConfig.columns.length && !layoutConfig.measures.length) {
            // If only the row array is filled, it means that all data is in the rows, but just the sequence was changed

            // Use titles from the headers array based on the reordered sequence (indices)
            columns = layoutConfig.rows.map((index, i) => ({
                title: OCA.Analytics.Visualization.escapeHtml(header[index]),
                className: i > 0 && (!timeAggregationDisplayConfig || index !== timeAggregationDisplayConfig.dimension) ? 'dt-right' : '',
                analyticsReference: this.getTableColumnReference('source', index, header[index], null, columnRefs[index]),
                analyticsLabel: String(header[index]),
                analyticsSourceIndex: index,
            }));
            if (timeAggregationDisplayConfig) {
                const displayIndex = layoutConfig.rows.indexOf(timeAggregationDisplayConfig.dimension);
                if (displayIndex !== -1) {
                    this.applyTimeAggregationDisplayRenderer(columns, displayIndex, timeAggregationDisplayConfig);
                }
            }
            this.applyTableCellRenderer(columns, tableOptions.formatLocales === undefined);

            const rowsLength = layoutConfig.rows.length; // Cache length to avoid repeated property access

            // Reorder the data according to the new column sequence
            data = originalData.map(row =>
                layoutConfig.rows.map((index, i) =>
                    rawSource(index)
                        ? (this.getTableColumnFormat(tableOptions, columns[i].analyticsReference).format === 'text' ? row[index] : rawValue(row[index]))
                        : (timeAggregationDisplayConfig && index === timeAggregationDisplayConfig.dimension)
                            ? row[index]
                        : (i === rowsLength - 1 && !isNaN(parseFloat(row[index]))
                            ? OCA.Analytics.Visualization.escapeHtml(parseFloat(row[index]).toLocaleString())
                            : OCA.Analytics.Visualization.escapeHtml(row[index]))
                )
            );
        } else {
            // Case for pivot like rearrangement of the table

            // 1. Extract unique headers and initialize transformedData
            originalData.forEach(row => {
                let columnHeader = row[layoutConfig.columns[0]];
                if (timeAggregationDisplayConfig && layoutConfig.columns[0] === timeAggregationDisplayConfig.dimension) {
                    columnHeader = this.formatTimeAggregationDisplayValue(columnHeader, timeAggregationDisplayConfig);
                }
                uniqueHeaders.add(columnHeader);
                let rowHeader = row[layoutConfig.rows[0]];
                if (timeAggregationDisplayConfig && layoutConfig.rows[0] === timeAggregationDisplayConfig.dimension) {
                    rowHeader = this.formatTimeAggregationDisplayValue(rowHeader, timeAggregationDisplayConfig);
                }
                transformedData[rowHeader] = {};
            });

            // Sort the headers for consistent ordering
            uniqueHeaders = Array.from(uniqueHeaders).sort();

            // 2. Transform the data
            originalData.forEach(row => {
                let rowHeader = row[layoutConfig.rows[0]];
                let columnHeader = row[layoutConfig.columns[0]];
                if (timeAggregationDisplayConfig && layoutConfig.rows[0] === timeAggregationDisplayConfig.dimension) {
                    rowHeader = this.formatTimeAggregationDisplayValue(rowHeader, timeAggregationDisplayConfig);
                }
                if (timeAggregationDisplayConfig && layoutConfig.columns[0] === timeAggregationDisplayConfig.dimension) {
                    columnHeader = this.formatTimeAggregationDisplayValue(columnHeader, timeAggregationDisplayConfig);
                }
                const dataValue = row[layoutConfig.measures[0]];
                transformedData[rowHeader][columnHeader] = dataValue;
            });

            // 3. Generate the columns array which contains the column header and formatting (e.g. numbers)
            const rowSourceIndex = layoutConfig.rows[0];
            const columnSourceIndex = layoutConfig.columns[0];
            columns = [{
                title: OCA.Analytics.Visualization.escapeHtml(header[rowSourceIndex]),
                className: '',
                analyticsReference: this.getTableColumnReference('source', rowSourceIndex, header[rowSourceIndex], null, columnRefs[rowSourceIndex]),
                analyticsLabel: String(header[rowSourceIndex]),
                analyticsSourceIndex: rowSourceIndex,
            }];
            uniqueHeaders.forEach(pivotHeader => {
                columns.push({
                    title: OCA.Analytics.Visualization.escapeHtml(pivotHeader),
                    className: 'dt-right',
                    analyticsReference: this.getTableColumnReference(
                        'pivot',
                        columnSourceIndex,
                        header[columnSourceIndex],
                        pivotHeader,
                        columnRefs[columnSourceIndex]
                    ),
                    analyticsLabel: String(pivotHeader),
                    render: function (data, type, row, meta) {
                        if (data === null || isNaN(parseFloat(data))) {
                            return '';
                        } else {
                            return OCA.Analytics.Visualization.escapeHtml(parseFloat(data).toLocaleString());
                        }
                    }
                });
            });

            // Convert transformed data to array format
            data = Object.entries(transformedData).map(([key, values]) => {
                return [
                    rawSource(rowSourceIndex) ? key : OCA.Analytics.Visualization.escapeHtml(key),
                    ...uniqueHeaders.map((header, index) => this.getTableColumnFormat(tableOptions, columns[index + 1].analyticsReference)
                        ? rawValue(values[header] ?? '')
                        : OCA.Analytics.Visualization.escapeHtml(values[header] ?? '')),
                ];
            });
            this.applyTableCellRenderer(columns, tableOptions.formatLocales === undefined);
        }
        return {data, columns};
    },

    resolveCalculatedColumn: function (calc, columns) {
        const resolved = {...calc};
        if (!Array.isArray(calc.references) || calc.references.length === 0) {
            resolved._analyticsAvailable = true;
            return resolved;
        }

        resolved.columns = calc.references.map(reference =>
            columns.findIndex(column => column.analyticsReference === reference)
        );
        resolved._analyticsAvailable = resolved.columns.every(index => index >= 0);
        if (calc.operation === 'formula') {
            resolved.expression = String(calc.expression || '').replace(/\bref(\d+)\b/gi, function (match, number) {
                const referenceIndex = parseInt(number, 10) - 1;
                const columnIndex = resolved.columns[referenceIndex];
                return columnIndex >= 0 ? 'column' + (columnIndex + 1) : 'column0';
            });
        }
        return resolved;
    },

    dataTableCalculatedColumns: function (data, columns, tableOptions) {
        let calculatedData = Array.isArray(data) ? data.map(row => [...row]) : [];
        const calculatedColumns = Array.isArray(columns) ? [...columns] : [];
        let normalizedCalculations = this.getCalculatedColumns(tableOptions).map(calc => {
            if (Array.isArray(calc.references) && calc.references.length > 0) {
                return calc;
            }

            const referencedIndexes = calc.operation === 'formula'
                ? this.getCalculatedColumnExpressionColumnIndexes(calc.expression)
                : calc.columns;
            const references = referencedIndexes.map(index => calculatedColumns[index]?.analyticsReference);
            if (references.some(reference => reference === undefined)) {
                return calc;
            }

            const upgraded = {...calc, version: 2, references};
            if (calc.operation === 'formula') {
                upgraded.expression = String(calc.expression || '').replace(/\b(?:column|col)(\d+)\b/gi, function (match, number) {
                    const sourceIndex = parseInt(number, 10) - 1;
                    const referenceIndex = referencedIndexes.indexOf(sourceIndex);
                    return referenceIndex >= 0 ? 'ref' + (referenceIndex + 1) : match;
                });
            }
            return upgraded;
        });
        if (normalizedCalculations.length > 0
            && normalizedCalculations.every(calc => calc.version === 2 && calc.references.length > 0)
        ) {
            tableOptions.calculatedColumns = normalizedCalculations.map(calc => {
                const serialized = {
                    version: 2,
                    operation: calc.operation,
                    references: calc.references,
                    title: calc.title,
                };
                if (calc.operation === 'formula') {
                    serialized.expression = calc.expression;
                }
                return JSON.stringify(serialized);
            }).join(',');
            delete tableOptions._analyticsCalculatedColumnsRaw;
            delete tableOptions._analyticsCalculatedColumnsParsed;
        }

        const calculations = normalizedCalculations.map((calc, calcIndex) => ({
            ...this.resolveCalculatedColumn(calc, calculatedColumns),
            _analyticsCalculationIndex: calcIndex,
        }));

        calculations.forEach(calc => {
            const available = calc._analyticsAvailable !== false && this.isCalculatedColumnRenderable(calc);
            calculatedData = calculatedData.map(row => [
                ...row,
                available ? this.calculateCalculatedColumnValue(row, calc) : '',
            ]);
            calculatedColumns.push(this.getCalculatedColumnTableDefinition(calc, calc._analyticsCalculationIndex));
        });
        tableOptions._analyticsRenderedCalculatedColumns = calculations;
        return {data: calculatedData, columns: calculatedColumns};
    },

    getTableCalculatedColumnSources: function (data, header, tableOptions, columnRefs = []) {
        const runtimeOptions = {...(tableOptions || {})};
        if (columnRefs.length && runtimeOptions.layout) {
            runtimeOptions.layout = OCA.Analytics.Flexible.resolveLayout({columnRefs}, runtimeOptions.layout);
        }
        const result = this.convertDataToDataTableFormat(data || [], runtimeOptions, header || [], null, columnRefs);
        return result.columns.map((column, index) => ({
            reference: column.analyticsReference,
            label: column.analyticsLabel || OCA.Analytics.Visualization.unescapeHtml(column.title || ''),
            index: index,
        }));
    },

    // Calculated columns only exist in the browser-rendered table. Keep their
    // threshold dimensions distinct from source-data column indexes.
    thresholdCalculatedColumnOffset: 10000,

    getThresholdColumnLabel: function (dimension, stableReference = null) {
        const dimensionIndex = parseInt(dimension, 10);
        if (dimensionIndex >= this.thresholdCalculatedColumnOffset) {
            const calculationIndex = dimensionIndex - this.thresholdCalculatedColumnOffset;
            const calculation = this.getCalculatedColumns(
                OCA.Analytics.currentReportData.options.tableoptions || {}
            )[calculationIndex];
            return calculation?.title || t('analytics', 'Calculated column');
        }
        if (stableReference) {
            const stableIndex = OCA.Analytics.Flexible.indexForReference(
                OCA.Analytics.currentReportData,
                stableReference
            );
            return OCA.Analytics.currentReportData.header[stableIndex] || stableReference;
        }
        return OCA.Analytics.currentReportData.header[dimensionIndex];
    },

    getSafeColReorder: function (tableOptions, columnCount, fallback = true) {
        const order = tableOptions?.colReorder?.order;
        const valid = Array.isArray(order)
            && order.length === columnCount
            && new Set(order).size === columnCount
            && order.every(index => Number.isInteger(index) && index >= 0 && index < columnCount);
        return valid ? {order: [...order]} : fallback;
    },

    /**
     * Callback invoked for each table row to apply threshold coloring.
     *
     * @param {HTMLElement} row - Current table row
     * @param {Array} data - Row data
     * @param {number} index - Row index
     * @param {Array} thresholds - Defined threshold rules
     * @param {Object} tableOptions - Current table options
     * @param {Array|null} sourceRow - Unformatted source values for a non-pivoted row
     */
    dataTableRowCallback: function (row, data, index, thresholds, tableOptions, sourceRow) {

        thresholds = thresholds.filter(p => p.option !== 'new');

        for (let threshold of thresholds) {
            const stableReference = threshold.source_column_ref || threshold.sourceColumnRef;
            const storedDimension = parseInt(threshold['dimension'] ?? threshold['dimension2']);
            const sourceDimIndex = storedDimension >= OCA.Analytics.Visualization.thresholdCalculatedColumnOffset
                ? storedDimension
                : stableReference
                    ? (tableOptions._analyticsColumnRefs || []).indexOf(stableReference)
                    : storedDimension;
            if (Number.isNaN(sourceDimIndex) || sourceDimIndex < 0) {
                continue;
            }

            let displayDimIndex;
            if (sourceDimIndex >= OCA.Analytics.Visualization.thresholdCalculatedColumnOffset) {
                const calculationIndex = sourceDimIndex - OCA.Analytics.Visualization.thresholdCalculatedColumnOffset;
                const calculations = tableOptions._analyticsRenderedCalculatedColumns || [];
                displayDimIndex = calculationIndex >= 0 && calculationIndex < calculations.length
                    ? data.length - calculations.length + calculationIndex
                    : -1;
            } else {
                displayDimIndex = OCA.Analytics.Visualization.resolveThresholdDisplayColumnIndex(sourceDimIndex, tableOptions);
            }
            if (displayDimIndex === -1) {
                continue;
            }

            const cellValue = sourceRow?.[sourceDimIndex] ?? data[displayDimIndex];
            if (OCA.Analytics.Visualization.matchesThreshold(threshold, cellValue)) {
                const severity = parseInt(threshold.severity);
                let color;

                if (threshold['coloring'] === 'row') {
                    if (severity === 2) { // red
                        color = OCA.Analytics.Visualization.thresholdColorAreaRed;
                    } else if (severity === 3) { // orange
                        color = OCA.Analytics.Visualization.thresholdColorAreaOrange;
                    } else if (severity === 4) { // green
                        color = OCA.Analytics.Visualization.thresholdColorAreaGreen;
                    }
                    row.style.backgroundColor = color;
                } else {
                    if (severity === 2) { // red
                        color = OCA.Analytics.Visualization.thresholdColorNumberRed;
                    } else if (severity === 3) { // orange
                        color = OCA.Analytics.Visualization.thresholdColorNumberOrange;
                    } else if (severity === 4) { // green
                        color = OCA.Analytics.Visualization.thresholdColorNumberGreen;
                    }
                    const cell = row.children.item(displayDimIndex);
                    if (cell) {
                        cell.style.color = color;
                    }
                }
            }
        }

        // Compact view for table with less line space and bold first column
        if (tableOptions.compactDisplay) {

            const firstCell = row.querySelector('td:first-child');
            if (firstCell) {
                //firstCell.style.fontWeight = 'bold';
            }
            const cells = row.querySelectorAll('td');
            cells.forEach(cell => {
                cell.style.padding = '0'; // Remove the padding
            });
        }
    },

    /**
     * Map a threshold dimension from report-source order to the
     * currently displayed table column index.
     *
     * @param {number} sourceDimIndex - Original report column index
     * @param {Object} tableOptions - Current table options
     * @returns {number} Display column index or -1 when not rendered
     */
    resolveThresholdDisplayColumnIndex: function (sourceDimIndex, tableOptions) {
        const layoutConfig = tableOptions?.layout;

        if (!layoutConfig || Object.keys(layoutConfig).length === 0) {
            return sourceDimIndex;
        }

        if (Array.isArray(layoutConfig.rows)
            && layoutConfig.rows.length
            && (!Array.isArray(layoutConfig.columns) || layoutConfig.columns.length === 0)
            && (!Array.isArray(layoutConfig.measures) || layoutConfig.measures.length === 0)
        ) {
            return layoutConfig.rows.indexOf(sourceDimIndex);
        }

        if (Array.isArray(layoutConfig.rows) && layoutConfig.rows.length === 1 && layoutConfig.rows[0] === sourceDimIndex) {
            return 0;
        }

        return -1;
    },

    /**
     * Calculate and render footer totals for a DataTable.
     *
     * @param {Object} api - DataTables API instance
     * @param {Object} tableOptions - Options controlling footer display
     */
    dataTablefooterCallback: function (api, tableOptions) {
        const footerRow = api.table().footer().querySelector('tr');
        const columnCount = api.columns().count();
        const definitions = api.settings()[0].columns;

        if (tableOptions.footer !== true) {
            while (footerRow.firstChild) {
                footerRow.removeChild(footerRow.firstChild);
            }
            return;
        }

        const isNumericColumn = values => values.some(value => value !== null && value !== undefined && String(value).trim() !== '')
            && values.every(value => {
                if (value === null || value === undefined || String(value).trim() === '') return true;
                if (typeof value === 'number') return Number.isFinite(value);
                const text = OCA.Analytics.Visualization.unescapeHtml(String(value)).replace(/<[^>]*>/g, '').trim();
                return /^[+-]?(?:\d[\d\s.,]*|\.\d+)\s*%?$/.test(text);
            });

        [...Array(columnCount).keys()].forEach(colIdx => {
            const column = api.column(colIdx);
            const columnData = api.column(colIdx).data().toArray();
            let total;

            // Check if this column is a percentage calculation
            const renderedCalculations = tableOptions._analyticsRenderedCalculatedColumns || [];
            const definition = definitions[colIdx];
            const calcColumn = renderedCalculations[definition.calculationId] || null;

            if (calcColumn && calcColumn.operation === "percentage") {
                const inputIndex = position => {
                    const reference = calcColumn.references?.[position];
                    return reference ? definitions.findIndex(item => item.analyticsReference === reference) : calcColumn.columns[position];
                };
                // Access the data for the numerator and denominator columns
                const numeratorData = calcColumn._analyticsAvailable === false || inputIndex(0) < 0
                    ? []
                    : api.column(inputIndex(0)).data().toArray();
                const denominatorData = calcColumn._analyticsAvailable === false || inputIndex(1) < 0
                    ? []
                    : api.column(inputIndex(1)).data().toArray();

                if (isNumericColumn(numeratorData) && isNumericColumn(denominatorData)) {
                    const numeratorSum = numeratorData.reduce((sum, value) => sum + OCA.Analytics.Visualization.parseCalculatedColumnNumber(value), 0);
                    const denominatorSum = denominatorData.reduce((sum, value) => sum + OCA.Analytics.Visualization.parseCalculatedColumnNumber(value), 0);
                    total = (denominatorSum === 0 ? 0 : (numeratorSum / denominatorSum) * 100).toFixed(2);
                }
            } else if (isNumericColumn(columnData)) {
                // Regular sum for non-percentage columns
                total = columnData.reduce((sum, curValue) => sum + OCA.Analytics.Visualization.parseCalculatedColumnNumber(curValue), 0);
            }

            let cell = column.footer();
            if (!cell) {
                cell = footerRow.appendChild(document.createElement('td'));
            }

            const alignment = definition.analyticsFormat?.align;
            cell.classList.remove('dt-left', 'dt-center', 'dt-right');
            if (['left', 'center', 'right'].includes(alignment)) {
                cell.classList.add('dt-' + alignment);
            } else if (column.index('visible') !== 0 && total !== undefined) {
                cell.classList.add('dt-right');
            }

            if (column.index('visible') === 0) {
                cell.textContent = 'Total';
            } else {
                cell.textContent = total === undefined ? '' : definition.analyticsFormat
                    ? OCA.Analytics.Visualization.formatTableColumnValue(Number(total), definition.analyticsFormat, calcColumn?.operation === 'percentage')
                    : (total !== undefined && !isNaN(total)) ? parseFloat(total).toLocaleString() + (calcColumn && calcColumn.operation === "percentage" ? " %" : "") : '';
            }
        });
    },

    /**
     * Reset table sorting, pagination and show the report menu again.
     */
    resetTableState: function () {
        if (OCA.Analytics.tableObject !== null) {
            OCA.Analytics.tableObject
                .order([])
                .page.len(10)
                .draw();
            OCA.Analytics.unsavedChanges = true;
            OCA.Analytics.Filter.toggleSaveButtonDisplay();
            document.getElementById('tableContainer_length')?.style.removeProperty('display');
            document.getElementById('tableContainer_filter')?.style.removeProperty('display');
        }
        OCA.Analytics.Report.hideReportMenu();
    },

    /**
     * Mark filters as changed so the save icon becomes visible.
     */
    handleDataTableChanged: function () {
        OCA.Analytics.unsavedChanges = true;
        OCA.Analytics.Filter.toggleSaveButtonDisplay();
    },

    /**
     * Render a KPI widget showing a single value with optional threshold color.
     *
     * @param {HTMLElement} domTarget - Container element
     * @param {Object} jsondata - Data describing the KPI
     */
    buildKpiDisplay: function (domTarget, jsondata, ordering = true, uniqueId) {
        domTarget.innerHTML = '';
        let kpi = jsondata.data[0][0];

        const sourceValue = jsondata.data[0][1];
        let rawValue = parseFloat(sourceValue);
        const reference = this.getTableColumnReference('source', 1,
            jsondata.header?.[1], null, jsondata.columnRefs?.[1]);
        const format = this.getTableColumnFormat(jsondata.options?.tableoptions, reference);
        let value;
        const isAverageTimeAggregation = jsondata.options?.filteroptions?.timeAggregation?.mode === 'average';

        if (format) {
            value = this.formatTableColumnValue(sourceValue, format);
        } else if (!Number.isFinite(rawValue)) {
            value = String(sourceValue ?? '');
        } else if (isAverageTimeAggregation) {
            value = rawValue.toLocaleString(undefined, {maximumFractionDigits: 1});
        } else if (rawValue % 1 === 0) {
            // If the number is an integer, format without decimals
            value = rawValue.toLocaleString();
        } else {
            // Otherwise, format with decimals
            value = rawValue.toLocaleString(undefined, {minimumFractionDigits: 2});
        }

        let dimension = jsondata.data[0].length - 1
        let thresholdColor = OCA.Analytics.Visualization.validateThreshold(dimension, sourceValue, jsondata.thresholds);

        // Create the KPI content dynamically
        const kpiContent = document.createElement('div');
        kpiContent.classList.add('kpiWidgetContent');

        // Create the KPI title
        const kpiTitle = document.createElement('div');
        kpiTitle.classList.add('kpiWidgetTitel');
        kpiTitle.textContent = kpi; // Set the title text

        // Create the KPI value
        const kpiValue = document.createElement('div');
        kpiValue.classList.add('kpiWidgetValue');
        if (thresholdColor) {
            const colorValue = thresholdColor.replace('color:', '').trim();
            if (colorValue) {
                kpiValue.style.color = colorValue;
            }
        }
        kpiValue.textContent = value; // Set the KPI value

        // Append the title and value to the content container
        kpiContent.appendChild(kpiTitle);
        kpiContent.appendChild(kpiValue);

        // Append the KPI content to the widget container
        domTarget.appendChild(kpiContent);
        domTarget.classList.add('kpiWidget');
    },

    // *************
    // *** chart ***
    // *************

    usesTimeAxis: function (chartType) {
        return chartType === 'datetime' || chartType === 'area';
    },

    defaultChartOptions: function ({compact = false, axes = true, legend = true, duration = 0} = {}) {
        const axis = (position, display) => ({
            type: 'linear', position, display, stacked: false,
            grid: {display: display && !compact},
            ticks: {callback: value => value.toLocaleString()},
        });
        return {
            ...(compact ? {devicePixelRatio: 2} : {}),
            maintainAspectRatio: false,
            responsive: true,
            scales: {
                primary: axis('left', axes),
                secondary: axis('right', false),
                x: {
                    type: 'category', display: axes, stacked: false, grid: {display: false},
                    time: {tooltipFormat: 'LL'}, distribution: 'linear',
                },
            },
            animation: {duration},
            interaction: {mode: 'x', intersect: false},
            plugins: {
                legend: {display: legend},
                tooltip: this.getSharedTooltipOptions(),
                datalabels: {display: false, formatter: this.formatDoughnutDataLabel},
            },
        };
    },

    /**
     * Apply Nextcloud theme colors to canvas-rendered Chart.js elements.
     *
     * CSS variables do not cascade into a canvas, so Chart.js otherwise keeps
     * its light-theme label and grid defaults in dark mode.
     *
     * @param {Object} chartOptions - Chart.js options
     * @param {HTMLCanvasElement} chartCanvas - Canvas inheriting the active theme
     * @return {Object} themed Chart.js options
     */
    applyThemeToChartOptions: function (chartOptions, chartCanvas) {
        const styles = window.getComputedStyle(chartCanvas || document.body);
        const cssColor = function (name, fallback) {
            return styles.getPropertyValue(name).trim() || fallback;
        };
        const textColor = styles.color || cssColor('--color-main-text', '#222222');
        const axisColor = cssColor('--color-text-maxcontrast', '#6b6b6b');
        const textChannels = textColor.match(/[\d.]+/g);
        const gridColor = textChannels && textChannels.length >= 3
            ? `rgba(${textChannels[0]}, ${textChannels[1]}, ${textChannels[2]}, 0.14)`
            : 'rgba(127, 127, 127, 0.22)';

        chartOptions.color ??= textColor;
        if (chartOptions.scales) {
            Object.entries(chartOptions.scales).forEach(function ([id, scale]) {
                const horizontal = scale.axis === 'x' || id === 'x' || scale.position === 'top' || scale.position === 'bottom';
                scale.ticks ??= {};
                scale.ticks.color ??= axisColor;
                scale.title ??= {};
                scale.title.color ??= axisColor;
                scale.grid ??= {};
                scale.grid.color ??= gridColor;
                scale.border ??= {};
                scale.border.color ??= gridColor;
                if (horizontal) {
                    scale.grid.display = false;
                } else {
                    scale.border.display ??= false;
                    scale.grid.drawTicks ??= false;
                    // Calculate useful bounds before thinning labels: a small tick limit
                    // can otherwise inflate a 76K maximum to 100K instead of 80K.
                    scale.ticks.maxTicksLimit ??= 6;
                    scale.afterBuildTicks ??= axis => {
                        const limit = Math.max(2, Math.min(6, Math.floor(axis.chart.height / 60)));
                        const last = axis.ticks.length - 1;
                        if (last < limit) return;
                        const stride = Math.ceil(last / (limit - 1));
                        axis.ticks = axis.ticks.filter((tick, index) => index % stride === 0 || index === last);
                    };
                }
            });
        }

        chartOptions.elements ??= {};
        chartOptions.elements.bar ??= {};
        chartOptions.elements.bar.borderRadius ??= context => {
            const meta = context.chart.getDatasetMeta(context.datasetIndex);
            const stacked = meta.vScale?.options.stacked;
            return stacked === true || stacked === 'single'
                || (stacked === undefined && context.dataset.stack !== undefined) ? 0 : 4;
        };

        chartOptions.plugins ??= {};
        chartOptions.plugins.legend ??= {};
        chartOptions.plugins.legend.labels ??= {};
        chartOptions.plugins.legend.labels.color ??= textColor;

        return chartOptions;
    },

    /**
     * Create a Chart.js chart based on backend data and user options.
     *
     * @param {CanvasRenderingContext2D} ctx - Context of the canvas
     * @param {Object} jsondata - Chart data and configuration
     * @param {Object} chartOptions - Default chart options
     * @param {Function} [onLegendChange] - Only an editable report tracks changes for saving.
     * @return {Chart} Chart owned by the caller
     */
    buildChart: function (ctx, jsondata, chartOptions, onLegendChange) {
        const defaultLegendClickHandler = Chart.defaults.plugins.legend.onClick;
        const pieDoughnutLegendClickHandler = Chart.controllers.doughnut.overrides.plugins.legend.onClick;
        const newLegendClickHandler = (e, legendItem, legend) => {
            const chart = legend.chart;
            const doughnut = chart.config.type === 'doughnut';
            if (legendItem.analyticsDatasetIndexes) {
                this.toggleGroupedLegend(legendItem, chart);
            } else if (legendItem.datasetIndex === -1) {
                if (doughnut) {
                    chart.data.labels.forEach((_, index) => {
                        if (!chart.getDataVisibility(index)) chart.toggleDataVisibility(index);
                    });
                } else {
                    chart.data.datasets.forEach((_, index) => chart.setDatasetVisibility(index, true));
                }
                chart.update();
            } else if (doughnut) {
                pieDoughnutLegendClickHandler(e, legendItem, legend);
            } else {
                defaultLegendClickHandler(e, legendItem, legend);
            }
            onLegendChange?.();
        };

        const defaultGenerateLabels = Chart.defaults.plugins.legend.labels.generateLabels;
        const customGenerateLabels = function (chart) {
            let labels;

            // Chart.js does not generate category labels for doughnuts when only
            // a single dataset without label is present. Build them manually.
            if (chart.config.type === 'doughnut') {
                const data = chart.data;
                const dataset = data.datasets[0] || {};
                const colors = dataset.backgroundColor || [];
                labels = data.labels.map((label, index) => ({
                    text: label,
                    fillStyle: colors[index],
                    fontColor: chart.options.plugins.legend.labels.color,
                    strokeStyle: colors[index],
                    hidden: !chart.getDataVisibility(index),
                    datasetIndex: 0,
                    index: index
                }));
            } else {
                labels = OCA.Analytics.Visualization.getGroupedChartLegend(chart) || defaultGenerateLabels(chart);
            }

            const showAllNeeded = labels.length > 4 && labels.some(label => label.hidden);
            if (showAllNeeded) {
                labels.push({
                    text: t('analytics', 'Show all'),
                    fillStyle: 'transparent',
                    fontColor: chart.options.plugins.legend.labels.color,
                    strokeStyle: 'transparent',
                    hidden: false,
                    datasetIndex: -1
                });
            }
            return labels;
        };

        // store the full chart type for deriving the stacked attribute later
        // the general chart type is used for the chart from here on
        const chartTypeFull = jsondata.options.chart || 'column';
        let chartType = chartTypeFull.replace(/St100$/, '').replace(/St$/, '');
        const guiState = OCA.Analytics.ChartOptions.getGuiState(jsondata.options.chartoptions);

        if (OCA.Analytics.chartTypeMapping[chartType] === 'line') {
            Chart.Interaction.modes.analyticsNearestX = this.getNearestXItems;
            chartOptions.interaction = {mode: 'analyticsNearestX', intersect: false};
            if (chartOptions.plugins?.tooltip) {
                chartOptions.plugins.tooltip.mode = chartOptions.interaction.mode;
            }
        }

        // Keep defaults local so widgets cannot alter another chart on the page.
        chartOptions.elements ??= {};
        chartOptions.elements.line = {borderWidth: 2, tension: 0.1, fill: false, ...chartOptions.elements.line};
        chartOptions.elements.point = {radius: 0.5, ...chartOptions.elements.point};

        // convert the data array
        let [xAxisCategories, datasets] = this.convertDataToChartJsFormat(jsondata, chartType);

        let userDatasetOptions = OCA.Analytics.Flexible.seriesOptions(jsondata.options.dataoptions);
        const colors = [...this.defaultColorPalette];
        const circular = chartType === 'doughnut' || chartType === 'funnel';
        if (circular) {
            userDatasetOptions.forEach((option, index) => {
                if (option?.backgroundColor) colors[index] = option.backgroundColor;
            });
        }
        datasets.forEach((dataset, index) => {
            const color = colors[index % colors.length];
            dataset.backgroundColor = dataset.borderColor = circular ? colors : color;
            if (datasets.length === 1 && OCA.Analytics.chartTypeMapping[chartType] === 'line') {
                const [r, g, b] = this.getHexToRgb(color);
                dataset.backgroundColor = ({chart}) => {
                    const gradient = chart.ctx.createLinearGradient(0, 0, 0, chart.height);
                    gradient.addColorStop(0, 'rgb(' + r + ',' + g + ',' + b + ')');
                    gradient.addColorStop(1, 'rgb(' + r + ',' + g + ',' + b + ',0)');
                    return gradient;
                };
                chartOptions.elements.line.fill = true;
            }
        });

        // derive the stacked or the stacked-100 option and adjust the data and options
        let stacked = chartTypeFull.endsWith('St') || chartTypeFull.endsWith('St100');
        let stacked100 = chartTypeFull.endsWith('St100');
        if (stacked === true) {
            chartOptions.scales['primary'].stacked = chartOptions.scales['x'].stacked = true;
        }
        if (stacked100 === true) {
            datasets = this.calculateStacked100(datasets);
            chartOptions.scales['primary'].max = 100;
        }

        // overwrite some default chart options depending on the chart type
        if (this.usesTimeAxis(chartType)) {
            chartOptions.scales['x'].type = 'time';
            chartOptions.scales['x'].distribution = 'linear';
            if (chartType === 'area') {
                chartOptions.scales.primary.stacked = true;
                chartOptions.scales.x.stacked = false;
                chartOptions.elements.line.fill = true;
            }
        } else if (chartType === 'doughnut') {
            chartOptions.scales['x'].display = false;
            chartOptions.scales['primary'].display = chartOptions.scales['primary'].grid.display = false;
            chartOptions.scales['secondary'].display = chartOptions.scales['secondary'].grid.display = false;
            chartOptions.circumference = 180;
            chartOptions.rotation = -90;
            chartOptions.plugins.datalabels.display = true;
            chartOptions.plugins.datalabels.color = '#FFFFFF';
            if (onLegendChange) {
                // always show legend in report mode
                chartOptions.plugins.legend.display = true;
            }
        } else if (chartType === 'funnel') {
            chartOptions.indexAxis = 'y';
            delete chartOptions.scales;
            chartOptions.plugins.datalabels.display = true;
            chartOptions.plugins.datalabels.color = '#EEEEEE';
            chartOptions.plugins.datalabels.formatter = (value, context) => {
                const label = context.chart.data.labels[context.dataIndex];
                return `${label}\n${(value).toLocaleString()}`;
            }
        }

        // the user can add/overwrite chart options
        // the user can put the options in array-format into the report definition
        // these are merged with the standard report settings
        // e.g. the display unit for the x-axis can be overwritten '{"scales": {"x": {"time": {"unit" : "month"}}}}'
        // e.g. add a secondary y-axis '{"scales":{"secondary":{"display":true}}}'

        chartOptions = OCA.Analytics.ChartOptions.compose(
            this.applyThemeToChartOptions(chartOptions, ctx.canvas),
            jsondata.options.chartoptions,
            userDatasetOptions
        );

        // keep chart-type specific behavior deterministic after composed options were applied
        if (chartType === 'doughnut') {
            if (chartOptions.scales?.x) {
                chartOptions.scales.x.display = false;
            }
            if (chartOptions.scales?.primary) {
                chartOptions.scales.primary.display = false;
                chartOptions.scales.primary.grid.display = false;
            }
            if (chartOptions.scales?.secondary) {
                chartOptions.scales.secondary.display = false;
                chartOptions.scales.secondary.grid.display = false;
            }
            chartOptions.plugins ??= {};
            chartOptions.plugins.datalabels ??= {};
            chartOptions.plugins.datalabels.display = true;
            chartOptions.plugins.datalabels.color = '#FFFFFF';
            chartOptions.plugins.datalabels.formatter = (value, context) => {
                return OCA.Analytics.Visualization.formatDoughnutDataLabel(
                    value,
                    context,
                    guiState.doughnutLabelStyle
                );
            };
        } else if (chartType === 'funnel') {
            delete chartOptions.scales;
        }

        // the user can modify dataset/series settings
        // these are merged with the data array coming from the backend
        // e.g. assign one series to the secondary y-axis: '[{"yAxisID":"B"},{},{"yAxisID":"B"},{}]'
        // for doughnuts, no overwrites are allowed. Colors were taken care of before already
        if (userDatasetOptions.length && chartType !== 'doughnut') {
            if (Array.isArray(userDatasetOptions) && userDatasetOptions.length > datasets.length) {
                userDatasetOptions = userDatasetOptions.slice(0, datasets.length);
            }
            datasets = cloner.deep.merge({}, datasets);
            datasets = cloner.deep.merge(datasets, userDatasetOptions);
            datasets = Object.values(datasets);
        }

        if (chartType !== 'doughnut' && chartType !== 'funnel') {
            datasets = this.addSavedAggregationFunctions(
                datasets,
                guiState.aggregationFunctions
            );
        }

        chartOptions.plugins ??= {};
        chartOptions.plugins.legend ??= {};
        chartOptions.plugins.legend.position = 'bottom';
        chartOptions.plugins.legend.onClick = newLegendClickHandler;
        chartOptions.plugins.legend.labels ??= {};
        chartOptions.plugins.legend.labels.generateLabels = customGenerateLabels;
        chartOptions.plugins.legend.labels.usePointStyle = true;
        chartOptions.plugins.legend.labels.pointStyle = 'circle';
        chartOptions.plugins.legend.labels.boxWidth = 8;
        chartOptions.plugins.legend.labels.boxHeight = 8;

        // Add threshold annotations for supported chart types
        if (chartType !== 'doughnut' && chartType !== 'funnel') {
            chartOptions.plugins.annotation = this.buildThresholdAnnotations(jsondata.thresholds, chartType);
        }

        const chart = new Chart(ctx, {
            plugins: [ChartDataLabels, {
                id: 'analyticsChartData',
                afterUpdate: chart => OCA.Analytics.Report?.updateChartDataAlternative?.(chart, jsondata),
            }],
            type: OCA.Analytics.chartTypeMapping[chartType],
            data: {
                labels: xAxisCategories,
                datasets: datasets
            },
            options: chartOptions,
        });

        if (chartType === 'doughnut' && Array.isArray(userDatasetOptions)) {
            userDatasetOptions.forEach((option, index) => {
                if (option?.hidden === true && chart.getDataVisibility(index)) {
                    chart.toggleDataVisibility(index);
                }
            });
            chart.update();
        }
        return chart;
    },

    createAggregationDataset: function (dataset, mode, sourceIndex, hidden = false) {
        let lastValue = 0;
        const data = dataset.data.map((currentValue) => {
            const value = typeof currentValue === 'number' ? currentValue : parseFloat(currentValue.y);
            if (isNaN(value)) {
                return currentValue;
            }
            const aggregatedValue = mode === 'aggregate' ? value + lastValue : value - lastValue;
            lastValue = mode === 'aggregate' ? aggregatedValue : value;
            return typeof currentValue === 'number'
                ? aggregatedValue
                : {...currentValue, y: aggregatedValue};
        });

        return {
            label: mode === 'aggregate'
                // TRANSLATORS: Noun in a chart legend: running total series; {label} is the original series name, e.g. Revenue.
                ? t('analytics', '{label} Aggregation', {label: dataset.label})
                // TRANSLATORS: Noun in a chart legend: differences between consecutive values; {label} is the original series name, e.g. Revenue.
                : t('analytics', '{label} Disaggregation', {label: dataset.label}),
            backgroundColor: dataset.backgroundColor,
            borderColor: dataset.borderColor,
            borderDash: [5, 5],
            type: 'line',
            yAxisID: 'secondary',
            data: data,
            hidden: hidden,
            analyticsFunction: mode,
            analyticsFunctionSourceIndex: sourceIndex,
        };
    },

    addSavedAggregationFunctions: function (datasets, selections) {
        const functions = OCA.Analytics.ChartOptions._normalizeAggregationFunctions(selections);
        functions.forEach((selection) => {
            const source = datasets[selection.sourceIndex];
            if (!source) {
                return;
            }
            datasets.push(this.createAggregationDataset(
                source,
                selection.mode,
                selection.sourceIndex,
                selection.hidden === true
            ));
        });
        return datasets;
    },

    formatDoughnutDataLabel: function (value, context, labelStyle = 'percentage') {
        const numericValue = parseFloat(value);
        if (isNaN(numericValue)) {
            return '';
        }

        const dataArr = context?.chart?.data?.datasets?.[0]?.data || [];
        let sum = 0;
        dataArr.forEach(data => {
            const numericDataValue = parseFloat(data);
            if (!isNaN(numericDataValue)) {
                sum += numericDataValue;
            }
        });

        const percentageValue = sum > 0 ? (numericValue * 100 / sum) : 0;
        if (percentageValue <= 5) {
            return '';
        }

        if (labelStyle === 'absolute') {
            return numericValue.toLocaleString();
        }

        return percentageValue.toFixed(0) + '%';
    },

    /**
     * Build threshold annotations for Chart.js charts.
     *
     * @param {Array} thresholds - Threshold definitions from backend
     * @param {string} chartType - Chart type being rendered
     * @returns {Object} Annotation configuration object
     */
    buildThresholdAnnotations: function (thresholds, chartType) {
        const annotations = {};

        if (!thresholds || !Array.isArray(thresholds)) {
            return {annotations};
        }

        thresholds.forEach((threshold, index) => {
            const thresholdValue = parseFloat(OCA.Analytics.Visualization.normalizeThresholdNumber(String(threshold.value ?? threshold.target)));
            if (isNaN(thresholdValue)) return;

            const severity = parseInt(threshold.severity);
            let borderColor = '#cccccc'; // default gray

            // Use the same color scheme as existing threshold functionality
            if (severity === 2) { // red
                borderColor = OCA.Analytics.Visualization.thresholdColorNumberRed;
            } else if (severity === 3) { // orange
                borderColor = OCA.Analytics.Visualization.thresholdColorNumberOrange;
            } else if (severity === 4) { // green
                borderColor = OCA.Analytics.Visualization.thresholdColorNumberGreen;
            }

            const annotationId = `threshold_${index}`;
            annotations[annotationId] = {
                type: 'line',
                display: true,
                scaleID: 'primary', // Use primary y-axis
                value: thresholdValue,
                borderColor: borderColor,
                borderWidth: 2,
                borderDash: [5, 5], // Dashed line to distinguish from data
                label: {
                    content: threshold.option ? `${threshold.option} ${thresholdValue.toLocaleString()}` : `${thresholdValue.toLocaleString()}`,
                    enabled: true,
                    position: 'end',
                    backgroundColor: borderColor,
                    color: '#ffffff',
                    font: {
                        size: 11,
                        family: 'Arial'
                    },
                    padding: 4
                }
            };
        });

        return {annotations};
    },

    getChartDataWithCalculatedColumns: function (reportData, dataModel, includeForMapping = false) {
        const header = Array.isArray(reportData.header) ? [...reportData.header] : [];
        const data = Array.isArray(reportData.data) ? reportData.data.map(row => Array.isArray(row) ? [...row] : row) : [];
        const mapping = OCA.Analytics.ChartOptions?.getGuiState(reportData.options?.chartoptions).columnMapping;
        const calculatedColumnIsMapped = mapping && [mapping.category, ...mapping.series, ...mapping.measures]
            .some(column => Number.isInteger(column) && column >= header.length);
        if ((!includeForMapping && dataModel !== 'timeSeriesModel' && !calculatedColumnIsMapped)
            || reportData._analyticsChartCalculated
            || !reportData.options?.tableoptions?.calculatedColumns) {
            return {header, data};
        }

        const columns = header.map((label, index) => ({
            analyticsReference: this.getTableColumnReference('source', index, label, null, reportData.columnRefs?.[index]),
        }));
        const calculated = this.dataTableCalculatedColumns(data, columns, {...reportData.options.tableoptions});
        return {
            header: [...header, ...calculated.columns.slice(header.length).map(column => column.analyticsLabel)],
            data: calculated.data,
            _analyticsChartCalculated: true,
        };
    },

    getChartColumnFields: function (reportData, model, configuredMapping = undefined) {
        const guiState = OCA.Analytics.ChartOptions.getGuiState(reportData.options?.chartoptions);
        const selectedMapping = configuredMapping === undefined ? guiState.columnMapping : configuredMapping;
        if (!selectedMapping && OCA.Analytics.ChartOptions.usesPositionalColumnMapping(reportData, model)) {
            // Use the original renderer and series list, including unnamed
            // two-column series and the identity/order of existing series styles.
            return null;
        }
        const mapping = OCA.Analytics.ChartOptions.columnMapping(
            reportData,
            model,
            selectedMapping
        );
        if (!mapping) {
            return null;
        }
        const field = (columnId) => {
            const index = OCA.Analytics.ChartOptions.resolveColumnIndex(reportData, columnId);
            return index < 0 ? null : {
                id: columnId,
                index,
                label: reportData.header?.[index] || String(columnId),
            };
        };
        const category = field(mapping.category);
        const seriesDimensions = mapping.series.map(field).filter(Boolean);
        const measures = mapping.measures.map(field).filter(Boolean);
        return category && measures.length ? {category, seriesDimensions, measures} : null;
    },

    getChartSeriesLabel: function (row, fields, measure) {
        const parts = fields.seriesDimensions.map(field => row[field.index]).filter(value => value !== null && value !== undefined && value !== '');
        if (fields.measures.length > 1 || parts.length === 0) {
            parts.push(measure.label);
        }
        return parts.join(' · ');
    },

    toggleGroupedLegend: function (item, chart) {
        const visible = !item.analyticsDatasetIndexes.every(index => chart.isDatasetVisible(index));
        item.analyticsDatasetIndexes.forEach(index => chart.setDatasetVisibility(index, visible));
        chart.update();
    },

    getGroupedChartLegend: function (chart) {
        const datasets = chart.data.datasets;
        if (!datasets.length || datasets.some(dataset => !dataset.analyticsGroupLabel)) return null;
        const groups = new Map(), measures = new Map();
        datasets.forEach((dataset, index) => {
            const group = dataset.analyticsGroupKey;
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group).push(index);
            if (!measures.has(dataset.analyticsMeasureId)) measures.set(dataset.analyticsMeasureId, []);
            measures.get(dataset.analyticsMeasureId).push(index);
        });
        if (measures.size < 2) return null;
        const type = index => datasets[index].type || chart.config.type;
        if ([...groups.values()].some(indexes => new Set(indexes.map(index => datasets[index].backgroundColor)).size !== 1)
            || [...measures.values()].some(indexes => new Set(indexes.map(type)).size !== 1)
            || [...measures.values()].some(indexes => !['bar', 'line'].includes(type(indexes[0])))) return null;
        const item = (indexes, text, color, pointStyle = 'circle') => ({
            text, fillStyle: color, strokeStyle: color, pointStyle,
            fontColor: chart.options.plugins.legend.labels.color,
            lineWidth: 2, datasetIndex: indexes[0], analyticsDatasetIndexes: indexes,
            hidden: indexes.every(index => !chart.isDatasetVisible(index)),
        });
        return [
            ...[...groups.values()].map(indexes => item(indexes, datasets[indexes[0]].analyticsGroupLabel, datasets[indexes[0]].backgroundColor)),
            ...[...measures.values()].map(indexes => item(indexes,
                (type(indexes[0]) === 'line' ? t('analytics', 'Line') : t('analytics', 'Bars')) + ': ' + datasets[indexes[0]].analyticsMeasureLabel,
                '#808080', type(indexes[0]) === 'line' ? 'line' : 'circle')),
        ];
    },

    getChartSeriesItems: function (reportData, dataModel, configuredMapping = undefined) {
        const model = dataModel || OCA.Analytics.ChartOptions.getGuiState(reportData.options?.chartoptions).model;
        const chartData = this.getChartDataWithCalculatedColumns(reportData, model, !!configuredMapping);
        const fields = this.getChartColumnFields({...reportData, ...chartData}, model, configuredMapping);

        if (fields && model === 'kpiModel') {
            const labels = new Map();
            chartData.data.forEach(row => fields.measures.forEach(measure => {
                const label = this.getChartSeriesLabel(row, fields, measure);
                const key = fields.seriesDimensions.map(field => String(row[field.index] ?? '')).join('\u0000')
                    + '\u0001' + String(measure.id);
                if (!labels.has(key)) labels.set(key, {
                    label,
                    measureId: measure.id,
                    groupKey: JSON.stringify(fields.seriesDimensions.map(field => row[field.index])),
                    groupLabel: fields.seriesDimensions.map(field => row[field.index]).join(' · '),
                });
            }));
            return Array.from(labels.values());
        }

        if (fields && model === 'timeSeriesModel') {
            return fields.measures.map(measure => ({
                label: measure.label,
                index: measure.index,
                measureId: measure.id,
            }));
        }

        if (fields && model === 'accountModel') {
            return chartData.data
                .filter(row => Array.isArray(row))
                .map((row, index) => ({
                    label: row[fields.category.index] || t('analytics', 'Data series'),
                    index: index,
                }));
        }

        const labelMap = new Map();
        chartData.data.forEach((row) => {
            if (!Array.isArray(row)) {
                return;
            }
            let dataSeriesColumn;
            if (row.length >= 3) {
                [dataSeriesColumn] = row.slice(-3);
            } else if (row.length === 2) {
                dataSeriesColumn = '';
            } else {
                dataSeriesColumn = row[0] || '';
            }
            if (!labelMap.has(dataSeriesColumn)) {
                labelMap.set(dataSeriesColumn, {label: dataSeriesColumn});
            }
        });

        return Array.from(labelMap.values());
    },

    /**
     * Transform backend data into the dataset format expected by Chart.js.
     *
     * @param {Object} data - Backend data including header and options
     * @param {string} chartType - Target chart type
     * @returns {Array} [categories, datasets]
     */
    convertDataToChartJsFormat: function (data, chartType) {
        let datasets = [], xAxisCategories = [];
        const guiState = OCA.Analytics.ChartOptions.getGuiState(data.options.chartoptions);
        const dataModel = guiState.model;
        const chartData = this.getChartDataWithCalculatedColumns(data, dataModel);
        const fields = this.getChartColumnFields({...data, ...chartData}, dataModel);
        let header = chartData.header.slice(1);
        const isTopGrouping = !!data.options?.filteroptions?.topN;
        let datasetCounter = 0;

        data = chartData.data;

        // as of chartjs 4, the yAxis needs to be mapped to the primary axis per default

        if (fields && dataModel === 'kpiModel') {
            const categories = new Set();
            const series = new Map();
            data.forEach(row => {
                const category = row[fields.category.index];
                if (!categories.has(category)) {
                    categories.add(category);
                    xAxisCategories.push(category);
                }
                fields.measures.forEach(measure => {
                    const key = fields.seriesDimensions.map(field => String(row[field.index] ?? '')).join('\u0000')
                        + '\u0001' + String(measure.id);
                    if (!series.has(key)) {
                        const label = this.getChartSeriesLabel(row, fields, measure);
                        series.set(key, {
                            ...(chartType !== 'doughnut' && {label: label || undefined}),
                            analyticsGroupKey: JSON.stringify(fields.seriesDimensions.map(field => row[field.index])),
                            analyticsGroupLabel: fields.seriesDimensions.map(field => row[field.index]).join(' · '),
                            analyticsMeasureId: measure.id,
                            analyticsMeasureLabel: measure.label,
                            data: [],
                            hidden: datasetCounter >= 4 && !isTopGrouping,
                            yAxisID: 'primary',
                            pointHitRadius: 20,
                        });
                        datasetCounter++;
                    }
                    const value = parseFloat(row[measure.index]);
                    if (chartType === 'doughnut' || chartType === 'funnel') {
                        series.get(key).data.push(value);
                    } else {
                        series.get(key).data.push({x: category, y: value});
                    }
                });
            });
            datasets = Array.from(series.values());
        } else if (fields && dataModel === 'accountModel') {
            xAxisCategories = fields.measures.map(measure => measure.label);
            // Account Model: Create one dataset per row
            data.forEach(row => {
                const label = row[fields.category.index];
                const dataPoints = fields.measures.map(measure => ({
                    x: measure.label,
                    y: row[measure.index]
                }));
                datasets.push({label: label, data: dataPoints, yAxisID: 'primary'});
            });
        } else if (fields && dataModel === 'timeSeriesModel') {
            xAxisCategories = data.map(row => row[fields.category.index]);
            fields.measures.forEach(measure => {
                const dataset = {
                    label: measure.label,
                    data: [],
                    hidden: datasetCounter >= 4 && !isTopGrouping,
                    yAxisID: 'primary',
                    pointHitRadius: 20,
                };
                data.forEach(row => {
                    dataset.data.push({x: row[fields.category.index], y: parseFloat(row[measure.index])});
                });
                datasets.push(dataset);
                datasetCounter++;
            });
        } else {
            // KPI-Model: Use existing logic
            const labelMap = new Map();
            const existingCategories = new Set();
            data.forEach((row) => {
                let dataSeriesColumn, characteristicColumn, value;
                if (row.length >= 3) {
                    [dataSeriesColumn, characteristicColumn, value] = row.slice(-3);
                } else if (row.length === 2) {
                    [characteristicColumn, value] = row;
                    dataSeriesColumn = '';
                }
                if (!existingCategories.has(characteristicColumn)) {
                    existingCategories.add(characteristicColumn);
                    xAxisCategories.push(characteristicColumn);
                }
                if (!labelMap.has(dataSeriesColumn)) {
                    labelMap.set(dataSeriesColumn, {
                        ...(chartType !== 'doughnut' && {label: dataSeriesColumn || undefined}),
                        data: [],
                        hidden: datasetCounter >= 4 && !isTopGrouping,
                        yAxisID: 'primary',
                        pointHitRadius: 20,
                    });
                    datasetCounter++;
                }
                const dataset = labelMap.get(dataSeriesColumn);

                // doughnut & funnel chart do not need a x/y mapping
                if (chartType === 'doughnut' || chartType === 'funnel') {
                    dataset.data.push(parseFloat(value));
                } else {
                    dataset.data.push({x: characteristicColumn, y: parseFloat(value)});
                }
            });
            datasets = Array.from(labelMap.values());
        }
        return [xAxisCategories, datasets];
    },

    /**
     * Build a bounded preview from the already filtered report response.
     * The draft and Chart.js instance are independent of the live report.
     */
    chartMappingPreview: function (reportData, model, configuredMapping, seriesOptions = []) {
        const options = OCA.Analytics.ChartOptions;
        const mapping = options.columnMapping(reportData, model, configuredMapping);
        const positional = !configuredMapping && options.usesPositionalColumnMapping(reportData, model);
        const rows = Array.isArray(reportData.data) ? reportData.data : [];
        const categoryIndex = options.resolveColumnIndex(reportData, mapping.category);
        const seriesIndexes = (model === 'kpiModel' ? mapping.series : [])
            .map(id => options.resolveColumnIndex(reportData, id));
        const categoryLimit = 12;
        const seriesLimit = 6;
        const rowLimit = 1000;
        const categories = new Set();
        const groups = new Set();
        const sample = [];
        const measures = mapping.measures.slice(0, model === 'accountModel' ? categoryLimit : seriesLimit);
        const groupLimit = Math.max(1, Math.floor(seriesLimit / Math.max(1, measures.length)));
        const sourceSeries = new Map();
        const sampleSeries = new Map();
        const groupFor = row => seriesIndexes.map(index => String(row[index] ?? ''));
        const keyFor = (row, measure) => JSON.stringify([...groupFor(row), measure]);
        rows.forEach((row, rowIndex) => {
            if (!Array.isArray(row)) return;
            if (model === 'kpiModel') {
                mapping.measures.forEach(measure => {
                    const key = keyFor(row, measure);
                    if (!sourceSeries.has(key)) sourceSeries.set(key, sourceSeries.size);
                });
            }
            const category = row[categoryIndex];
            const group = JSON.stringify(groupFor(row));
            if (model === 'accountModel') {
                if (sample.length >= seriesLimit) return;
                sampleSeries.set(rowIndex, rowIndex);
            } else {
                if (!categories.has(category) && categories.size >= categoryLimit) return;
                if (model === 'kpiModel' && !groups.has(group) && groups.size >= groupLimit) return;
                if (sample.length >= rowLimit) return;
                categories.add(category);
                groups.add(group);
                measures.forEach(measure => {
                    const key = model === 'kpiModel' ? keyFor(row, measure) : measure;
                    if (!sampleSeries.has(key)) sampleSeries.set(key, model === 'kpiModel'
                        ? sourceSeries.get(key) : mapping.measures.indexOf(measure));
                });
            }
            sample.push(row);
        });
        const chartTypeFull = reportData.options.chart || 'column';
        const chartType = chartTypeFull.replace(/St100$/, '').replace(/St$/, '');
        const sampleReport = {
            ...reportData,
            data: sample,
            options: {
                ...reportData.options,
                chartoptions: options.setGuiState(reportData.options.chartoptions, {
                    model, columnMapping: positional ? null : {...mapping, measures},
                }),
            },
        };
        let [labels, datasets] = this.convertDataToChartJsFormat(sampleReport, chartType);
        const circular = chartType === 'doughnut' || chartType === 'funnel';
        const palette = this.defaultColorPalette;
        const sourceIndexes = [...sampleSeries.values()];
        datasets = datasets.map((dataset, index) => {
            const appearance = seriesOptions[sourceIndexes[index]] || {};
            const color = appearance.backgroundColor || palette[index % palette.length];
            return {
                ...dataset,
                ...(!circular ? appearance : {}),
                // Always expose the sampled series so the mapping is visible.
                hidden: false,
                backgroundColor: circular ? [...palette] : color,
                borderColor: circular ? [...palette] : (appearance.borderColor || color),
                borderWidth: 2,
                pointRadius: appearance.pointRadius ?? 0.5,
                fill: chartType === 'area',
            };
        });
        const stacked = chartTypeFull.endsWith('St') || chartTypeFull.endsWith('St100');
        // A percentage of a subset would misrepresent the report. Show raw values
        // whenever the preview excludes series from a 100% stacked chart.
        const allSeries = model === 'kpiModel' ? sourceSeries.size : model === 'accountModel' ? rows.length : mapping.measures.length;
        const partialSeries = datasets.length < allSeries;
        if (chartTypeFull.endsWith('St100') && !partialSeries) datasets = this.calculateStacked100(datasets);
        const previewOptions = {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            plugins: {
                legend: {
                    display: true, position: 'bottom',
                    labels: {
                        usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 10,
                        generateLabels: chart => this.getGroupedChartLegend(chart) || Chart.defaults.plugins.legend.labels.generateLabels(chart),
                    },
                    onClick: (event, item, legend) => {
                        if (item.analyticsDatasetIndexes) this.toggleGroupedLegend(item, legend.chart);
                        else Chart.defaults.plugins.legend.onClick(event, item, legend);
                    },
                },
                datalabels: {display: false},
                zoom: false,
                annotation: false,
            },
            scales: {
                x: {type: model === 'timeSeriesModel' || this.usesTimeAxis(chartType) ? 'time' : 'category',
                    stacked: stacked && chartType !== 'area', ticks: {maxTicksLimit: 6}, title: {display: model !== 'accountModel', text: reportData.header[categoryIndex]}},
                primary: {type: 'linear', position: 'left', stacked: stacked || chartType === 'area', beginAtZero: true},
                secondary: {type: 'linear', position: 'right', display: datasets.some(dataset => dataset.yAxisID === 'secondary'),
                    grid: {drawOnChartArea: false}},
            },
        };
        // Respect a custom date parser/unit without copying live legend callbacks,
        // annotations or zoom handlers that can mutate the report.
        const configured = options.safeParse(reportData.options.chartoptions, {});
        if (previewOptions.scales.x.type === 'time' && configured.scales?.x?.time) {
            previewOptions.scales.x.time = {...configured.scales.x.time};
        }
        if (circular) {
            delete previewOptions.plugins.legend.labels.generateLabels;
            delete previewOptions.plugins.legend.onClick;
            delete previewOptions.scales;
            if (chartType === 'doughnut') {
                previewOptions.circumference = 180;
                previewOptions.rotation = -90;
            } else {
                previewOptions.indexAxis = 'y';
            }
        }
        return {
            shownRows: sample.length,
            totalRows: rows.length,
            limited: sample.length < rows.length || measures.length < mapping.measures.length || partialSeries,
            config: {
                type: OCA.Analytics.chartTypeMapping[chartType] || 'bar',
                data: {labels, datasets},
                options: previewOptions,
            },
        };
    },

    /**
     * Convert datasets to percentages for 100% stacked charts.
     *
     * @param {Array} rawData - Chart.js datasets
     * @returns {Array} Transformed datasets
     */
    calculateStacked100: function (rawData) {
        // Create a map to store total y-values for each x-label
        const totalMap = {};

        // Calculate total y-values for each x-label
        rawData.forEach(dataset => {
            dataset.data.forEach(point => {
                if (!totalMap[point.x]) {
                    totalMap[point.x] = 0;
                }
                totalMap[point.x] += point.y;
            });
        });

        // Convert y-values to percentages
        return rawData.map(dataset => {
            const newDataset = {...dataset};
            newDataset.data = dataset.data.map(point => {
                return {
                    x: point.x,
                    y: totalMap[point.x] === 0 ? 0 : (point.y / totalMap[point.x]) * 100
                };
            });
            return newDataset;
        });
    },

    // *************
    // *** backend ***
    // *************

    prepareReportData: function (response) {
        const data = {...response, options: {...response.options}};
        data.options.chartoptions = OCA.Analytics.ChartOptions.parseAndNormalize(data.options.chartoptions);

        data.options.dataoptions = OCA.Analytics.Flexible.parseDataOptions(data.options.dataoptions);

        const parsedFilterOptions = OCA.Analytics.ChartOptions.safeParse(data.options.filteroptions, {});
        data.options.filteroptions = (
            parsedFilterOptions !== null
            && typeof parsedFilterOptions === 'object'
            && !Array.isArray(parsedFilterOptions)
        ) ? parsedFilterOptions : {};

        const parsedTableOptions = OCA.Analytics.ChartOptions.safeParse(data.options.tableoptions, {});
        data.options.tableoptions = (parsedTableOptions !== null && typeof parsedTableOptions === 'object') ? parsedTableOptions : {};

        // Keep server errors and empty results intact for buildReport's error/empty state.
        if (String(data.error ?? 0) !== '0' || !Array.isArray(data.data) || data.data.length === 0) {
            return data;
        }

        // Sorting, aggregation and date formatting can edit rows in place. Keep the cached response intact.
        data.data = data.data.map(row => row.slice());
        const processing = data.queryProcessing || {};
        // Flexible queries can apply these operations in SQL/PHP. Do not repeat them in the browser.
        if (!processing.backendProcessed || !processing.sorting) {
            this.sortDates(data);
        }
        if (!processing.backendProcessed || !processing.timeAggregation) {
            this.applyTimeAggregation(data);
        }
        if (!processing.backendProcessed || !processing.topN) {
            this.applyTopN(data);
        }

        data.data = this.formatDates(data.data);
        return data;
    },

    /**
     * Sort rows by date using optional parser information.
     *
     * @param {Object} data - Data returned from backend
     * @returns {Object} Sorted data object
     */
    sortDates: function (data) {
        if (data.options.chartoptions !== null) {
            if (data.options.chartoptions?.scales?.x?.time?.parser !== undefined) {
                let parser = data.options.chartoptions["scales"]["x"]["time"]["parser"];
                let sortColumn = data.data.length > 0 ? data.data[0].length - 2 : 0;

                const parsedRows = data.data.map(row => ({
                    row,
                    parsedDate: myMoment(row[sortColumn], parser).toDate(),
                }));

                parsedRows.sort((a, b) => {
                    if (sortColumn === 0) {
                        return a.parsedDate - b.parsedDate;
                    }
                    return (a.row[0] - b.row[0]) || (a.parsedDate - b.parsedDate);
                });

                parsedRows.forEach((entry, index) => {
                    data.data[index] = entry.row;
                });
            }
        }
        return data;
    },
    /**
     * Apply top/bottom grouping to reduce the number of categories.
     *
     * @param {Object} data - Backend data with grouping options
     * @returns {Object} Modified data object
     */
    applyTopN: function (data) {
        const group = data.options.filteroptions?.topN;
        if (!group || group.type === 'none') {
            return data;
        }

        const dimension = parseInt(group.dimension);
        const n = parseInt(group.number);
        if (isNaN(dimension) || isNaN(n)) {
            return data;
        }

        if (!Array.isArray(data.data) || !Array.isArray(data.data[0])) {
            return data;
        }
        const valueIndex = data.data[0].length - 1;

        // 1. Calculate totals
        const totals = {};
        for (let i = 0; i < data.data.length; i++) {
            const row = data.data[i];
            const key = row[dimension];
            const val = parseFloat(row[valueIndex]) || 0;
            totals[key] = (totals[key] || 0) + val;
        }

        // 2. Sort and select keys to keep
        const entries = Object.entries(totals);
        const isTop = group.type === 'top';
        entries.sort((a, b) => isTop ? b[1] - a[1] : a[1] - b[1]);
        const keepKeysSet = new Set(entries.slice(0, n).map(e => e[0]));

        // TRANSLATORS: Label for the combined group of items outside the chosen ranking.
        const othersLabel = t('analytics', 'others');
        const aggregated = {};

        // 3. Aggregate rows
        for (let i = 0; i < data.data.length; i++) {
            const row = data.data[i];
            let keyVal = row[dimension];
            let newRow = row;

            if (!keepKeysSet.has(keyVal)) {
                if (!group.others) continue;
                // Only clone if we need to modify
                newRow = row.slice();
                newRow[dimension] = othersLabel;
            }

            const aggKey = newRow.slice(0, valueIndex).join('\u0001');
            if (aggregated[aggKey]) {
                aggregated[aggKey][valueIndex] = (parseFloat(aggregated[aggKey][valueIndex]) + parseFloat(newRow[valueIndex])).toString();
            } else {
                aggregated[aggKey] = newRow;
            }
        }

        data.data = Object.values(aggregated);
        return data;
    },

    /**
     * Translate a dimension index after drilldown removed columns.
     *
     * @param {string|number} dimension - Original dimension index before drilldown.
     * @param {Object} drilldown - Drilldown filter mapping column indices to visibility.
     * @returns {number} Adjusted zero-based index or -1 if the column was removed.
     */
    resolveDimensionIndex: function (dimension, drilldown) {
        let idx;
        if (typeof dimension === 'string' && /^dimension[12]$/.test(dimension)) {
            // for internal storage, the dimensions are named like "dimension1"
            // for internal processing we need the index of the column
            idx = parseInt(String(dimension).match(/\d+$/)?.[0], 10) - 1;
        } else {
            idx = parseInt(String(dimension).match(/\d+$/)?.[0], 10);
        }
        if (isNaN(idx)) {
            return -1;
        }
        if (drilldown && typeof drilldown === 'object') {
            const removed = Object.keys(drilldown)
                .filter(key => drilldown[key] === false)
                .map(key => parseInt(String(key).match(/\d+$/)?.[0], 10))
                .sort((a, b) => a - b);
            for (const r of removed) {
                if (r === idx) {
                    return -1;
                }
                if (r < idx) {
                    idx--;
                }
            }
        }
        return idx;
    },

    getTimeAggregationFormat: function (grouping) {
        return this.timeAggregationFormats[grouping] || null;
    },

    getTimeAggregationTableDisplayConfig: function (filteroptions, chartoptions, response = null) {
        const grouping = filteroptions?.timeAggregation?.grouping;
        if (!grouping || grouping === 'none') {
            return null;
        }

        const format = this.getTimeAggregationFormat(grouping);
        if (!format) {
            return null;
        }

        const storedColumn = filteroptions.timeAggregation.column ?? filteroptions.timeAggregation.dimension;
        const stableIndex = typeof storedColumn === 'string' && /^c_[1-9][0-9]*$/.test(storedColumn)
            ? OCA.Analytics.Flexible.indexForReference(response, storedColumn)
            : null;
        const dimension = stableIndex === null
            ? this.resolveDimensionIndex(storedColumn, filteroptions?.drilldown)
            : stableIndex;
        if (dimension < 0) {
            return null;
        }

        const parser = chartoptions?.scales?.x?.time?.parser || null;
        return {dimension, format, parser};
    },

    formatTimeAggregationDisplayValue: function (value, config) {
        if (value === null || value === undefined || value === '') {
            return '';
        }

        let date;
        if (!isNaN(value) && value !== '') {
            const rawValue = String(value);
            const numericValue = parseInt(rawValue, 10);
            date = rawValue.length > 10 ? new Date(numericValue) : new Date(numericValue * 1000);
        } else if (config?.parser) {
            date = myMoment(value, config.parser).toDate();
        } else {
            date = new Date(value);
        }

        if (isNaN(date?.valueOf?.())) {
            return value;
        }

        return myMoment(date).format(config.format);
    },

    applyTimeAggregationDisplayRenderer: function (columns, columnIndex, config) {
        if (!columns[columnIndex]) {
            return;
        }

        columns[columnIndex].render = function (data, type) {
            if (type !== 'display' && type !== 'filter') {
                return data;
            }

            return OCA.Analytics.Visualization.renderTableCellContent(
                OCA.Analytics.Visualization.escapeHtml(OCA.Analytics.Visualization.formatTimeAggregationDisplayValue(data, config)),
                type
            );
        };
    },

    formatTimeAggregationMeasureValue: function (value, mode) {
        const numericValue = parseFloat(value);
        if (isNaN(numericValue)) {
            return value;
        }

        if (mode !== 'average') {
            return numericValue.toString();
        }

        const roundedValue = Math.round((numericValue + Number.EPSILON) * 10) / 10;
        return Number.isInteger(roundedValue) ? roundedValue.toString() : roundedValue.toFixed(1);
    },

    /**
     * Group time based dimensions by day/week/month/year.
     *
     * @param {Object} data - Backend data with grouping configuration
     * @returns {Object} Grouped data object
     */
    applyTimeAggregation: function (data) {
        if (data.status === 'nodata') {
            return data;
        }

        const tg = data.options.filteroptions?.timeAggregation;
        if (!tg || tg.grouping === 'none') {
            return data;
        }

        const dimension = OCA.Analytics.Visualization.resolveDimensionIndex(
            tg.dimension,
            data.options.filteroptions?.drilldown
        );
        if (dimension < 0) {
            return data;
        }

        const grouping = tg.grouping;
        const mode = tg.mode || 'summation';
        const keyFigureCount = Array.isArray(data.keyFigures) && data.keyFigures.length > 0
            ? data.keyFigures.length
            : 1;
        const valueIndex = data.data[0].length - keyFigureCount;

        const sample = data.data[0][dimension];
        const isTimestamp = !isNaN(sample) && sample !== '';
        const tsLength = isTimestamp ? String(sample).length : 0;
        let parser = null;
        if (!isTimestamp && data.options.chartoptions?.scales?.x?.time?.parser) {
            parser = data.options.chartoptions.scales.x.time.parser;
        }

        const parseDate = val => {
            if (isTimestamp) {
                const num = parseInt(val, 10);
                if (tsLength > 10) return new Date(num);
                return new Date(num * 1000);
            }
            if (parser) {
                return myMoment(val, parser).toDate();
            }
            return new Date(val);
        };

        const formatDate = (date, orig) => {
            if (isTimestamp) {
                if (tsLength > 10) return date.getTime().toString();
                return Math.floor(date.getTime() / 1000).toString();
            }
            if (parser) {
                return myMoment(date).format(parser);
            }
            if (typeof orig === 'string') {
                const len = orig.length;
                if (len === 10) return myMoment(date).format('YYYY-MM-DD');
                if (len === 16 && orig.includes('T')) return myMoment(date).format('YYYY-MM-DDTHH:mm');
                if (len === 16) return myMoment(date).format('YYYY-MM-DD HH:mm');
                if (len === 19 && orig.includes('T')) return myMoment(date).format('YYYY-MM-DDTHH:mm:ss');
                if (len === 19) return myMoment(date).format('YYYY-MM-DD HH:mm:ss');
            }
            return myMoment(date).format();
        };

        const sums = {};
        const counts = {};

        data.data.forEach(row => {
            const original = row[dimension];
            let date = parseDate(original);

            if (grouping === 'day') {
                date = myMoment(date).startOf('day').toDate();
            } else if (grouping === 'week') {
                date = myMoment(date).startOf('week').toDate();
            } else if (grouping === 'month') {
                date = myMoment(date).startOf('month').toDate();
            } else if (grouping === 'quarter') {
                date = myMoment(date).startOf('quarter').toDate();
            } else if (grouping === 'year') {
                date = myMoment(date).startOf('year').toDate();
            }

            const newTime = formatDate(date, original);
            const newRow = row.slice();
            newRow[dimension] = newTime;

            const key = newRow.slice(0, valueIndex).join('\u0001');

            if (!sums[key]) {
                sums[key] = Array(keyFigureCount).fill(0);
                counts[key] = 0;
            }
            counts[key] += 1;
            for (let i = 0; i < keyFigureCount; i++) {
                const val = parseFloat(row[valueIndex + i]) || 0;
                sums[key][i] += val;
            }
        });

        data.data = Object.keys(sums).map(key => {
            const parts = key.split('\u0001');
            const values = sums[key].map(sum => mode === 'average' ? sum / counts[key] : sum);
            const strValues = values.map(v => this.formatTimeAggregationMeasureValue(v, mode));
            return [...parts, ...strValues];
        });

        return data;
    },

    /**
     * Convert all ISO date strings in the data to the local timezone.
     *
     * @param {Array} data - Raw data rows
     * @returns {Array} Updated rows
     */
    formatDates: function (data) {
        const isoDateTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i;
        data.forEach(row => row.forEach((value, index) => {
            if (typeof value !== 'string' || !isoDateTime.test(value)) return;

            // Datasources without a timezone have historically been interpreted as UTC.
            const timestamp = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : value + 'Z';
            const date = new Date(timestamp);
            if (isNaN(date.valueOf())) return;

            row[index] = date.getFullYear()
                + "-" + (date.getMonth() < 9 ? '0' : '') + (date.getMonth() + 1)
                + "-" + (date.getDate() < 10 ? '0' : '') + date.getDate()
                + " " + (date.getHours() < 10 ? '0' : '') + date.getHours()
                + ":" + (date.getMinutes() < 10 ? '0' : '') + date.getMinutes()
                + ":" + (date.getSeconds() < 10 ? '0' : '') + date.getSeconds();
        }));
        return data;
    },

    /**
     * Check a value against threshold rules and return a color style.
     *
     * @param {string} dimension - Column index
     * @param {number|string} value - Value to check
     * @param {Array} thresholds - Threshold definitions
     * @returns {string|undefined} CSS color style
     */
    validateThreshold: function (dimension, value, thresholds) {
        let thresholdColor;

        for (const threshold of thresholds) {
            if (Number(threshold.dimension) !== Number(dimension)
                || !OCA.Analytics.Visualization.matchesThreshold(threshold, value)) {
                continue;
            }
            const severity = Number(threshold.severity);
            if (severity === 2) {
                thresholdColor = 'color: ' + OCA.Analytics.Visualization.thresholdColorNumberRed;
            } else if (severity === 3) {
                thresholdColor = 'color: ' + OCA.Analytics.Visualization.thresholdColorNumberOrange;
            } else if (severity === 4) {
                thresholdColor = 'color: ' + OCA.Analytics.Visualization.thresholdColorNumberGreen;
            }
        }

        return thresholdColor;
    },

    /**
     * Unhide an element in the DOM.
     *
     * @param {string} element - Element ID
     */
    showElement: function (element) {
        const targetElement = document.getElementById(element);

        if (targetElement) {
            targetElement.hidden = false;
            if (element === 'tableContainer') {
                const chartContainer = document.getElementById('chartContainer');
                if (chartContainer) {
                    chartContainer.classList.remove('fullHeight');
                }
            }
        }
    },

    /**
     * Hide an element in the DOM.
     *
     * @param {string} element - Element ID
     */
    hideElement: function (element) {
        const targetElement = document.getElementById(element);

        if (targetElement) {
            targetElement.hidden = true;
            if (element === 'tableContainer') {
                const chartContainer = document.getElementById('chartContainer');
                if (chartContainer) {
                    chartContainer.classList.add('fullHeight');
                }
            }
        }
    },

    /**
     * Toggle fullscreen mode for the analytics view.
     */
    toggleFullscreen: function () {
        const fullscreenTargets = [
            document.getElementById('header'),
            document.getElementById('app-navigation'),
            document.getElementById('content'),
            document.getElementById('byAnalytics'),
        ].filter(Boolean);

        fullscreenTargets.forEach(target => {
            target.classList.toggle('analyticsFullscreen');
        });

        const fullscreenToggle = document.getElementById('fullscreenToggle');
        if (fullscreenToggle) {
            fullscreenToggle.classList.toggle('icon-analytics-fullscreen');
            fullscreenToggle.classList.toggle('icon-analytics-fullscreenExit');
            fullscreenToggle.setAttribute('aria-pressed', String(fullscreenToggle.classList.contains('icon-analytics-fullscreenExit')));
        }
    },

    showContentByType: function (type) {
        if (type !== 'panorama') OCA.Analytics.PanoramaFilters?.stop();
        //if (OCA.Analytics.currentContentType !== type) {
        for (const element of document.querySelectorAll('[id^="analytics-content-"]')) {
            OCA.Analytics.Visualization.hideElement(element.id);
        }
        OCA.Analytics.Visualization.showElement('analytics-content-' + type);
        if (type !== 'loading') {
            OCA.Analytics.currentContentType = type;
        }
        if (type !== 'dataset') {
            const datasetTabHeaders = document.querySelector('.datasetTabHeaders');
            const datasetTabContainer = document.querySelector('.datasetTabContainer');
            if (datasetTabHeaders) {
                datasetTabHeaders.innerHTML = '';
            }
            if (datasetTabContainer) {
                datasetTabContainer.innerHTML = '';
            }
        }

        //}
        const menuBar = document.getElementById('menuBar');
        const fullscreenToggle = document.getElementById('fullscreenToggle');
        if (fullscreenToggle && menuBar) {
            if (type === 'panorama') {
                document.getElementById('analytics-content-panorama').prepend(fullscreenToggle);
            } else {
                menuBar.insertBefore(fullscreenToggle, document.getElementById('optionsMenu'));
            }
        }
        const reportHeadingPrimary = document.querySelector('#analytics-content-' + type + ' .reportHeadingPrimary');
        if (menuBar) {
            if (reportHeadingPrimary) {
                reportHeadingPrimary.appendChild(menuBar);
            } else {
                document.getElementById('app-content').prepend(menuBar);
            }
        }
        const isOverview = type === 'intro' || type === 'warning' || type === 'loading';
        const hasMobileNavigation = document.getElementById('mobileNavigationToggle') !== null;

        if (isOverview && hasMobileNavigation) {
            menuBar?.classList.add('analytics-mobile-navigation-only');
            OCA.Analytics.Visualization.showElement('menuBar');
        } else if (isOverview) {
            OCA.Analytics.Visualization.hideElement('menuBar');
        } else {
            menuBar?.classList.remove('analytics-mobile-navigation-only');
            OCA.Analytics.Visualization.showElement('menuBar');
        }
    }
}

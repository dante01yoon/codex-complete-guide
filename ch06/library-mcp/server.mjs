import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { parse } from 'csv-parse/sync';
import iconv from 'iconv-lite';
import { z } from 'zod';

const csvFile = new URL('./전국도서관표준데이터.csv', import.meta.url);
const requiredColumns = [
  '도서관명', '시도명', '시군구명', '도서관유형',
  '소재지도로명주소', '운영기관명', '자료수(도서)', '데이터기준일자',
];

async function loadLibraries() {
  const bytes = await readFile(csvFile);
  let csv;
  try {
    csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    csv = iconv.decode(bytes, 'cp949', { fatal: true });
  }

  const rows = parse(csv, {
    skip_empty_lines: true,
    columns(headers) {
      const missing = requiredColumns.filter((column) => !headers.includes(column));
      if (missing.length) {
        throw new Error(`CSV에 필수 열이 없습니다 (${missing.join(', ')})`);
      }
      return headers.map((header) => /전화|연락처|팩스|phone|tel(?:ephone)?|fax/i.test(header) ? false : header);
    },
  });
  if (!rows.length) throw new Error('CSV에 도서관 데이터가 없습니다.');

  return rows.map((details, index) => {
    const books = details['자료수(도서)'].trim().replace(/,/g, '');
    const bookCount = /^\d+$/.test(books) && Number.isSafeInteger(Number(books))
      ? Number(books)
      : null;
    const summary = {
      id: `library-${index + 1}`,
      name: details['도서관명'],
      sido: details['시도명'],
      sigungu: details['시군구명'],
      type: details['도서관유형'],
      address: details['소재지도로명주소'],
      operator: details['운영기관명'],
      bookCount,
      dataAsOf: details['데이터기준일자'],
    };
    return { summary, details };
  });
}

function matches(text, query) {
  return query === undefined || text.normalize('NFC').toLowerCase()
    .includes(query.normalize('NFC').toLowerCase());
}

function result(data, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
    ...(isError ? { isError: true } : {}),
  };
}

async function main() {
  const libraries = await loadLibraries();
  const byId = new Map(libraries.map((library) => [library.summary.id, library]));
  const server = new McpServer({ name: 'library-mcp', version: '1.0.0' });
  const filter = z.string().trim().min(1).optional();
  const annotations = { readOnlyHint: true, openWorldHint: false };

  server.registerTool('search_libraries', {
    description: '시도·시군구·키워드로 도서관을 검색합니다. 입력한 조건을 모두 만족하는 결과를 반환합니다. 반환된 id로 상세 정보를 조회할 수 있습니다.',
    inputSchema: {
      sido: filter.describe('시도명 일부 (예: 서울, 경기도)'),
      sigungu: filter.describe('시군구명 일부 (예: 마포구)'),
      keyword: filter.describe('도서관명, 주소, 운영기관 또는 도서관 유형에서 검색할 단어'),
      limit: z.number().int().min(1).max(100).default(20).describe('한 페이지의 최대 결과 수'),
      offset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0).describe('건너뛸 검색 결과 수'),
    },
    annotations,
  }, ({ sido, sigungu, keyword, limit, offset }) => {
    const found = libraries.filter(({ summary }) =>
      matches(summary.sido, sido) &&
      matches(summary.sigungu, sigungu) &&
      [summary.name, summary.address, summary.operator, summary.type].some((field) => matches(field, keyword)),
    );
    const results = found.slice(offset, offset + limit).map(({ summary }) => summary);
    const nextOffset = offset + results.length;
    return result({ total: found.length, results, nextOffset: nextOffset < found.length ? nextOffset : null });
  });

  server.registerTool('stats_by_region', {
    description: 'CSV의 시도명별로 도서관 레코드 수와 자료수(도서)의 합계를 반환합니다. 장서 수 누락이나 잘못된 값은 missingBookCount로 셉니다.',
    inputSchema: { sido: filter.describe('시도명 일부. 생략하면 전국 시도별로 집계합니다.') },
    annotations,
  }, ({ sido }) => {
    const regions = new Map();
    for (const { summary } of libraries) {
      if (!matches(summary.sido, sido)) continue;
      const region = regions.get(summary.sido) ?? {
        sido: summary.sido,
        libraryCount: 0,
        bookCount: 0,
        missingBookCount: 0,
      };
      region.libraryCount += 1;
      region.bookCount += summary.bookCount ?? 0;
      region.missingBookCount += Number(summary.bookCount === null);
      regions.set(summary.sido, region);
    }
    return result({
      regions: [...regions.values()].sort((a, b) => a.sido.localeCompare(b.sido, 'ko')),
    });
  });

  server.registerTool('get_library', {
    description: '검색 결과에서 받은 id로 도서관 상세 정보를 조회합니다. 전화번호는 제외됩니다.',
    inputSchema: { id: z.string().trim().min(1).describe('search_libraries에서 반환된 도서관 id') },
    annotations,
  }, ({ id }) => {
    const library = byId.get(id);
    if (!library) return result({ message: '해당 id의 도서관을 찾을 수 없습니다.', id }, true);
    return result({ id, details: library.details });
  });

  await server.connect(new StdioServerTransport());
}

main().catch((error) => {
  console.error(`library-mcp 시작 실패: ${error.message}`);
  process.exitCode = 1;
});

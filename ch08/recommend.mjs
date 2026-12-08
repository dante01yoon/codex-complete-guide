const apiKey = process.env.OPENROUTER_API_KEY?.trim();
if (!apiKey) {
  console.error('OPENROUTER_API_KEY를 찾을 수 없습니다. .env.local 설정을 확인해 주세요.');
  process.exit(1);
}

const libraries = [
  { name: '서울도서관', district: '중구', feature: '일반자료실과 디지털자료실을 갖추고 있습니다.' },
  { name: '정독도서관', district: '종로구', feature: '북촌에 있고 인근에 서울교육박물관이 있습니다.' },
];
const schema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    district: { type: 'string' },
    reason: { type: 'string' },
  },
  required: ['name', 'district', 'reason'],
  additionalProperties: false,
};

try {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-lite',
      max_tokens: 200,
      messages: [{
        role: 'user',
        content: `다음 서울 도서관 중 처음 방문하는 사람에게 한 곳을 추천해 주세요. 이름과 구는 후보와 동일하게 쓰고, 추천 이유는 제공된 특징을 바탕으로 한국어 한 문장으로 써 주세요.\n${JSON.stringify(libraries)}`,
      }],
      provider: { require_parameters: true },
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'library_recommendation', strict: true, schema },
      },
    }),
  });

  if (!response.ok) {
    console.error(`OpenRouter 요청이 실패했습니다. HTTP ${response.status}`);
    process.exit(1);
  }

  const result = await response.json();
  const content = result.choices?.[0]?.message?.content;
  const recommendation = JSON.parse(content);
  const { name, district, reason } = recommendation;
  const matchesLibrary = libraries.some((library) => library.name === name && library.district === district);
  if (!matchesLibrary || typeof reason !== 'string' || !reason.trim() || Object.keys(recommendation).length !== 3) {
    throw new Error('Invalid recommendation');
  }

  console.log(JSON.stringify({ name, district, reason }, null, 2));
} catch {
  console.error('OpenRouter에 연결하거나 추천 응답을 확인하는 데 실패했습니다.');
  process.exitCode = 1;
}

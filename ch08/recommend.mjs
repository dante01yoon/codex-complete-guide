import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import OpenAI from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { z } from 'zod';

const Library = z.strictObject({
  name: z.string(),
  district: z.string(),
  reason: z.string(),
});

const candidates = [
  { name: '서울도서관', district: '중구', features: '일반자료실과 디지털자료실' },
  { name: '정독도서관', district: '종로구', features: '북촌에 위치하며 부설 서울교육박물관이 있음' },
];

async function recommend() {
  const envFile = new URL('.env.local', import.meta.url);
  const { OPENROUTER_API_KEY: apiKey } = parseEnv(readFileSync(envFile, 'utf8'));
  if (!apiKey?.trim()) {
    throw new Error('.env.local에 OPENROUTER_API_KEY를 설정해 주세요.');
  }

  const client = new OpenAI({
    apiKey: apiKey.trim(),
    baseURL: 'https://openrouter.ai/api/v1',
    timeout: 30_000,
  });

  const response = await client.chat.completions.parse({
    model: 'openai/gpt-4.1-nano',
    provider: { require_parameters: true },
    messages: [{
      role: 'user',
      content: `다음 서울 공공도서관 중 한 곳을 골라 한국어로 추천해 주세요.
name과 district는 후보의 값을 그대로 쓰고, reason은 해당 후보의 특징을 바탕으로 한 문장으로 작성해 주세요.
${JSON.stringify(candidates)}`,
    }],
    response_format: zodResponseFormat(Library, 'library_recommendation'),
  });

  const recommendation = response.choices[0]?.message.parsed;
  if (!recommendation) {
    throw new Error('OpenRouter에서 스키마에 맞는 추천을 받지 못했습니다.');
  }

  const matchesCandidate = candidates.some(({ name, district }) =>
    name === recommendation.name && district === recommendation.district,
  );
  if (!matchesCandidate) {
    throw new Error('추천 결과의 도서관 이름과 자치구가 후보 목록과 일치하지 않습니다.');
  }

  console.log(JSON.stringify(recommendation, null, 2));
}

try {
  await recommend();
} catch (error) {
  if (error.code === 'ENOENT') {
    console.error('recommend.mjs와 같은 폴더에 .env.local 파일이 필요합니다.');
  } else if (error instanceof OpenAI.APIError && error.status) {
    console.error(`OpenRouter 요청이 실패했습니다 (HTTP ${error.status}).`);
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
}

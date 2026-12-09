import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const arithmeticOperators = new Set([
  '+', '-', '*', '/', '%', '**', '+=', '-=', '*=', '/=', '%=', '**=',
]);
const arithmeticMethods = /^(?:abs|ceil|floor|max|min|pow|round|sign|sqrt|trunc)$/;
const dateMutators = /^set(?:UTC)?(?:Date|FullYear|Hours|Milliseconds|Minutes|Month|Seconds)$|^set(?:Time|Year)$/;
const domainWords = /\b(?:amount|charge|deposit|fee|payment|price|refund|won|krw|time|timestamp|now|deadline|duration|ms|milliseconds?|minutes?|seconds?|hours?|expires|expiry)\b|\b(?:start|starts|end|ends|cancelled|canceled|checked in|check in) at\b/;

const rules = {
  'server-clock': '브라우저 시각으로는 시연용 시계와 예약 기한이 어긋날 수 있습니다. 서버 응답의 현재 시각을 받아 사용하세요.',
  'booking-calculation': '화면에서 금액·시각을 계산하면 서버의 예약 판정과 달라질 수 있습니다. 계산을 src/booking/booking-rules.ts로 옮기고, 화면에서는 서버가 반환한 결과를 표시하세요.',
};

async function screenFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const paths = await Promise.all(entries.map((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return screenFiles(path);
    return entry.isFile() && sourceExtension.test(entry.name) ? [path] : [];
  }));
  return paths.flat().sort();
}

function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)) {
    return node.argumentExpression.text;
  }
}

function isGlobal(node, name) {
  node = ts.skipOuterExpressions(node);
  if (ts.isIdentifier(node)) return node.text === name;
  if (memberName(node) !== name) return false;
  const receiver = ts.skipOuterExpressions(node.expression);
  return ts.isIdentifier(receiver) && ['globalThis', 'window', 'self'].includes(receiver.text);
}

function readsBrowserClock(node) {
  if (memberName(node) === 'now' && isGlobal(node.expression, 'Date')) return true;
  if (ts.isNewExpression(node)) {
    return isGlobal(node.expression, 'Date') && !node.arguments?.length;
  }
  if (ts.isCallExpression(node)) return isGlobal(node.expression, 'Date');
  if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectBindingPattern(node.name)) {
    return isGlobal(node.initializer, 'Date') && node.name.elements.some((element) => {
      const key = element.propertyName ?? element.name;
      return (ts.isIdentifier(key) || ts.isStringLiteral(key)) && key.text === 'now';
    });
  }
  return false;
}

function isDomainValue(node) {
  const name = ts.isIdentifier(node) ? node.text : memberName(node);
  if (name) {
    const words = name.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
    if (domainWords.test(words)) return true;
  }
  if (ts.isCallExpression(node) && memberName(node.expression) === 'getTime') return true;
  return Boolean(ts.forEachChild(node, isDomainValue));
}

function calculatesBookingValue(node, source) {
  if (ts.isCallExpression(node) && dateMutators.test(memberName(node.expression) ?? '')) return true;

  const isBinaryArithmetic = ts.isBinaryExpression(node) && arithmeticOperators.has(node.operatorToken.getText(source));
  if (isBinaryArithmetic && node.operatorToken.kind === ts.SyntaxKind.PlusToken &&
      [node.left, node.right].some((operand) => ts.isStringLiteralLike(ts.skipOuterExpressions(operand)))) {
    return false;
  }
  const isArithmetic = isBinaryArithmetic ||
    ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator)) ||
    (ts.isCallExpression(node) && arithmeticMethods.test(memberName(node.expression) ?? '') &&
      isGlobal(node.expression.expression, 'Math'));
  if (!isArithmetic) return false;

  const parent = node.parent;
  const destination = ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) ? parent.name : undefined;
  return isDomainValue(node) || Boolean(destination && isDomainValue(destination));
}

async function lint(path) {
  const source = ts.createSourceFile(path, await readFile(path, 'utf8'), ts.ScriptTarget.Latest, true);
  let violations = 0;
  function visit(node) {
    const rule = readsBrowserClock(node) ? 'server-clock' :
      calculatesBookingValue(node, source) ? 'booking-calculation' : undefined;
    if (rule) {
      const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
      const file = relative(process.cwd(), path);
      console.error(`${file}:${line + 1}:${character + 1} [${rule}] ${rules[rule]}`);
      violations += 1;
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return violations;
}

const files = process.argv.length > 2
  ? process.argv.slice(2)
  : [join(root, 'demo/app.js'), ...await screenFiles(join(root, 'src/ui'))];
let violations = 0;
for (const path of files) violations += await lint(path);
if (violations) {
  console.error(`화면 린트 실패 · 위반 ${violations}건`);
  process.exitCode = 1;
} else {
  console.log(`화면 린트 통과 · 파일 ${files.length}개`);
}

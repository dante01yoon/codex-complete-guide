"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const javascriptKeywords = new Set([
  "const", "else", "function", "if", "let", "return", "typeof", "var",
  "number", "string", "Promise", "setTimeout",
]);

function highlightJavaScript(code: string) {
  const tokens = code.matchAll(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\[\s\S])*`|\b\d+(?:\.\d+)?\b|[\p{ID_Start}$_][\p{ID_Continue}$]*/gu);
  const parts: React.ReactNode[] = [];
  let plainTextStart = 0;

  for (const match of tokens) {
    const [token] = match;
    let kind;
    if (token.startsWith("/")) kind = "comment";
    else if (/^["'`]/.test(token)) kind = "string";
    else if (/^\d/.test(token)) kind = "number";
    else if (javascriptKeywords.has(token)) kind = "keyword";
    else continue;

    parts.push(code.slice(plainTextStart, match.index));
    parts.push(<span className={`code-token-${kind}`} key={match.index}>{token}</span>);
    plainTextStart = match.index + token.length;
  }

  parts.push(code.slice(plainTextStart));
  return parts;
}

export function CodeBlock({ label, code }: { label: string; code: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }

  const Icon = status === "copied" ? Check : Copy;
  const displayCode = /\.[jt]sx?$/i.test(label) ? highlightJavaScript(code) : code;

  return (
    <div className="code-block">
      <div className="code-header">
        <span>{label}</span>
        <Button variant="outline" size="sm" onClick={copyCode}>
          <Icon data-icon="inline-start" aria-hidden="true" />
          {status === "copied" ? "복사됨" : "코드 복사"}
        </Button>
      </div>
      <pre tabIndex={0} aria-label={`${label} 코드`}><code>{displayCode}</code></pre>
      <p className={status === "error" ? "code-status" : "sr-only"} aria-live="polite">
        {status === "copied" && "복사됨"}
        {status === "error" && "복사하지 못했습니다. 코드를 선택해 복사해 주세요."}
      </p>
    </div>
  );
}
